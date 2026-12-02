import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  Clock,
  Copy,
  Monitor,
  Play,
  Plus,
  Radio,
  Save,
  Send,
  ShieldAlert,
  Sliders,
  Square,
  Tablet,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type {
  BroadcastEngineMode,
  BroadcastStopMode,
  FacilityEventsPayload,
  TennisBroadcastPayload,
  TennisBroadcastRuleConfig,
  TennisBroadcastSlot,
  TennisVoiceName,
} from '../types/portal';

interface TennisBroadcastViewProps {
  data: TennisBroadcastPayload;
  todayIso: string;
  facilityEvents: FacilityEventsPayload;
  isEditor: boolean;
  adminDisplayName: string;
  onSave: (next: TennisBroadcastPayload) => Promise<void>;
}

type ViewMode = 'office' | 'tablet';
type DayScheduleOverride = 'auto' | 'weekday' | 'weekend';

interface KstClockState {
  isoDate: string;
  weekdayIndex: number; // 0=Sun..6=Sat
  weekdayLabel: string;
  hhmm: string;
  hhmmss: string;
  totalMinutes: number;
  seconds: number;
}

interface TimelineEventItem {
  key: string;
  slotId: string;
  slotLabel: string;
  slotRange: string;
  kind: 'pre_end' | 'on_end';
  kindLabel: string;
  triggerTime: string;
  triggerMinutes: number;
  enabled: boolean;
}

interface PlaybackStatus {
  active: boolean;
  label: string;
  source: string;
  currentLoop: number;
  targetLoops: number;
  elapsedSec: number;
  maxDurationSec: number;
  stopMode: BroadcastStopMode;
}

interface BroadcastLogEntry {
  id: string;
  timeText: string;
  title: string;
  detail: string;
  type: 'auto' | 'remote' | 'local' | 'stop' | 'error';
}

interface TtsApiResponse {
  hash: string;
  mimeType: string;
  clipUrl: string;
  audioBase64: string;
  cached: boolean;
  message?: string;
}

const VOICE_OPTIONS: Array<{ value: TennisVoiceName; label: string; desc: string }> = [
  { value: 'Kore', label: 'Kore (여성 · 차분한 아나운서)', desc: '안내방송 기본 권장' },
  { value: 'Zephyr', label: 'Zephyr (여성 · 밝고 또렷한 톤)', desc: '경쾌한 안내' },
  { value: 'Puck', label: 'Puck (남성 · 친근한 톤)', desc: '부드러운 전달' },
  { value: 'Charon', label: 'Charon (남성 · 굵고 안정감 있는 톤)', desc: '공식·긴급 안내' },
  { value: 'Fenrir', label: 'Fenrir (남성 · 힘 있는 톤)', desc: '야외 소음 대비' },
];

const QUICK_REMOTE_PRESETS: Array<{ label: string; text: string }> = [
  {
    label: '우천·기상 유의 안내',
    text: '양벌테니스돔 이용객 여러분께 안내 말씀드립니다. 기상 변화로 코트 주변 바닥이 미끄러울 수 있으니 안전 사고에 각별히 유의하여 주시기 바랍니다.',
  },
  {
    label: '코트 정리·장비 반납',
    text: '안내 말씀드립니다. 공용 코트 브러시와 대여 장비는 이용 종료 후 제자리에 반납하여 주시고, 코트 내 쓰레기는 출구 분리수거함에 배출해 주시기 바랍니다.',
  },
  {
    label: '주차·소지품 분실 주의',
    text: '시민체육센터에서 안내 말씀드립니다. 주차 공간이 혼잡하오니 출차 시 서행 운전하여 주시고, 귀중품 및 개인 라켓 분실에 유의하시기 바랍니다.',
  },
];

const WEEKDAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'] as const;

function getKstClockNow(): KstClockState {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const map: Record<string, string> = {};
    for (const p of parts) {
      map[p.type] = p.value;
    }
    const hourNum = Number(map.hour === '24' ? '0' : map.hour);
    const minNum = Number(map.minute);
    const secNum = Number(map.second);
    const weekdayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    const wIdx = weekdayMap[map.weekday] ?? now.getDay();
    const hh = String(hourNum).padStart(2, '0');
    const mm = String(minNum).padStart(2, '0');
    const ss = String(secNum).padStart(2, '0');
    return {
      isoDate: `${map.year}-${map.month}-${map.day}`,
      weekdayIndex: wIdx,
      weekdayLabel: WEEKDAY_NAMES[wIdx],
      hhmm: `${hh}:${mm}`,
      hhmmss: `${hh}:${mm}:${ss}`,
      totalMinutes: hourNum * 60 + minNum,
      seconds: secNum,
    };
  } catch {
    const wIdx = now.getDay();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return {
      isoDate: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`,
      weekdayIndex: wIdx,
      weekdayLabel: WEEKDAY_NAMES[wIdx],
      hhmm: `${hh}:${mm}`,
      hhmmss: `${hh}:${mm}:${ss}`,
      totalMinutes: now.getHours() * 60 + now.getMinutes(),
      seconds: now.getSeconds(),
    };
  }
}

function parseTimeToMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function formatMinutesToHhmm(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatCountdown(remainingSeconds: number): string {
  const safe = Math.max(0, Math.floor(remainingSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(
      secs
    ).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatStopModeSummary(
  stopMode: BroadcastStopMode,
  repeatCount: number,
  maxDurationSec: number
): string {
  if (stopMode === 'count') return `${repeatCount}회 반복 후 종료`;
  if (stopMode === 'duration') return `최대 ${maxDurationSec}초 경과 시 종료`;
  return `${repeatCount}회 또는 ${maxDurationSec}초 도달 시 종료`;
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binStr = atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

function getInitialViewMode(): ViewMode {
  if (typeof window === 'undefined') return 'office';
  const param = new URLSearchParams(window.location.search).get('view');
  return param === 'tablet' ? 'tablet' : 'office';
}

export const TennisBroadcastView: React.FC<TennisBroadcastViewProps> = ({
  data,
  todayIso,
  facilityEvents,
  isEditor,
  adminDisplayName,
  onSave,
}) => {
  const { getIdToken } = useAuth();
  const [viewMode, setViewMode] = useState<ViewMode>(getInitialViewMode);
  const [draft, setDraft] = useState<TennisBroadcastPayload>(data);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scheduleTab, setScheduleTab] = useState<'weekday' | 'weekend'>('weekday');
  const [dayOverride, setDayOverride] = useState<DayScheduleOverride>('auto');

  const [clock, setClock] = useState<KstClockState>(getKstClockNow);
  const [tabletArmed, setTabletArmed] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [generatingKey, setGeneratingKey] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Custom immediate remote broadcast composer state
  const [manualText, setManualText] = useState<string>(
    '양벌테니스돔 이용객 여러분께 안내 말씀드립니다. '
  );
  const [manualVoice, setManualVoice] = useState<TennisVoiceName>(
    data.onEndConfig.voiceName
  );
  const [manualChime, setManualChime] = useState(true);
  const [manualStopMode, setManualStopMode] = useState<BroadcastStopMode>('both');
  const [manualRepeatCount, setManualRepeatCount] = useState(2);
  const [manualMaxDurationSec, setManualMaxDurationSec] = useState(60);
  const [manualIntervalSec, setManualIntervalSec] = useState(4);

  // Slot addition state
  const [newSlotLabel, setNewSlotLabel] = useState('');
  const [newSlotStart, setNewSlotStart] = useState('10:00');
  const [newSlotEnd, setNewSlotEnd] = useState('12:00');

  const [playbackStatus, setPlaybackStatus] = useState<PlaybackStatus>({
    active: false,
    label: '',
    source: '',
    currentLoop: 0,
    targetLoops: 0,
    elapsedSec: 0,
    maxDurationSec: 0,
    stopMode: 'both',
  });
  const [firedTodayKeys, setFiredTodayKeys] = useState<string[]>([]);
  const [logs, setLogs] = useState<BroadcastLogEntry[]>([]);

  const draftRef = useRef(draft);
  draftRef.current = draft;

  const dataRef = useRef(data);
  dataRef.current = data;

  const activeRunIdRef = useRef(0);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const firedSetRef = useRef<Set<string>>(new Set());
  const lastHandledTriggerIdRef = useRef<string | undefined>(
    data.remoteCommand?.triggerId
  );
  const lastClockDateRef = useRef<string>(clock.isoDate);

  // Sync external Firestore updates into draft when not currently editing locally
  useEffect(() => {
    if (!dirty) {
      setDraft(data);
    }
  }, [data, dirty]);

  const appendLog = useCallback(
    (title: string, detail: string, type: BroadcastLogEntry['type']) => {
      const nowClock = getKstClockNow();
      setLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timeText: nowClock.hhmmss,
          title,
          detail,
          type,
        },
        ...prev.slice(0, 29),
      ]);
    },
    []
  );

  // Check if current date (or todayIso) is marked closed in facilityEvents
  const isTodayClosed = useMemo(() => {
    const checkIso = clock.isoDate || todayIso;
    const closedEvent = (facilityEvents.events ?? []).find(
      (ev) => ev.isoDate === checkIso && ev.isClosed
    );
    if (closedEvent) return true;
    for (const w of facilityEvents.weeks ?? []) {
      const day = w.days.find((d) => d.isoDate === checkIso);
      if (
        day &&
        (day.tennisDome.includes('휴관') ||
          day.multipurposeGym.includes('휴관') ||
          day.badminton.includes('휴관'))
      ) {
        return true;
      }
    }
    return false;
  }, [clock.isoDate, todayIso, facilityEvents]);

  const effectiveIsWeekend = useMemo(() => {
    if (dayOverride === 'weekday') return false;
    if (dayOverride === 'weekend') return true;
    return clock.weekdayIndex === 0 || clock.weekdayIndex === 6;
  }, [dayOverride, clock.weekdayIndex]);

  const activeSlots = useMemo(
    () => (effectiveIsWeekend ? draft.weekendSlots : draft.weekdaySlots),
    [effectiveIsWeekend, draft.weekendSlots, draft.weekdaySlots]
  );

  // Build ordered timeline of pre-end (-10m) and on-end (0m) events for today
  const todayTimeline = useMemo<TimelineEventItem[]>(() => {
    const items: TimelineEventItem[] = [];
    for (const slot of activeSlots) {
      const endMins = parseTimeToMinutes(slot.endTime);
      if (endMins === null) continue;
      const preMins = endMins - 10;
      if (preMins >= 0) {
        items.push({
          key: `${clock.isoDate}|${slot.id}|pre_end`,
          slotId: slot.id,
          slotLabel: slot.label,
          slotRange: `${slot.startTime}~${slot.endTime}`,
          kind: 'pre_end',
          kindLabel: '종료 10분 전',
          triggerTime: formatMinutesToHhmm(preMins),
          triggerMinutes: preMins,
          enabled: slot.enabled && draft.preEndConfig.enabled,
        });
      }
      items.push({
        key: `${clock.isoDate}|${slot.id}|on_end`,
        slotId: slot.id,
        slotLabel: slot.label,
        slotRange: `${slot.startTime}~${slot.endTime}`,
        kind: 'on_end',
        kindLabel: '종료 정시',
        triggerTime: formatMinutesToHhmm(endMins),
        triggerMinutes: endMins,
        enabled: slot.enabled && draft.onEndConfig.enabled,
      });
    }
    return items.sort((a, b) => a.triggerMinutes - b.triggerMinutes);
  }, [activeSlots, clock.isoDate, draft.preEndConfig.enabled, draft.onEndConfig.enabled]);

  const nextScheduledEvent = useMemo(() => {
    if (!draft.masterEnabled) return null;
    if (draft.skipOnClosedDays && isTodayClosed) return null;
    const currentSecs = clock.totalMinutes * 60 + clock.seconds;
    return (
      todayTimeline.find(
        (item) =>
          item.enabled &&
          item.triggerMinutes * 60 > currentSecs &&
          !firedTodayKeys.includes(item.key)
      ) ?? null
    );
  }, [
    draft.masterEnabled,
    draft.skipOnClosedDays,
    isTodayClosed,
    clock.totalMinutes,
    clock.seconds,
    todayTimeline,
    firedTodayKeys,
  ]);

  const nextCountdownSeconds = useMemo(() => {
    if (!nextScheduledEvent) return 0;
    const targetSecs = nextScheduledEvent.triggerMinutes * 60;
    const nowSecs = clock.totalMinutes * 60 + clock.seconds;
    return Math.max(0, targetSecs - nowSecs);
  }, [nextScheduledEvent, clock.totalMinutes, clock.seconds]);

  const ensureAudioContext = useCallback(async (): Promise<AudioContext | null> => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      try {
        await audioCtxRef.current.resume();
      } catch {
        // Ignore resume failure before gesture
      }
    }
    return audioCtxRef.current;
  }, []);

  const playChime = useCallback(
    async (volume: number, runId: number) => {
      const ctx = await ensureAudioContext();
      if (!ctx || activeRunIdRef.current !== runId) return;
      const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
      const now = ctx.currentTime;
      const gainLevel = Math.min(0.4, Math.max(0.05, volume * 0.25));

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.22);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.22);
        gain.gain.exponentialRampToValueAtTime(gainLevel, now + idx * 0.22 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.22 + 0.52);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.22);
        osc.stop(now + idx * 0.22 + 0.55);
      });

      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 1100);
      });
    },
    [ensureAudioContext]
  );

  const stopBroadcast = useCallback(
    (reason?: string) => {
      activeRunIdRef.current += 1;
      if (currentAudioRef.current) {
        try {
          currentAudioRef.current.pause();
          currentAudioRef.current.currentTime = 0;
        } catch {
          // Ignore pause errors
        }
        currentAudioRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore speechSynthesis cancel errors
        }
      }
      setPlaybackStatus((prev) =>
        prev.active
          ? { ...prev, active: false }
          : {
              active: false,
              label: '',
              source: '',
              currentLoop: 0,
              targetLoops: 0,
              elapsedSec: 0,
              maxDurationSec: 0,
              stopMode: 'both',
            }
      );
      if (reason) {
        appendLog('방송 중지', reason, 'stop');
      }
    },
    [appendLog]
  );

  const fetchOrGenerateAiAudioUrl = useCallback(
    async (params: {
      text: string;
      voiceName: TennisVoiceName;
      voiceStyle: string;
      audioHash?: string;
    }): Promise<{ objectUrl: string; hash: string }> => {
      const cleanText = params.text.replace(/\s+/g, ' ').trim();
      if (!cleanText) {
        throw new Error('방송 문구가 비어 있습니다.');
      }

      const idToken = await getIdToken();
      if (!idToken) {
        throw new Error('승인된 직원 계정으로 로그인해야 AI 음성 기능을 사용할 수 있습니다.');
      }
      const authHeaders: Record<string, string> = {
        Authorization: `Bearer ${idToken}`,
      };

      if (params.audioHash && /^[a-f0-9]{64}$/.test(params.audioHash)) {
        const clipRes = await fetch(`/api/tts/clip/${params.audioHash}`, {
          headers: authHeaders,
        });
        if (clipRes.ok) {
          const blob = await clipRes.blob();
          return {
            objectUrl: URL.createObjectURL(blob),
            hash: params.audioHash,
          };
        }
      }

      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          text: cleanText,
          voiceName: params.voiceName,
          style: params.voiceStyle,
        }),
      });
      const json = (await res.json()) as Partial<TtsApiResponse>;
      if (!res.ok || !json.audioBase64 || !json.hash) {
        throw new Error(
          json.message || 'AI 음성을 생성하는 중 서버 오류가 발생했습니다.'
        );
      }
      return {
        objectUrl: base64ToBlobUrl(json.audioBase64, json.mimeType || 'audio/wav'),
        hash: json.hash,
      };
    },
    [getIdToken]
  );

  const playSingleSpeechUtterance = useCallback(
    (text: string, volume: number, runId: number): Promise<void> => {
      return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          reject(new Error('이 브라우저는 기본 음성 합성을 지원하지 않습니다.'));
          return;
        }
        if (activeRunIdRef.current !== runId) {
          resolve();
          return;
        }
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'ko-KR';
        utter.rate = 0.96;
        utter.pitch = 1.0;
        utter.volume = Math.min(1, Math.max(0.1, volume));
        const voices = window.speechSynthesis.getVoices();
        const koVoice = voices.find((v) => v.lang.toLowerCase().startsWith('ko'));
        if (koVoice) utter.voice = koVoice;

        utter.onend = () => resolve();
        utter.onerror = (ev) => {
          if (activeRunIdRef.current !== runId) {
            resolve();
          } else {
            reject(new Error(`브라우저 음성 재생 오류: ${ev.error}`));
          }
        };
        window.speechSynthesis.speak(utter);
      });
    },
    []
  );

  const playSingleAudioUrl = useCallback(
    (objectUrl: string, volume: number, runId: number): Promise<void> => {
      return new Promise((resolve, reject) => {
        if (activeRunIdRef.current !== runId) {
          resolve();
          return;
        }
        const audio = new Audio(objectUrl);
        audio.volume = Math.min(1, Math.max(0.1, volume));
        currentAudioRef.current = audio;

        const cleanup = () => {
          audio.onended = null;
          audio.onerror = null;
          audio.onpause = null;
          if (currentAudioRef.current === audio) {
            currentAudioRef.current = null;
          }
        };

        audio.onended = () => {
          cleanup();
          resolve();
        };
        audio.onerror = () => {
          cleanup();
          reject(new Error('오디오 파일 재생 중 오류가 발생했습니다.'));
        };
        audio.onpause = () => {
          if (activeRunIdRef.current !== runId) {
            cleanup();
            resolve();
          }
        };
        audio.play().catch((err: unknown) => {
          cleanup();
          const msg =
            err instanceof Error ? err.message : '브라우저 자동 재생이 차단되었습니다.';
          reject(
            new Error(
              `오디오 재생 실패: ${msg}. 태블릿 모드에서 "방송 수신 시작" 버튼을 먼저 눌러 주세요.`
            )
          );
        });
      });
    },
    []
  );

  const waitWithAbort = useCallback(async (ms: number, runId: number) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (activeRunIdRef.current !== runId) return;
      await new Promise<void>((r) => window.setTimeout(r, 150));
    }
  }, []);

  const executeBroadcastSequence = useCallback(
    async (params: {
      label: string;
      source: string;
      text: string;
      voiceName: TennisVoiceName;
      voiceStyle: string;
      chimeEnabled: boolean;
      stopMode: BroadcastStopMode;
      repeatCount: number;
      maxDurationSec: number;
      intervalSec: number;
      audioHash?: string;
      engineMode?: BroadcastEngineMode;
      volume?: number;
      logType: BroadcastLogEntry['type'];
    }): Promise<string | undefined> => {
      stopBroadcast();
      const runId = activeRunIdRef.current;
      setApiError(null);

      const effectiveEngine = params.engineMode ?? draftRef.current.engineMode;
      const effectiveVolume = params.volume ?? draftRef.current.volume;
      const safeRepeat = Math.max(1, Math.min(15, params.repeatCount));
      const safeMaxSec = Math.max(10, Math.min(600, params.maxDurationSec));
      const safeIntervalSec = Math.max(1, Math.min(30, params.intervalSec));
      const maxLoopsSafety =
        params.stopMode === 'duration' ? 20 : safeRepeat;

      let objectUrl: string | null = null;
      let resolvedHash = params.audioHash;

      try {
        if (effectiveEngine === 'ai_tts') {
          setPlaybackStatus({
            active: true,
            label: `${params.label} (AI 음성 준비 중...)`,
            source: params.source,
            currentLoop: 0,
            targetLoops:
              params.stopMode === 'duration' ? 0 : safeRepeat,
            elapsedSec: 0,
            maxDurationSec: safeMaxSec,
            stopMode: params.stopMode,
          });

          const ttsResult = await fetchOrGenerateAiAudioUrl({
            text: params.text,
            voiceName: params.voiceName,
            voiceStyle: params.voiceStyle,
            audioHash: params.audioHash,
          });
          objectUrl = ttsResult.objectUrl;
          resolvedHash = ttsResult.hash;
        }

        if (activeRunIdRef.current !== runId) {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          return resolvedHash;
        }

        const startedAt = Date.now();
        appendLog(
          params.label,
          `${params.source} · ${formatStopModeSummary(
            params.stopMode,
            safeRepeat,
            safeMaxSec
          )}`,
          params.logType
        );

        if (params.chimeEnabled) {
          setPlaybackStatus({
            active: true,
            label: `${params.label} (안내 차임벨 송출)`,
            source: params.source,
            currentLoop: 0,
            targetLoops: params.stopMode === 'duration' ? 0 : safeRepeat,
            elapsedSec: 0,
            maxDurationSec: safeMaxSec,
            stopMode: params.stopMode,
          });
          await playChime(effectiveVolume, runId);
        }

        let loopIdx = 0;
        while (activeRunIdRef.current === runId && loopIdx < maxLoopsSafety) {
          const elapsedMs = Date.now() - startedAt;
          if (
            (params.stopMode === 'duration' || params.stopMode === 'both') &&
            loopIdx > 0 &&
            elapsedMs >= safeMaxSec * 1000
          ) {
            appendLog(
              '제한 시간 도달 자동 종료',
              `${Math.round(elapsedMs / 1000)}초 경과로 반복 종료 (${loopIdx}회 송출 완료)`,
              'stop'
            );
            break;
          }

          loopIdx += 1;
          setPlaybackStatus({
            active: true,
            label: params.label,
            source: params.source,
            currentLoop: loopIdx,
            targetLoops: params.stopMode === 'duration' ? 0 : safeRepeat,
            elapsedSec: Math.round((Date.now() - startedAt) / 1000),
            maxDurationSec: safeMaxSec,
            stopMode: params.stopMode,
          });

          if (effectiveEngine === 'ai_tts' && objectUrl) {
            await playSingleAudioUrl(objectUrl, effectiveVolume, runId);
          } else {
            await playSingleSpeechUtterance(params.text, effectiveVolume, runId);
          }

          if (activeRunIdRef.current !== runId) break;

          // Check termination right after utterance finishes cleanly
          const afterElapsedMs = Date.now() - startedAt;
          if (
            (params.stopMode === 'count' || params.stopMode === 'both') &&
            loopIdx >= safeRepeat
          ) {
            appendLog(
              '설정 횟수 완료 자동 종료',
              `${loopIdx}회 송출 완료 후 자동 종료`,
              'stop'
            );
            break;
          }
          if (
            (params.stopMode === 'duration' || params.stopMode === 'both') &&
            afterElapsedMs >= safeMaxSec * 1000
          ) {
            appendLog(
              '제한 시간 도달 자동 종료',
              `${Math.round(afterElapsedMs / 1000)}초 경과 후 자동 종료`,
              'stop'
            );
            break;
          }

          await waitWithAbort(safeIntervalSec * 1000, runId);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : '방송 송출 중 오류가 발생했습니다.';
        setApiError(msg);
        appendLog('방송 오류', msg, 'error');
      } finally {
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
        }
        if (activeRunIdRef.current === runId) {
          setPlaybackStatus((prev) => ({ ...prev, active: false }));
        }
      }
      return resolvedHash;
    },
    [
      appendLog,
      fetchOrGenerateAiAudioUrl,
      playChime,
      playSingleAudioUrl,
      playSingleSpeechUtterance,
      stopBroadcast,
      waitWithAbort,
    ]
  );

  // Elapsed seconds ticker while playback is active
  useEffect(() => {
    if (!playbackStatus.active) return;
    const timer = window.setInterval(() => {
      setPlaybackStatus((prev) =>
        prev.active ? { ...prev, elapsedSec: prev.elapsedSec + 1 } : prev
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [playbackStatus.active]);

  // Live KST clock & automatic scheduled trigger check (when Tablet Armed)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nowClock = getKstClockNow();
      setClock(nowClock);

      if (lastClockDateRef.current !== nowClock.isoDate) {
        lastClockDateRef.current = nowClock.isoDate;
        firedSetRef.current.clear();
        setFiredTodayKeys([]);
      }

      const currentCfg = draftRef.current;
      if (!tabletArmed || !currentCfg.masterEnabled) return;
      if (currentCfg.skipOnClosedDays && isTodayClosed) return;

      const isWknd =
        dayOverride === 'weekday'
          ? false
          : dayOverride === 'weekend'
          ? true
          : nowClock.weekdayIndex === 0 || nowClock.weekdayIndex === 6;

      const slots = isWknd ? currentCfg.weekendSlots : currentCfg.weekdaySlots;

      for (const slot of slots) {
        if (!slot.enabled) continue;
        const endMins = parseTimeToMinutes(slot.endTime);
        if (endMins === null) continue;
        const preMins = endMins - 10;

        const preKey = `${nowClock.isoDate}|${slot.id}|pre_end`;
        if (
          currentCfg.preEndConfig.enabled &&
          preMins >= 0 &&
          nowClock.totalMinutes === preMins &&
          !firedSetRef.current.has(preKey)
        ) {
          firedSetRef.current.add(preKey);
          setFiredTodayKeys(Array.from(firedSetRef.current));
          void executeBroadcastSequence({
            label: `${slot.label} 종료 10분 전 안내`,
            source: `자동 예약 (${formatMinutesToHhmm(preMins)})`,
            ...currentCfg.preEndConfig,
            logType: 'auto',
          });
          break;
        }

        const onKey = `${nowClock.isoDate}|${slot.id}|on_end`;
        if (
          currentCfg.onEndConfig.enabled &&
          nowClock.totalMinutes === endMins &&
          !firedSetRef.current.has(onKey)
        ) {
          firedSetRef.current.add(onKey);
          setFiredTodayKeys(Array.from(firedSetRef.current));
          void executeBroadcastSequence({
            label: `${slot.label} 종료 정시 안내`,
            source: `자동 예약 (${formatMinutesToHhmm(endMins)})`,
            ...currentCfg.onEndConfig,
            logType: 'auto',
          });
          break;
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [dayOverride, executeBroadcastSequence, isTodayClosed, tabletArmed]);

  // Listen for remote commands sent from Office PC via Firestore
  useEffect(() => {
    const cmd = data.remoteCommand;
    if (!cmd?.triggerId) return;
    if (lastHandledTriggerIdRef.current === cmd.triggerId) return;
    lastHandledTriggerIdRef.current = cmd.triggerId;

    if (!tabletArmed) return;

    if (cmd.action === 'stop_now') {
      stopBroadcast(`사무실 원격 중지 (${cmd.issuedBy})`);
      return;
    }

    const fallbackRule =
      cmd.action === 'play_pre_end'
        ? dataRef.current.preEndConfig
        : dataRef.current.onEndConfig;

    const actionLabel =
      cmd.action === 'play_pre_end'
        ? '종료 10분 전 원격 송출'
        : cmd.action === 'play_on_end'
        ? '종료 정시 원격 송출'
        : '사무실 긴급·수동 원격 방송';

    void executeBroadcastSequence({
      label: actionLabel,
      source: `원격 지시 (${cmd.issuedBy})`,
      text: cmd.text ?? fallbackRule.text,
      voiceName: cmd.voiceName ?? fallbackRule.voiceName,
      voiceStyle: cmd.voiceStyle ?? fallbackRule.voiceStyle,
      chimeEnabled: cmd.chimeEnabled ?? fallbackRule.chimeEnabled,
      stopMode: cmd.stopMode ?? fallbackRule.stopMode,
      repeatCount: cmd.repeatCount ?? fallbackRule.repeatCount,
      maxDurationSec: cmd.maxDurationSec ?? fallbackRule.maxDurationSec,
      intervalSec: cmd.intervalSec ?? fallbackRule.intervalSec,
      audioHash: cmd.audioHash ?? fallbackRule.audioHash,
      logType: 'remote',
    });
  }, [data.remoteCommand, executeBroadcastSequence, stopBroadcast, tabletArmed]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      activeRunIdRef.current += 1;
      if (currentAudioRef.current) {
        try {
          currentAudioRef.current.pause();
        } catch {
          // Ignore
        }
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const handleToggleTabletArmed = async () => {
    if (tabletArmed) {
      stopBroadcast('태블릿 수신 대기 해제');
      setTabletArmed(false);
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // Ignore
        }
        wakeLockRef.current = null;
      }
      setWakeLockActive(false);
      return;
    }

    setApiError(null);
    lastHandledTriggerIdRef.current = data.remoteCommand?.triggerId;
    const ctx = await ensureAudioContext();
    if (ctx) {
      // Soft single confirmation beep so browser marks audio playback as user-authorized
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        gain.gain.setValueAtTime(0.001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.3);
      } catch {
        // Ignore tone error
      }
    }

    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      try {
        const navWithWake = navigator as unknown as {
          wakeLock?: {
            request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
          };
        };
        if (navWithWake.wakeLock) {
          wakeLockRef.current = await navWithWake.wakeLock.request('screen');
          setWakeLockActive(true);
        }
      } catch {
        setWakeLockActive(false);
      }
    }

    setTabletArmed(true);
    appendLog('태블릿 수신 대기 시작', '자동 시간표 및 사무실 원격 제어 활성화', 'local');
  };

  const handleCopyTabletLink = async () => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}${window.location.pathname}?tab=tennis_broadcast&view=tablet`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setApiError(`복사에 실패했습니다. 아래 주소를 태블릿에서 열어 주세요: ${url}`);
    }
  };

  const updateDraft = (updater: (prev: TennisBroadcastPayload) => TennisBroadcastPayload) => {
    setDraft((prev) => updater(prev));
    setDirty(true);
  };

  const updateRuleConfig = (
    target: 'preEndConfig' | 'onEndConfig',
    patch: Partial<TennisBroadcastRuleConfig>
  ) => {
    updateDraft((prev) => {
      const current = prev[target];
      const textOrVoiceChanged =
        (patch.text !== undefined && patch.text !== current.text) ||
        (patch.voiceName !== undefined && patch.voiceName !== current.voiceName) ||
        (patch.voiceStyle !== undefined && patch.voiceStyle !== current.voiceStyle);
      return {
        ...prev,
        [target]: {
          ...current,
          ...patch,
          audioHash: textOrVoiceChanged ? undefined : patch.audioHash ?? current.audioHash,
        },
      };
    });
  };

  const handlePreviewRule = async (target: 'preEndConfig' | 'onEndConfig') => {
    const cfg = draft[target];
    setGeneratingKey(target);
    setApiError(null);
    try {
      const hash = await executeBroadcastSequence({
        label:
          target === 'preEndConfig'
            ? '종료 10분 전 미리듣기'
            : '종료 정시 미리듣기',
        source: '사무실 PC 미리듣기',
        ...cfg,
        repeatCount: 1,
        stopMode: 'count',
        logType: 'local',
      });
      if (hash && hash !== cfg.audioHash) {
        updateRuleConfig(target, { audioHash: hash });
      }
    } finally {
      setGeneratingKey(null);
    }
  };

  const handleSaveSettings = async () => {
    if (!isEditor || saving) return;
    setSaving(true);
    setApiError(null);
    try {
      const nextPayload = { ...draft };
      if (nextPayload.engineMode === 'ai_tts') {
        const idToken = await getIdToken();
        const authHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        };
        if (nextPayload.preEndConfig.text.trim() && !nextPayload.preEndConfig.audioHash) {
          try {
            const res = await fetch('/api/tts', {
              method: 'POST',
              headers: authHeaders,
              body: JSON.stringify({
                text: nextPayload.preEndConfig.text,
                voiceName: nextPayload.preEndConfig.voiceName,
                style: nextPayload.preEndConfig.voiceStyle,
              }),
            });
            if (res.ok) {
              const json = (await res.json()) as Partial<TtsApiResponse>;
              if (json.hash) {
                nextPayload.preEndConfig = {
                  ...nextPayload.preEndConfig,
                  audioHash: json.hash,
                };
              }
            }
          } catch {
            // Non-blocking: tablet can still generate on demand if key is configured later
          }
        }
        if (nextPayload.onEndConfig.text.trim() && !nextPayload.onEndConfig.audioHash) {
          try {
            const res = await fetch('/api/tts', {
              method: 'POST',
              headers: authHeaders,
              body: JSON.stringify({
                text: nextPayload.onEndConfig.text,
                voiceName: nextPayload.onEndConfig.voiceName,
                style: nextPayload.onEndConfig.voiceStyle,
              }),
            });
            if (res.ok) {
              const json = (await res.json()) as Partial<TtsApiResponse>;
              if (json.hash) {
                nextPayload.onEndConfig = {
                  ...nextPayload.onEndConfig,
                  audioHash: json.hash,
                };
              }
            }
          } catch {
            // Non-blocking
          }
        }
      }

      await onSave(nextPayload);
      setDraft(nextPayload);
      setDirty(false);
      setBannerSuccess('안내방송 설정과 운영 시간표가 실시간 클라우드에 저장되었습니다.');
      window.setTimeout(() => setBannerSuccess(null), 3500);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : '설정 저장 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendRemoteCommand = async (
    action: 'play_pre_end' | 'play_on_end' | 'play_manual' | 'stop_now'
  ) => {
    if (!isEditor || saving) return;
    setSaving(true);
    setApiError(null);
    try {
      let generatedHash: string | undefined;
      if (action === 'play_manual') {
        const clean = manualText.replace(/\s+/g, ' ').trim();
        if (!clean) {
          setApiError('태블릿으로 전송할 안내 문구를 입력해 주세요.');
          setSaving(false);
          return;
        }
        if (draft.engineMode === 'ai_tts') {
          const idToken = await getIdToken();
          if (!idToken) {
            throw new Error('승인된 직원 계정으로 로그인해야 AI 음성 기능을 사용할 수 있습니다.');
          }
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              text: clean,
              voiceName: manualVoice,
              style: '차분하고 또렷한 공공 체육센터 아나운서 목소리',
            }),
          });
          const json = (await res.json()) as Partial<TtsApiResponse>;
          if (!res.ok) {
            throw new Error(
              json.message || 'AI 음성 변환에 실패하여 원격 방송을 전송하지 못했습니다.'
            );
          }
          generatedHash = json.hash;
        }
      }

      const issuedAt = new Date().toISOString();
      const triggerId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const issuer = adminDisplayName || '관리자';

      const base = draft;
      const remoteCommand =
        action === 'stop_now'
          ? {
              triggerId,
              action: 'stop_now' as const,
              issuedAt,
              issuedBy: issuer,
            }
          : action === 'play_manual'
          ? {
              triggerId,
              action: 'play_manual' as const,
              text: manualText.trim(),
              voiceName: manualVoice,
              voiceStyle: '차분하고 또렷한 공공 체육센터 아나운서 목소리',
              chimeEnabled: manualChime,
              stopMode: manualStopMode,
              repeatCount: manualRepeatCount,
              maxDurationSec: manualMaxDurationSec,
              intervalSec: manualIntervalSec,
              audioHash: generatedHash,
              issuedAt,
              issuedBy: issuer,
            }
          : {
              triggerId,
              action,
              text:
                action === 'play_pre_end'
                  ? base.preEndConfig.text
                  : base.onEndConfig.text,
              voiceName:
                action === 'play_pre_end'
                  ? base.preEndConfig.voiceName
                  : base.onEndConfig.voiceName,
              voiceStyle:
                action === 'play_pre_end'
                  ? base.preEndConfig.voiceStyle
                  : base.onEndConfig.voiceStyle,
              chimeEnabled:
                action === 'play_pre_end'
                  ? base.preEndConfig.chimeEnabled
                  : base.onEndConfig.chimeEnabled,
              stopMode:
                action === 'play_pre_end'
                  ? base.preEndConfig.stopMode
                  : base.onEndConfig.stopMode,
              repeatCount:
                action === 'play_pre_end'
                  ? base.preEndConfig.repeatCount
                  : base.onEndConfig.repeatCount,
              maxDurationSec:
                action === 'play_pre_end'
                  ? base.preEndConfig.maxDurationSec
                  : base.onEndConfig.maxDurationSec,
              intervalSec:
                action === 'play_pre_end'
                  ? base.preEndConfig.intervalSec
                  : base.onEndConfig.intervalSec,
              audioHash:
                action === 'play_pre_end'
                  ? base.preEndConfig.audioHash
                  : base.onEndConfig.audioHash,
              issuedAt,
              issuedBy: issuer,
            };

      const nextPayload: TennisBroadcastPayload = {
        ...base,
        remoteCommand,
      };
      await onSave(nextPayload);
      setDraft(nextPayload);
      setDirty(false);
      const label =
        action === 'stop_now'
          ? '태블릿 방송 즉시 중지 명령이 전송되었습니다.'
          : '테니스장 태블릿으로 즉시 방송 명령이 전송되었습니다.';
      setBannerSuccess(label);
      window.setTimeout(() => setBannerSuccess(null), 3500);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : '원격 명령 전송 실패');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSlot = () => {
    const startMins = parseTimeToMinutes(newSlotStart);
    const endMins = parseTimeToMinutes(newSlotEnd);
    if (startMins === null || endMins === null || endMins <= startMins) {
      setApiError('시작 시간과 종료 시간을 올바르게 입력해 주세요. (종료 > 시작)');
      return;
    }
    const key = scheduleTab === 'weekday' ? 'weekdaySlots' : 'weekendSlots';
    const currentList = draft[key];
    const defaultLabel = `${scheduleTab === 'weekday' ? '평일' : '주말'} ${
      currentList.length + 1
    }회차`;
    const newSlot: TennisBroadcastSlot = {
      id: `${scheduleTab === 'weekday' ? 'wd' : 'we'}-${Date.now()}`,
      label: newSlotLabel.trim() || defaultLabel,
      startTime: newSlotStart,
      endTime: newSlotEnd,
      enabled: true,
    };
    const nextList = [...currentList, newSlot].sort((a, b) =>
      a.endTime.localeCompare(b.endTime)
    );
    updateDraft((prev) => ({ ...prev, [key]: nextList }));
    setNewSlotLabel('');
    setApiError(null);
  };

  const handleUpdateSlot = (
    slotId: string,
    patch: Partial<TennisBroadcastSlot>
  ) => {
    const key = scheduleTab === 'weekday' ? 'weekdaySlots' : 'weekendSlots';
    updateDraft((prev) => ({
      ...prev,
      [key]: prev[key].map((s) => (s.id === slotId ? { ...s, ...patch } : s)),
    }));
  };

  const handleDeleteSlot = (slotId: string) => {
    const key = scheduleTab === 'weekday' ? 'weekdaySlots' : 'weekendSlots';
    updateDraft((prev) => ({
      ...prev,
      [key]: prev[key].filter((s) => s.id !== slotId),
    }));
  };

  const renderRuleEditorCard = (
    target: 'preEndConfig' | 'onEndConfig',
    title: string,
    subtitle: string,
    accentClass: string
  ) => {
    const cfg = draft[target];
    const isBusy = generatingKey === target;

    return (
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
          <div>
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-sm ${accentClass}`} />
              <h3 className="text-sm font-bold text-slate-900">{title}</h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cfg.enabled}
              disabled={!isEditor}
              onChange={(e) =>
                updateRuleConfig(target, { enabled: e.target.checked })
              }
              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            자동 사용
          </label>
        </div>

        <div className="p-5 space-y-4 flex-1">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700">
                안내 방송 문구 (AI 음성 변환 텍스트)
              </label>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {cfg.text.length} / 400자
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={400}
              disabled={!isEditor}
              value={cfg.text}
              onChange={(e) =>
                updateRuleConfig(target, { text: e.target.value })
              }
              placeholder="안내 방송으로 송출할 문구를 입력하세요..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                AI 아나운서 목소리
              </label>
              <select
                disabled={!isEditor}
                value={cfg.voiceName}
                onChange={(e) =>
                  updateRuleConfig(target, {
                    voiceName: e.target.value as TennisVoiceName,
                  })
                }
                className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                차임벨 및 음성 준비 상태
              </label>
              <div className="flex items-center justify-between px-3 py-2 border border-slate-200 rounded-lg bg-slate-50/70">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isEditor}
                    checked={cfg.chimeEnabled}
                    onChange={(e) =>
                      updateRuleConfig(target, { chimeEnabled: e.target.checked })
                    }
                    className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                  />
                  시작 전 딩동댕 차임벨
                </label>
                <span
                  className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                    cfg.audioHash
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {cfg.audioHash ? 'AI 캐시 완료' : '미생성'}
                </span>
              </div>
            </div>
          </div>

          {/* Termination condition settings */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                자동 종료 조건 설정
              </span>
              <span className="text-[11px] font-semibold text-blue-700">
                {formatStopModeSummary(
                  cfg.stopMode,
                  cfg.repeatCount,
                  cfg.maxDurationSec
                )}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'both', label: '횟수 + 시간 복합' },
                  { id: 'count', label: '반복 횟수 종료' },
                  { id: 'duration', label: '제한 시간 종료' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!isEditor}
                  onClick={() => updateRuleConfig(target, { stopMode: opt.id })}
                  className={`px-2 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                    cfg.stopMode === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  } disabled:opacity-60`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  반복 횟수 (회)
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  disabled={!isEditor || cfg.stopMode === 'duration'}
                  value={cfg.repeatCount}
                  onChange={(e) =>
                    updateRuleConfig(target, {
                      repeatCount: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  최대 시간 (초)
                </label>
                <input
                  type="number"
                  min={15}
                  max={300}
                  step={5}
                  disabled={!isEditor || cfg.stopMode === 'count'}
                  value={cfg.maxDurationSec}
                  onChange={(e) =>
                    updateRuleConfig(target, {
                      maxDurationSec: Math.max(
                        15,
                        Math.min(300, Number(e.target.value) || 60)
                      ),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  반복 간격 (초)
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  disabled={!isEditor}
                  value={cfg.intervalSec}
                  onChange={(e) =>
                    updateRuleConfig(target, {
                      intervalSec: Math.max(1, Math.min(20, Number(e.target.value) || 3)),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md bg-white disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handlePreviewRule(target)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 text-blue-700" />
            {isBusy ? 'AI 음성 생성 중...' : 'AI 음성 생성·미리듣기 (1회)'}
          </button>

          {isEditor && (
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void handleSendRemoteCommand(
                  target === 'preEndConfig' ? 'play_pre_end' : 'play_on_end'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              태블릿으로 즉시 송출
            </button>
          )}
        </div>
      </section>
    );
  };

  const currentEditSlots =
    scheduleTab === 'weekday' ? draft.weekdaySlots : draft.weekendSlots;

  return (
    <div className="space-y-5">
      {/* Top Header & Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              양벌테니스돔 자동 안내방송 · 원격 제어
            </h2>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold ${
                draft.masterEnabled
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {draft.masterEnabled ? '자동 예약 ON' : '자동 예약 OFF'}
            </span>
            {isTodayClosed && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-amber-100 text-amber-800">
                오늘 휴관일 등록됨
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            매 회차 종료 10분 전 및 종료 정시에 AI 아나운서 음성 안내를 자동 송출하며, 사무실 PC에서 현장 태블릿을 실시간 제어할 수 있습니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('office')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'office'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              사무실 원격 관리
            </button>
            <button
              type="button"
              onClick={() => setViewMode('tablet')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'tablet'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Tablet className="w-3.5 h-3.5" />
              태블릿 방송 수신 대기
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyTabletLink()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                태블릿 링크 복사됨
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                태블릿 수신 링크 복사
              </>
            )}
          </button>
        </div>
      </div>

      {/* Feedback & Error Banners */}
      {apiError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-start justify-between gap-3 text-xs text-rose-800">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span className="font-medium leading-relaxed">{apiError}</span>
          </div>
          <button
            type="button"
            onClick={() => setApiError(null)}
            className="text-rose-700 font-bold hover:underline shrink-0"
          >
            닫기
          </button>
        </div>
      )}

      {bannerSuccess && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-semibold text-emerald-800">
          {bannerSuccess}
        </div>
      )}

      {/* Live Playback Banner (visible in both modes whenever playing) */}
      {playbackStatus.active && (
        <div className="bg-blue-950 text-white rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border border-blue-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-800 flex items-center justify-center shrink-0">
              <Volume2 className="w-5 h-5 text-blue-200 animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{playbackStatus.label}</div>
              <div className="text-xs text-blue-200 font-mono tabular-nums mt-0.5">
                {playbackStatus.source} ·{' '}
                {playbackStatus.currentLoop > 0
                  ? `${playbackStatus.currentLoop}${
                      playbackStatus.targetLoops > 0
                        ? `/${playbackStatus.targetLoops}`
                        : ''
                    }회차 송출 중`
                  : '준비 중'}{' '}
                · 경과 {playbackStatus.elapsedSec}초
                {playbackStatus.stopMode !== 'count' &&
                  ` / 최대 ${playbackStatus.maxDurationSec}초`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => stopBroadcast('사용자 수동 중지')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shrink-0"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            방송 즉시 중지
          </button>
        </div>
      )}

      {/* ======================= TABLET RECEPTION VIEW ======================= */}
      {viewMode === 'tablet' && (
        <div className="space-y-5">
          {/* Primary Reception Control Card */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-slate-900 text-white rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-slate-400">
                    현재 시각 (한국 표준시 · KST)
                  </div>
                  <div className="text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight mt-1">
                    {clock.hhmmss}
                  </div>
                  <div className="text-xs text-slate-300 mt-1 font-mono tabular-nums">
                    {clock.isoDate} ({clock.weekdayLabel}요일) ·{' '}
                    {effectiveIsWeekend ? '주말·공휴일 시간표 적용' : '평일 시간표 적용'}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5">
                  <span
                    className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                      tabletArmed
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                    }`}
                  >
                    {tabletArmed ? '방송 수신 대기 중' : '수신 대기 꺼짐 (오디오 잠금)'}
                  </span>
                  {tabletArmed && (
                    <span className="text-[11px] text-slate-400">
                      {wakeLockActive
                        ? '화면 꺼짐 방지 활성화됨'
                        : '화면 자동 꺼짐을 기기 설정에서 꺼주세요'}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => void handleToggleTabletArmed()}
                  className={`inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-bold transition-colors ${
                    tabletArmed
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-blue-600 hover:bg-blue-500 text-white'
                  }`}
                >
                  {tabletArmed ? (
                    <>
                      <VolumeX className="w-4 h-4" />
                      방송 수신 중지
                    </>
                  ) : (
                    <>
                      <Radio className="w-4 h-4" />
                      방송 수신 시작 (스피커 연결 필수 클릭)
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void executeBroadcastSequence({
                      label: '태블릿 스피커 테스트 방송',
                      source: '태블릿 현장 테스트',
                      text: '양벌테니스돔 방송 스피커 연결 테스트 중입니다. 정상적으로 소리가 들리면 수신 대기 준비가 완료되었습니다.',
                      voiceName: draft.preEndConfig.voiceName,
                      voiceStyle: draft.preEndConfig.voiceStyle,
                      chimeEnabled: true,
                      stopMode: 'count',
                      repeatCount: 1,
                      maxDurationSec: 30,
                      intervalSec: 2,
                      logType: 'local',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-3 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700"
                >
                  <Play className="w-3.5 h-3.5" />
                  현장 스피커 테스트
                </button>

                <div className="ml-auto flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">시간표 기준:</span>
                  <select
                    value={dayOverride}
                    onChange={(e) =>
                      setDayOverride(e.target.value as DayScheduleOverride)
                    }
                    className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-700"
                  >
                    <option value="auto">자동 ({clock.weekdayLabel}요일)</option>
                    <option value="weekday">평일 시간표 강제</option>
                    <option value="weekend">주말·공휴일 시간표 강제</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Next Broadcast Countdown Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">
                    다음 자동 방송 예정
                  </span>
                  <Clock className="w-4 h-4 text-slate-400" />
                </div>

                {draft.skipOnClosedDays && isTodayClosed ? (
                  <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    오늘은 시설 휴관일로 등록되어 자동 안내방송을 건너뜁니다.
                  </div>
                ) : !draft.masterEnabled ? (
                  <div className="mt-4 p-3 rounded-lg bg-slate-100 text-xs text-slate-600">
                    사무실에서 자동 예약 방송을 비활성화(OFF) 상태로 설정했습니다. (원격 수동 방송은 수신 가능)
                  </div>
                ) : nextScheduledEvent ? (
                  <div className="mt-3 space-y-2">
                    <div className="text-3xl font-bold font-mono tabular-nums text-blue-700">
                      {formatCountdown(nextCountdownSeconds)}
                    </div>
                    <div className="text-sm font-bold text-slate-900">
                      {nextScheduledEvent.slotLabel} · {nextScheduledEvent.kindLabel}
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      예정 시각 {nextScheduledEvent.triggerTime} (코트 {nextScheduledEvent.slotRange})
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 text-xs text-slate-500 leading-relaxed">
                    오늘 예정된 자동 방송 회차가 모두 종료되었습니다.
                  </div>
                )}
              </div>

              <div className="pt-4 mt-4 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
                <span>스피커 음량 설정</span>
                <span className="font-mono font-bold text-slate-800">
                  {Math.round(draft.volume * 100)}%
                </span>
              </div>
            </div>
          </div>

          {!tabletArmed && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <span className="font-bold">태블릿 안내:</span> 브라우저 보안 정책상 자동 음성 송출을 위해서는 최초 1회{' '}
                <span className="font-bold underline">방송 수신 시작</span> 버튼을 터치해 오디오 권한을 열어 두어야 합니다.
              </div>
            </div>
          )}

          {/* Today's Timeline + Live Logs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
                <h3 className="text-sm font-bold text-slate-900">
                  오늘 자동 방송 시간표 ({effectiveIsWeekend ? '주말·공휴일' : '평일'})
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  총 {todayTimeline.filter((t) => t.enabled).length}건 예약
                </span>
              </div>
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {todayTimeline.map((item) => {
                  const fired = firedTodayKeys.includes(item.key);
                  const passed = item.triggerMinutes < clock.totalMinutes;
                  const isNext = nextScheduledEvent?.key === item.key;

                  return (
                    <div
                      key={item.key}
                      className={`px-5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                        isNext ? 'bg-blue-50/70' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono font-bold tabular-nums text-slate-900 text-sm">
                          {item.triggerTime}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 truncate">
                            {item.slotLabel} ·{' '}
                            <span
                              className={
                                item.kind === 'pre_end'
                                  ? 'text-amber-700'
                                  : 'text-blue-700'
                              }
                            >
                              {item.kindLabel}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                            운영 {item.slotRange}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                          !item.enabled
                            ? 'bg-slate-100 text-slate-400'
                            : fired
                            ? 'bg-emerald-100 text-emerald-800'
                            : isNext
                            ? 'bg-blue-600 text-white'
                            : passed
                            ? 'bg-slate-100 text-slate-500'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {!item.enabled
                          ? '비활성'
                          : fired
                          ? '송출 완료'
                          : isNext
                          ? '다음 방송'
                          : passed
                          ? '시간 경과'
                          : '대기'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
                <h3 className="text-sm font-bold text-slate-900">
                  수신·송출 이력 로그
                </h3>
                {logs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLogs([])}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800"
                  >
                    이력 지우기
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {logs.length === 0 ? (
                  <div className="px-5 py-10 text-center text-xs text-slate-400">
                    아직 송출된 안내방송 기록이 없습니다.
                  </div>
                ) : (
                  logs.map((entry) => (
                    <div key={entry.id} className="px-5 py-3 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-bold ${
                            entry.type === 'error'
                              ? 'text-rose-700'
                              : entry.type === 'remote'
                              ? 'text-blue-700'
                              : entry.type === 'stop'
                              ? 'text-amber-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {entry.title}
                        </span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {entry.timeText}
                        </span>
                      </div>
                      <p className="text-slate-600">{entry.detail}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================= OFFICE MANAGEMENT VIEW ======================= */}
      {viewMode === 'office' && (
        <div className="space-y-5">
          {!isEditor && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 font-medium">
              현재 조회 전용 상태입니다. 방송 문구 수정, 시간표 편집 및 태블릿 원격 송출은 좌측 하단 관리자 로그인 후 이용할 수 있습니다.
            </div>
          )}

          {/* Global Controls + Save Bar */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-slate-500" />
                <h3 className="text-sm font-bold text-slate-900">
                  공통 제어 및 음성 엔진 설정
                </h3>
              </div>

              {isEditor && (
                <div className="flex items-center gap-2">
                  {dirty && (
                    <span className="text-xs font-semibold text-amber-700">
                      저장되지 않은 변경사항 있음
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveSettings()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? '저장 중...' : '전체 설정 저장 (태블릿 동기화)'}
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    자동 예약 방송 활성화
                  </div>
                  <div className="text-[11px] text-slate-500">
                    10분 전·정시 자동 실행
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled={!isEditor}
                  checked={draft.masterEnabled}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      masterEnabled: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 rounded border-slate-300 text-blue-600"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    휴관일 자동 건너뛰기
                  </div>
                  <div className="text-[11px] text-slate-500">
                    행사·휴관 일정 연동
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled={!isEditor}
                  checked={draft.skipOnClosedDays}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      skipOnClosedDays: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 rounded border-slate-300 text-blue-600"
                />
              </label>

              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                <label className="block text-xs font-bold text-slate-900 mb-1">
                  음성 변환 엔진
                </label>
                <select
                  disabled={!isEditor}
                  value={draft.engineMode}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      engineMode: e.target.value as BroadcastEngineMode,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md bg-white disabled:bg-slate-100"
                >
                  <option value="ai_tts">AI 아나운서 음성 (고품질)</option>
                  <option value="browser_speech">브라우저 기본 한국어 음성</option>
                </select>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-900">
                    출력 음량
                  </span>
                  <span className="text-xs font-mono font-bold tabular-nums text-blue-700">
                    {Math.round(draft.volume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  disabled={!isEditor}
                  value={Math.round(draft.volume * 100)}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      volume: Number(e.target.value) / 100,
                    }))
                  }
                  className="w-full accent-blue-700 cursor-pointer"
                />
              </div>
            </div>
          </section>

          {/* 10분 전 & 종료 정시 방송 규칙 카드 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {renderRuleEditorCard(
              'preEndConfig',
              '종료 10분 전 자동 안내방송',
              '각 운영 회차 종료 시각 10분 전에 자동으로 재생됩니다.',
              'bg-amber-500'
            )}
            {renderRuleEditorCard(
              'onEndConfig',
              '종료 정시 자동 안내방송',
              '각 운영 회차 종료 정시(00초)에 자동으로 재생됩니다.',
              'bg-blue-600'
            )}
          </div>

          {/* 사무실 -> 태블릿 긴급 / 수동 원격 즉시 방송 */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-slate-50/70">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-blue-700" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    사무실 → 테니스장 태블릿 즉시 원격 방송
                  </h3>
                  <p className="text-xs text-slate-500">
                    긴급 공지나 현장 안내 문구를 입력해 현장 태블릿 스피커로 즉시 송출하거나 진행 중인 방송을 중단합니다.
                  </p>
                </div>
              </div>

              {data.remoteCommand && (
                <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                  최근 원격 지시: {data.remoteCommand.issuedBy} (
                  {data.remoteCommand.issuedAt.slice(11, 19)})
                </div>
              )}
            </div>

            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">
                  자주 쓰는 안내 문구:
                </span>
                {QUICK_REMOTE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={!isEditor}
                    onClick={() => setManualText(preset.text)}
                    className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-50"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={2}
                maxLength={400}
                disabled={!isEditor}
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder="테니스장 태블릿으로 즉시 송출할 긴급·안내 멘트를 입력하세요..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    목소리
                  </label>
                  <select
                    disabled={!isEditor}
                    value={manualVoice}
                    onChange={(e) =>
                      setManualVoice(e.target.value as TennisVoiceName)
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.value}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    종료 방식
                  </label>
                  <select
                    disabled={!isEditor}
                    value={manualStopMode}
                    onChange={(e) =>
                      setManualStopMode(e.target.value as BroadcastStopMode)
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="both">횟수+시간 복합</option>
                    <option value="count">횟수 종료</option>
                    <option value="duration">시간 종료</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    반복 (회)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    disabled={!isEditor || manualStopMode === 'duration'}
                    value={manualRepeatCount}
                    onChange={(e) =>
                      setManualRepeatCount(
                        Math.max(1, Math.min(10, Number(e.target.value) || 1))
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    최대 시간 (초)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={300}
                    step={5}
                    disabled={!isEditor || manualStopMode === 'count'}
                    value={manualMaxDurationSec}
                    onChange={(e) =>
                      setManualMaxDurationSec(
                        Math.max(15, Math.min(300, Number(e.target.value) || 60))
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    간격 (초)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    disabled={!isEditor}
                    value={manualIntervalSec}
                    onChange={(e) =>
                      setManualIntervalSec(
                        Math.max(1, Math.min(20, Number(e.target.value) || 3))
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                  />
                </div>

                <label className="flex items-end pb-1.5 gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isEditor}
                    checked={manualChime}
                    onChange={(e) => setManualChime(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600"
                  />
                  차임벨 포함
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    void executeBroadcastSequence({
                      label: '수동 방송 사무실 미리듣기',
                      source: '사무실 PC 미리듣기',
                      text: manualText,
                      voiceName: manualVoice,
                      voiceStyle: '차분하고 또렷한 공공 체육센터 아나운서 목소리',
                      chimeEnabled: manualChime,
                      stopMode: 'count',
                      repeatCount: 1,
                      maxDurationSec: 45,
                      intervalSec: 2,
                      logType: 'local',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <Play className="w-3.5 h-3.5 text-blue-700" />
                  사무실에서 미리듣기
                </button>

                {isEditor && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSendRemoteCommand('stop_now')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-50"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      태블릿 방송 즉시 중단
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSendRemoteCommand('play_manual')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      태블릿으로 즉시 방송 전송
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 테니스장 회차별 운영 종료 시간표 */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  테니스장 회차별 자동 방송 시간표
                </h3>
                <p className="text-xs text-slate-500">
                  각 회차 종료 시각을 입력하면 10분 전 방송 시각과 정시 방송 시각이 자동으로 계산됩니다.
                </p>
              </div>

              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 self-start">
                <button
                  type="button"
                  onClick={() => setScheduleTab('weekday')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold ${
                    scheduleTab === 'weekday'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  평일 ({draft.weekdaySlots.length}회차)
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleTab('weekend')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold ${
                    scheduleTab === 'weekend'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  주말·공휴일 ({draft.weekendSlots.length}회차)
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-bold">사용</th>
                    <th className="py-2.5 px-4 font-bold">회차명</th>
                    <th className="py-2.5 px-4 font-bold">시작 시각</th>
                    <th className="py-2.5 px-4 font-bold">종료 시각</th>
                    <th className="py-2.5 px-4 font-bold">10분 전 방송</th>
                    <th className="py-2.5 px-4 font-bold">정시 방송</th>
                    {isEditor && <th className="py-2.5 px-4 font-bold text-right">관리</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {currentEditSlots.map((slot) => {
                    const endMins = parseTimeToMinutes(slot.endTime);
                    const preText =
                      endMins !== null && endMins >= 10
                        ? formatMinutesToHhmm(endMins - 10)
                        : '-';
                    return (
                      <tr key={slot.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4">
                          <input
                            type="checkbox"
                            disabled={!isEditor}
                            checked={slot.enabled}
                            onChange={(e) =>
                              handleUpdateSlot(slot.id, { enabled: e.target.checked })
                            }
                            className="w-4 h-4 rounded border-slate-300 text-blue-600"
                          />
                        </td>
                        <td className="py-2.5 px-4">
                          <input
                            type="text"
                            disabled={!isEditor}
                            value={slot.label}
                            onChange={(e) =>
                              handleUpdateSlot(slot.id, { label: e.target.value })
                            }
                            className="px-2 py-1 border border-slate-200 rounded-md w-28 font-semibold text-slate-800 disabled:bg-transparent disabled:border-transparent"
                          />
                        </td>
                        <td className="py-2.5 px-4">
                          <input
                            type="time"
                            disabled={!isEditor}
                            value={slot.startTime}
                            onChange={(e) =>
                              handleUpdateSlot(slot.id, { startTime: e.target.value })
                            }
                            className="px-2 py-1 border border-slate-200 rounded-md font-mono tabular-nums disabled:bg-transparent disabled:border-transparent"
                          />
                        </td>
                        <td className="py-2.5 px-4">
                          <input
                            type="time"
                            disabled={!isEditor}
                            value={slot.endTime}
                            onChange={(e) =>
                              handleUpdateSlot(slot.id, { endTime: e.target.value })
                            }
                            className="px-2 py-1 border border-slate-200 rounded-md font-mono tabular-nums font-bold text-slate-900 disabled:bg-transparent disabled:border-transparent"
                          />
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums font-bold text-amber-700">
                          {preText}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums font-bold text-blue-700">
                          {slot.endTime}
                        </td>
                        {isEditor && (
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteSlot(slot.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md"
                              aria-label="회차 삭제"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {isEditor && (
              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      새 회차명
                    </label>
                    <input
                      type="text"
                      value={newSlotLabel}
                      onChange={(e) => setNewSlotLabel(e.target.value)}
                      placeholder="예: 야간 추가 회차"
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white w-32"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      시작
                    </label>
                    <input
                      type="time"
                      value={newSlotStart}
                      onChange={(e) => setNewSlotStart(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      종료
                    </label>
                    <input
                      type="time"
                      value={newSlotEnd}
                      onChange={(e) => setNewSlotEnd(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddSlot}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    회차 추가
                  </button>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveSettings()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? '저장 중...' : '시간표 · 설정 저장'}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
