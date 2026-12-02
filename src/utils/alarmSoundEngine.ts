import type { BuiltinAlarmSoundId } from '../types/portal';

export interface BuiltinAlarmSoundDef {
  id: BuiltinAlarmSoundId;
  name: string;
  description: string;
  tag: string;
}

export const BUILTIN_ALARM_SOUNDS: readonly BuiltinAlarmSoundDef[] = [
  {
    id: 'chime_soft',
    name: '부드러운 3화음 차임',
    description: '도-미-솔 맑은 기본 안내벨 (일반 알림 추천)',
    tag: '기본',
  },
  {
    id: 'bell_clear',
    name: '프런트 딩동 벨',
    description: '안내데스크 느낌의 선명한 2음 딩-동 알림음',
    tag: '선명',
  },
  {
    id: 'marimba_up',
    name: '경쾌한 마림바 상승음',
    description: '산뜻하고 친근한 4음 상승 멜로디',
    tag: '경쾌',
  },
  {
    id: 'pulse_urgent',
    name: '긴급 강조 3연속음',
    description: '시끄러운 현장에서도 잘 들리는 또렷한 3연속 알림음',
    tag: '강조',
  },
  {
    id: 'crystal_drop',
    name: '크리스탈 물방울음',
    description: '조용한 사무실에 어울리는 은은한 이중음',
    tag: '은은',
  },
  {
    id: 'fanfare_notice',
    name: '안내방송 프리차임',
    description: '공공시설 안내 느낌의 4음 딩-동-댕-동 차임벨',
    tag: '안내',
  },
] as const;

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/aac',
  'audio/webm',
] as const;

let sharedAudioCtx: AudioContext | null = null;
let activeHtmlAudio: HTMLAudioElement | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
const decodedAudioBufferCache = new Map<string, AudioBuffer>();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function isAlarmAudioUnlocked(): boolean {
  return Boolean(sharedAudioCtx && sharedAudioCtx.state === 'running');
}

export async function unlockAlarmAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === 'running';
}

export function stopAlarmAudio(): void {
  if (activeBufferSource) {
    try {
      activeBufferSource.stop();
      activeBufferSource.disconnect();
    } catch {
      // ignore stop errors
    }
    activeBufferSource = null;
  }
  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.pause();
      activeHtmlAudio.currentTime = 0;
    } catch {
      // ignore stop errors
    }
    activeHtmlAudio = null;
  }
}

interface SynthNote {
  freq: number;
  start: number;
  duration: number;
  type: OscillatorType;
  gain?: number;
  endFreq?: number;
}

function getBuiltinSoundNotes(soundId: BuiltinAlarmSoundId): SynthNote[] {
  switch (soundId) {
    case 'bell_clear':
      return [
        { freq: 880, start: 0, duration: 0.38, type: 'sine', gain: 0.9 },
        { freq: 1760, start: 0, duration: 0.22, type: 'triangle', gain: 0.25 },
        { freq: 659.25, start: 0.28, duration: 0.56, type: 'sine', gain: 0.95 },
        { freq: 1318.5, start: 0.28, duration: 0.3, type: 'triangle', gain: 0.22 },
      ];
    case 'marimba_up':
      return [
        { freq: 523.25, start: 0, duration: 0.16, type: 'triangle', gain: 0.85 },
        { freq: 659.25, start: 0.11, duration: 0.16, type: 'triangle', gain: 0.85 },
        { freq: 783.99, start: 0.22, duration: 0.18, type: 'triangle', gain: 0.9 },
        { freq: 1046.5, start: 0.34, duration: 0.36, type: 'sine', gain: 0.95 },
      ];
    case 'pulse_urgent':
      return [
        { freq: 987.77, start: 0, duration: 0.14, type: 'square', gain: 0.42 },
        { freq: 1318.51, start: 0.17, duration: 0.14, type: 'square', gain: 0.46 },
        { freq: 987.77, start: 0.36, duration: 0.14, type: 'square', gain: 0.42 },
        { freq: 1318.51, start: 0.53, duration: 0.26, type: 'triangle', gain: 0.72 },
      ];
    case 'crystal_drop':
      return [
        {
          freq: 1174.66,
          endFreq: 1567.98,
          start: 0,
          duration: 0.26,
          type: 'sine',
          gain: 0.72,
        },
        {
          freq: 1567.98,
          start: 0.2,
          duration: 0.42,
          type: 'sine',
          gain: 0.68,
        },
      ];
    case 'fanfare_notice':
      return [
        { freq: 523.25, start: 0, duration: 0.36, type: 'sine', gain: 0.85 },
        { freq: 659.25, start: 0.22, duration: 0.36, type: 'sine', gain: 0.85 },
        { freq: 783.99, start: 0.44, duration: 0.36, type: 'sine', gain: 0.9 },
        { freq: 1046.5, start: 0.66, duration: 0.62, type: 'sine', gain: 0.95 },
      ];
    case 'chime_soft':
    default:
      return [
        { freq: 587.33, start: 0, duration: 0.34, type: 'sine', gain: 0.8 },
        { freq: 739.99, start: 0.16, duration: 0.36, type: 'sine', gain: 0.85 },
        { freq: 880.0, start: 0.32, duration: 0.54, type: 'sine', gain: 0.9 },
      ];
  }
}

export async function playBuiltinAlarmSound(
  soundId: BuiltinAlarmSoundId,
  volume = 0.8
): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  const safeVol = Math.min(1, Math.max(0.05, Number.isFinite(volume) ? volume : 0.8));
  const masterGain = Math.min(0.45, Math.max(0.04, safeVol * 0.34));
  const now = ctx.currentTime + 0.015;
  const notes = getBuiltinSoundNotes(soundId);

  notes.forEach((n) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const peak = Math.max(0.01, masterGain * (n.gain ?? 0.85));
    osc.type = n.type;
    osc.frequency.setValueAtTime(n.freq, now + n.start);
    if (n.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        n.endFreq,
        now + n.start + n.duration * 0.7
      );
    }
    gain.gain.setValueAtTime(0.0001, now + n.start);
    gain.gain.exponentialRampToValueAtTime(peak, now + n.start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + n.start);
    osc.stop(now + n.start + n.duration + 0.03);
  });

  return true;
}

function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;
  const base64 = dataUrl.slice(commaIdx + 1);
  try {
    const binary = window.atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}

export async function playCustomAlarmAudioUrl(
  audioDataUrl: string,
  volume = 0.8
): Promise<boolean> {
  if (typeof window === 'undefined' || !audioDataUrl) return false;
  stopAlarmAudio();
  const safeVol = Math.min(1, Math.max(0.05, Number.isFinite(volume) ? volume : 0.8));

  // Prefer unlocked Web Audio API first so mobile Safari/Chrome won't block playback inside Firestore callbacks
  const ctx = getAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state === 'running') {
        let audioBuffer = decodedAudioBufferCache.get(audioDataUrl);
        if (!audioBuffer) {
          const rawBuf = dataUrlToArrayBuffer(audioDataUrl);
          if (rawBuf) {
            audioBuffer = await ctx.decodeAudioData(rawBuf.slice(0));
            if (decodedAudioBufferCache.size >= 8) {
              const firstKey = decodedAudioBufferCache.keys().next().value;
              if (firstKey) decodedAudioBufferCache.delete(firstKey);
            }
            decodedAudioBufferCache.set(audioDataUrl, audioBuffer);
          }
        }
        if (audioBuffer) {
          const source = ctx.createBufferSource();
          const gainNode = ctx.createGain();
          source.buffer = audioBuffer;
          gainNode.gain.setValueAtTime(safeVol, ctx.currentTime);
          source.connect(gainNode);
          gainNode.connect(ctx.destination);
          activeBufferSource = source;
          source.onended = () => {
            if (activeBufferSource === source) {
              activeBufferSource = null;
            }
          };
          source.start(0);
          return true;
        }
      }
    } catch {
      // Fall back to HTMLAudioElement below
    }
  }

  try {
    const audio = new Audio(audioDataUrl);
    audio.volume = safeVol;
    activeHtmlAudio = audio;
    audio.addEventListener('ended', () => {
      if (activeHtmlAudio === audio) {
        activeHtmlAudio = null;
      }
    });
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

export async function playConfiguredAlarmSound(options: {
  soundType: 'builtin' | 'custom';
  builtinSoundId: BuiltinAlarmSoundId;
  customAudioDataUrl?: string | null;
  volume?: number;
}): Promise<boolean> {
  const volume = options.volume ?? 0.8;
  if (options.soundType === 'custom' && options.customAudioDataUrl) {
    const played = await playCustomAlarmAudioUrl(
      options.customAudioDataUrl,
      volume
    );
    if (played) return true;
  }
  return playBuiltinAlarmSound(options.builtinSoundId, volume);
}

export function isLikelyMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  return window.innerWidth < 768;
}

export function triggerMobileVibration(urgent = false): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    navigator.vibrate(urgent ? [180, 90, 180, 90, 220] : [140, 70, 140]);
  } catch {
    // ignore unsupported vibration errors
  }
}

export function isEmbeddedPreviewFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getBrowserNotificationPermission():
  | NotificationPermission
  | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

async function showViaServiceWorker(params: {
  title: string;
  body: string;
  tag?: string;
}): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || typeof reg.showNotification !== 'function') return false;
    await reg.showNotification(params.title, {
      body: params.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: params.tag,
      renotify: true,
    } as NotificationOptions);
    return true;
  } catch {
    return false;
  }
}

export function showBrowserSystemNotification(params: {
  title: string;
  body: string;
  tag?: string;
  onClick?: () => void;
}): boolean {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return false;
  }
  if (Notification.permission !== 'granted') return false;

  const isMobile = isLikelyMobileDevice();

  // Android Chrome requires ServiceWorkerRegistration.showNotification() instead of `new Notification()`
  if (isMobile) {
    void showViaServiceWorker(params).then((shown) => {
      if (shown) return;
      try {
        const n = new Notification(params.title, {
          body: params.body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: params.tag,
        });
        n.onclick = () => {
          try {
            window.focus();
          } catch {
            // ignore focus error
          }
          n.close();
          params.onClick?.();
        };
      } catch {
        // ignore unsupported constructor on mobile
      }
    });
    return true;
  }

  try {
    const n = new Notification(params.title, {
      body: params.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: params.tag,
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus error
      }
      n.close();
      params.onClick?.();
    };
    window.setTimeout(() => {
      try {
        n.close();
      } catch {
        // ignore close error
      }
    }, 8000);
    return true;
  } catch {
    void showViaServiceWorker(params);
    return false;
  }
}

function normalizeAudioMimeType(rawType: string, filename: string): string {
  const lower = (rawType || '').toLowerCase().trim();
  if (
    lower === 'audio/mpeg' ||
    lower === 'audio/mp3' ||
    lower === 'audio/wav' ||
    lower === 'audio/x-wav' ||
    lower === 'audio/ogg' ||
    lower === 'audio/mp4' ||
    lower === 'audio/aac' ||
    lower === 'audio/webm'
  ) {
    return lower;
  }
  if (lower === 'audio/wave' || lower === 'audio/vnd.wave') return 'audio/wav';
  if (lower === 'audio/x-m4a' || lower === 'audio/m4a') return 'audio/mp4';

  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'ogg':
      return 'audio/ogg';
    case 'm4a':
    case 'mp4':
      return 'audio/mp4';
    case 'aac':
      return 'audio/aac';
    case 'webm':
      return 'audio/webm';
    default:
      return 'audio/mpeg';
  }
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('오디오 파일을 읽지 못했습니다.'));
      }
    };
    reader.onerror = () => reject(new Error('오디오 파일 읽기 오류가 발생했습니다.'));
    reader.readAsDataURL(file);
  });
}

function encodeMono16BitWav(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(
      offset,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true
    );
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

async function compressAudioFileToCompactWav(
  file: File,
  maxSeconds = 5,
  targetSampleRate = 16000
): Promise<{ blob: Blob; mimeType: string }> {
  const ctx = getAudioContext();
  if (!ctx) {
    throw new Error('브라우저 오디오 변환 기능을 사용할 수 없습니다.');
  }
  const arrayBuffer = await file.arrayBuffer();
  const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  const duration = Math.min(decoded.duration, maxSeconds);
  const targetLength = Math.max(1, Math.floor(duration * targetSampleRate));

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as {
      webkitOfflineAudioContext?: typeof OfflineAudioContext;
    }).webkitOfflineAudioContext;

  if (!OfflineCtx) {
    // Manual mono downsample fallback
    const src = decoded.getChannelData(0);
    const ratio = decoded.sampleRate / targetSampleRate;
    const out = new Float32Array(targetLength);
    for (let i = 0; i < targetLength; i += 1) {
      const idx = Math.min(src.length - 1, Math.floor(i * ratio));
      out[i] = src[idx];
    }
    return {
      blob: encodeMono16BitWav(out, targetSampleRate),
      mimeType: 'audio/wav',
    };
  }

  const offline = new OfflineCtx(1, targetLength, targetSampleRate);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start(0, 0, duration);
  const rendered = await offline.startRendering();
  return {
    blob: encodeMono16BitWav(rendered.getChannelData(0), targetSampleRate),
    mimeType: 'audio/wav',
  };
}

export interface PreparedAlarmAudio {
  name: string;
  mimeType: string;
  audioDataUrl: string;
  fileSizeBytes: number;
  wasCompressed: boolean;
}

export async function prepareUploadedAlarmAudioFile(
  file: File
): Promise<PreparedAlarmAudio> {
  const rawName = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 50) || '사용자 알람음';
  const normalizedMime = normalizeAudioMimeType(file.type, file.name);

  if (file.size > 10 * 1024 * 1024) {
    throw new Error('오디오 파일은 10MB 이하의 짧은 알림음 파일을 선택해 주세요.');
  }

  // If already compact enough (<= 440 KB), keep original fidelity
  if (file.size <= 440_000) {
    const rawDataUrl = await readFileAsDataUrl(file);
    const commaIdx = rawDataUrl.indexOf(',');
    const b64Payload = commaIdx >= 0 ? rawDataUrl.slice(commaIdx + 1) : '';
    const dataUrl = `data:${normalizedMime};base64,${b64Payload}`;
    if (dataUrl.length <= 630_000) {
      return {
        name: rawName,
        mimeType: normalizedMime,
        audioDataUrl: dataUrl,
        fileSizeBytes: file.size,
        wasCompressed: false,
      };
    }
  }

  // Larger file: automatically trim to 5 seconds & downsample to compact 16kHz mono WAV (~160 KB)
  try {
    const { blob, mimeType } = await compressAudioFileToCompactWav(file, 5, 16000);
    const dataUrl = await readFileAsDataUrl(blob);
    if (blob.size > 470_000 || dataUrl.length > 630_000) {
      throw new Error(
        '압축 후에도 용량이 450KB를 초과합니다. 더 짧은(5초 이내) MP3/M4A 알림음 파일을 사용해 주세요.'
      );
    }
    return {
      name: rawName,
      mimeType,
      audioDataUrl: dataUrl,
      fileSizeBytes: blob.size,
      wasCompressed: true,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('450KB')) {
      throw err;
    }
    throw new Error(
      '용량이 큰 오디오 파일은 450KB 이하의 짧은 알림음(MP3, WAV, M4A, OGG)으로 올려 주세요.'
    );
  }
}
