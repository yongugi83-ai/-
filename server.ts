import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(
  fs.readFileSync(configPath, 'utf8')
) as FirebaseAppletConfig;

// Initialize with projectId only — verifyIdToken() requires no IAM and works on Starter Tier.
const firebaseApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(firebaseApp);

const MAIN_ADMIN_EMAIL = 'yongugi83@gmail.com';
const FIRESTORE_DATABASE_ID =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId.trim()
    ? firebaseConfig.firestoreDatabaseId.trim()
    : '(default)';

// Gemini AI TTS client & bounded WAV cache
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY ?? '').trim();
const aiClient = GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const ALLOWED_TTS_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
const TTS_CACHE_DIR = path.resolve('/tmp', 'civic-tts-cache');
const ttsMemoryCache = new Map<string, Buffer>();
const TTS_MEMORY_MAX = 40;
const ttsRateMap = new Map<string, { count: number; resetAt: number }>();

function checkTtsRateLimit(ip: string): boolean {
  const now = Date.now();
  const rec = ttsRateMap.get(ip);
  if (!rec || now > rec.resetAt) {
    ttsRateMap.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (rec.count >= 30) return false;
  rec.count += 1;
  return true;
}

function getCachedTtsWav(hash: string): Buffer | null {
  if (!/^[a-f0-9]{64}$/.test(hash)) return null;
  const mem = ttsMemoryCache.get(hash);
  if (mem) return mem;
  const filePath = path.resolve(TTS_CACHE_DIR, `${hash}.wav`);
  if (!filePath.startsWith(TTS_CACHE_DIR + path.sep)) return null;
  try {
    if (fs.existsSync(filePath)) {
      const buf = fs.readFileSync(filePath);
      if (ttsMemoryCache.size >= TTS_MEMORY_MAX) {
        const firstKey = ttsMemoryCache.keys().next().value;
        if (firstKey) ttsMemoryCache.delete(firstKey);
      }
      ttsMemoryCache.set(hash, buf);
      return buf;
    }
  } catch {
    // Ignore disk read error
  }
  return null;
}

function setCachedTtsWav(hash: string, wavBuffer: Buffer): void {
  if (!/^[a-f0-9]{64}$/.test(hash)) return;
  if (ttsMemoryCache.size >= TTS_MEMORY_MAX) {
    const firstKey = ttsMemoryCache.keys().next().value;
    if (firstKey) ttsMemoryCache.delete(firstKey);
  }
  ttsMemoryCache.set(hash, wavBuffer);
  const filePath = path.resolve(TTS_CACHE_DIR, `${hash}.wav`);
  if (!filePath.startsWith(TTS_CACHE_DIR + path.sep)) return;
  try {
    fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });
    fs.writeFileSync(filePath, wavBuffer);
  } catch {
    // Ignore disk write error
  }
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

// Verify sub-admin broadcast approval via Firestore REST API using the caller's own ID token
// so Firestore security rules enforce access without requiring Admin SDK IAM roles.
async function checkSubAdminBroadcastViaUserToken(
  emailLower: string,
  idToken: string
): Promise<boolean> {
  const url =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}` +
    `/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}` +
    `/documents/subadmins/${encodeURIComponent(emailLower)}`;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!resp.ok) return false;
    const docData = (await resp.json()) as {
      fields?: {
        active?: { booleanValue?: boolean };
        broadcastAllowed?: { booleanValue?: boolean };
        roleLevel?: { stringValue?: string };
        permissions?: {
          mapValue?: {
            fields?: {
              tennis_broadcast?: { booleanValue?: boolean };
            };
          };
        };
      };
    };
    const isActive = docData.fields?.active?.booleanValue === true;
    const isCoMain = docData.fields?.roleLevel?.stringValue === 'main_admin';
    const hasGranularPerms = Boolean(docData.fields?.permissions?.mapValue);
    const granularBroadcast =
      docData.fields?.permissions?.mapValue?.fields?.tennis_broadcast?.booleanValue === true;
    const broadcastField = docData.fields?.broadcastAllowed?.booleanValue;
    const isBroadcastAllowed = isCoMain
      ? true
      : hasGranularPerms
      ? granularBroadcast
      : broadcastField !== false;
    return isActive && isBroadcastAllowed;
  } catch {
    return false;
  }
}

interface AuthedRequest extends Request {
  decodedToken?: DecodedIdToken;
}

async function requireBroadcastApproved(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: '승인된 관리자 계정으로 로그인해야 안내방송 음성 기능을 이용할 수 있습니다.',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: '유효한 인증 토큰이 아닙니다.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const emailLower = (decoded.email ?? '').trim().toLowerCase();
    const isVerified = decoded.email_verified === true;

    if (!isVerified || !emailLower) {
      res.status(403).json({
        error: 'FORBIDDEN',
        message: '이메일 인증이 완료된 Google 계정만 이용할 수 있습니다.',
      });
      return;
    }

    if (emailLower === MAIN_ADMIN_EMAIL) {
      req.decodedToken = decoded;
      next();
      return;
    }

    const allowed = await checkSubAdminBroadcastViaUserToken(emailLower, token);
    if (allowed) {
      req.decodedToken = decoded;
      next();
      return;
    }

    res.status(403).json({
      error: 'FORBIDDEN',
      message: '테니스장 안내방송 접근이 승인된 관리자만 사용할 수 있습니다.',
    });
  } catch {
    res.status(401).json({
      error: 'INVALID_TOKEN',
      message: '로그인이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.',
    });
  }
}

const DEV_BOOT_VERSION = `dev-${Date.now().toString(36)}`;

function getLiveServerBuildInfo(): {
  version: string;
  label: string;
  mode: 'production' | 'dev';
} {
  if (process.env.NODE_ENV === 'production') {
    const versionJsonPath = path.resolve(process.cwd(), 'dist', 'app-version.json');
    try {
      if (fs.existsSync(versionJsonPath)) {
        const parsed = JSON.parse(fs.readFileSync(versionJsonPath, 'utf8')) as {
          version?: string;
          label?: string;
        };
        if (typeof parsed.version === 'string' && parsed.version.trim()) {
          return {
            version: parsed.version.trim(),
            label: typeof parsed.label === 'string' ? parsed.label.trim() : '',
            mode: 'production',
          };
        }
      }
    } catch {
      // Fallback to index.html hash
    }
    const distIndexPath = path.resolve(process.cwd(), 'dist', 'index.html');
    try {
      if (fs.existsSync(distIndexPath)) {
        const html = fs.readFileSync(distIndexPath);
        return {
          version: `prod-${crypto.createHash('sha256').update(html).digest('hex').slice(0, 16)}`,
          label: '',
          mode: 'production',
        };
      }
    } catch {
      // Ignore read error
    }
  }
  return {
    version: DEV_BOOT_VERSION,
    label: '',
    mode: 'dev',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Lightweight build version endpoint so open tabs/PWAs detect newly deployed features immediately
  app.get('/api/app-version', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json(getLiveServerBuildInfo());
  });

  // Tennis Court Announcement AI Text-to-Speech (Gemini 3.8 Flash Lite TTS)
  app.post('/api/tts', requireBroadcastApproved, async (req: AuthedRequest, res: Response) => {
    const ip = getClientIp(req);
    if (!checkTtsRateLimit(ip)) {
      res.status(429).json({
        error: 'TOO_MANY_REQUESTS',
        message: '음성 생성 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
      });
      return;
    }

    const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
    const cleanText = rawText.replace(/\s+/g, ' ').trim();
    if (!cleanText || cleanText.length > 400) {
      res.status(400).json({
        error: 'INVALID_INPUT',
        message: '방송 문구는 1자 이상 400자 이하로 입력해 주세요.',
      });
      return;
    }

    const rawVoice =
      typeof req.body?.voiceName === 'string' ? req.body.voiceName.trim() : 'Kore';
    const voiceName = ALLOWED_TTS_VOICES.has(rawVoice) ? rawVoice : 'Kore';

    const rawStyle =
      typeof req.body?.style === 'string' ? req.body.style.trim() : '';
    const cleanStyle =
      rawStyle.slice(0, 150) ||
      'Clear, polite, calm Korean sports center announcer voice';

    const hash = crypto
      .createHash('sha256')
      .update(`${voiceName}|${cleanStyle}|${cleanText}`)
      .digest('hex');

    const cachedBuf = getCachedTtsWav(hash);
    if (cachedBuf) {
      res.json({
        hash,
        mimeType: 'audio/wav',
        clipUrl: `/api/tts/clip/${hash}`,
        audioBase64: cachedBuf.toString('base64'),
        cached: true,
      });
      return;
    }

    if (!aiClient) {
      res.status(503).json({
        error: 'MISSING_API_KEY',
        message:
          '서버에 GEMINI_API_KEY가 설정되어 있지 않습니다. Settings > Secrets에서 확인해 주세요.',
      });
      return;
    }

    try {
      const ttsConfig = {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      };

      let response;
      try {
        response = await aiClient.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanText,
                  speechMetadata: {
                    style: cleanStyle,
                  },
                },
              ],
            },
          ],
          config: ttsConfig,
        });
      } catch (firstErr) {
        const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        if (firstMsg.includes('speechMetadata')) {
          response = await aiClient.models.generateContent({
            model: 'gemini-3.8-flash-lite-tts',
            contents: [
              {
                role: 'user',
                parts: [{ text: cleanText }],
              },
            ],
            config: ttsConfig,
          });
        } else {
          throw firstErr;
        }
      }

      const audioPart = response.candidates?.[0]?.content?.parts?.find(
        (p) => Boolean(p.inlineData?.data)
      );
      const base64Audio = audioPart?.inlineData?.data;
      const returnedMime = (audioPart?.inlineData?.mimeType ?? 'audio/wav').toLowerCase();

      if (!base64Audio) {
        res.status(502).json({
          error: 'TTS_EMPTY',
          message: 'AI 음성 데이터를 생성하지 못했습니다. 다시 시도해 주세요.',
        });
        return;
      }

      let wavBuffer: Buffer = Buffer.from(base64Audio, 'base64');
      // If upstream ever returns headerless L16 PCM instead of RIFF WAV, prepend a 44-byte WAV header
      const isRiffWav =
        wavBuffer.length >= 4 && wavBuffer.subarray(0, 4).toString('ascii') === 'RIFF';
      if (!isRiffWav && (returnedMime.includes('l16') || returnedMime.includes('pcm'))) {
        const rateMatch = /rate=(\d+)/.exec(returnedMime);
        const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
        const header = Buffer.alloc(44);
        header.write('RIFF', 0);
        header.writeUInt32LE(36 + wavBuffer.length, 4);
        header.write('WAVE', 8);
        header.write('fmt ', 12);
        header.writeUInt32LE(16, 16); // PCM chunk size
        header.writeUInt16LE(1, 20); // PCM format
        header.writeUInt16LE(1, 22); // Mono
        header.writeUInt32LE(sampleRate, 24);
        header.writeUInt32LE(sampleRate * 2, 28); // Byte rate
        header.writeUInt16LE(2, 32); // Block align
        header.writeUInt16LE(16, 34); // Bits per sample
        header.write('data', 36);
        header.writeUInt32LE(wavBuffer.length, 40);
        wavBuffer = Buffer.concat([header, wavBuffer]);
      }

      setCachedTtsWav(hash, wavBuffer);

      res.json({
        hash,
        mimeType: 'audio/wav',
        clipUrl: `/api/tts/clip/${hash}`,
        audioBase64: wavBuffer.toString('base64'),
        cached: false,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'AI 음성 변환 중 오류가 발생했습니다.';
      res.status(500).json({
        error: 'TTS_FAILED',
        message: `AI 음성 생성 오류: ${msg}`,
      });
    }
  });

  app.get('/api/tts/clip/:hash', requireBroadcastApproved, (req: AuthedRequest, res: Response) => {
    const hash = (req.params.hash ?? '').trim();
    if (!/^[a-f0-9]{64}$/.test(hash)) {
      res.status(400).json({ error: 'INVALID_HASH' });
      return;
    }
    const buf = getCachedTtsWav(hash);
    if (!buf) {
      res.status(404).json({ error: 'CLIP_NOT_FOUND' });
      return;
    }
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (base === 'manifest.webmanifest') {
            res.setHeader(
              'Content-Type',
              'application/manifest+json; charset=utf-8'
            );
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (
            base === 'index.html' ||
            base === 'app-version.json' ||
            base === 'sw.js' ||
            base === 'registerSW.js'
          ) {
            res.setHeader(
              'Cache-Control',
              'no-cache, no-store, must-revalidate'
            );
            res.setHeader('Pragma', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader(
              'Cache-Control',
              'public, max-age=31536000, immutable'
            );
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
