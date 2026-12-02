import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AlarmChannelKey,
  AlarmSettingsPayload,
  BuiltinAlarmSoundId,
  PortalAlarmSoundRecord,
  PortalSection,
} from '../types/portal';
import { ALLOWED_AUDIO_MIME_TYPES, BUILTIN_ALARM_SOUNDS } from '../utils/alarmSoundEngine';

const VALID_BUILTIN_IDS = new Set<string>(
  BUILTIN_ALARM_SOUNDS.map((s) => s.id)
);

const VALID_MIME_SET = new Set<string>(ALLOWED_AUDIO_MIME_TYPES);

// Tracks document IDs submitted by THIS browser tab so the submitting device doesn't ring itself,
// while the same user's other device (e.g., PC -> Mobile test) still receives the real-time alarm.
const locallyCreatedAlertIds = new Map<string, number>();

export function markLocallyCreatedAlertId(id: string): void {
  const clean = id.trim();
  if (!clean) return;
  const now = Date.now();
  locallyCreatedAlertIds.set(clean, now);
  if (locallyCreatedAlertIds.size > 60) {
    for (const [key, ts] of locallyCreatedAlertIds.entries()) {
      if (now - ts > 60_000) {
        locallyCreatedAlertIds.delete(key);
      }
    }
  }
}

export function wasLocallyCreatedAlertId(id: string): boolean {
  const ts = locallyCreatedAlertIds.get(id.trim());
  if (!ts) return false;
  if (Date.now() - ts > 60_000) {
    locallyCreatedAlertIds.delete(id.trim());
    return false;
  }
  return true;
}

export interface AlarmChannelMeta {
  key: AlarmChannelKey;
  label: string;
  shortLabel: string;
  description: string;
  targetTab: PortalSection;
}

export const ALARM_CHANNEL_META: readonly AlarmChannelMeta[] = [
  {
    key: 'staff_community',
    label: '직원 커뮤니티',
    shortLabel: '커뮤니티',
    description: '새 공지·인수인계·시설 제보·건의 글 등록 시 알림',
    targetTab: 'staff_community',
  },
  {
    key: 'lost_found',
    label: '분실물 관리',
    shortLabel: '분실물',
    description: '새 습득물·분실물 등록 시 알림',
    targetTab: 'lost_found',
  },
  {
    key: 'complaints',
    label: '민원접수처리부',
    shortLabel: '민원',
    description: '새 민원 접수 건 등록 시 알림',
    targetTab: 'complaints',
  },
  {
    key: 'facility_events',
    label: '시설 행사 · 휴관 일정',
    shortLabel: '행사·공지',
    description: '새 행사·휴관 일정 또는 상단 긴급 공지 등록 시 알림',
    targetTab: 'facility_events',
  },
  {
    key: 'pilot_feedback',
    label: '의견 · 오류 제보',
    shortLabel: '의견·제보',
    description: '시범운영 의견 또는 오류 제보 등록 시 알림 (관리자 확인용)',
    targetTab: 'admin_roles',
  },
] as const;

export const DEFAULT_ALARM_SETTINGS: AlarmSettingsPayload = {
  enabled: true,
  soundEnabled: true,
  mobileSoundEnabled: true,
  pcSoundEnabled: false,
  pcPopupEnabled: true,
  mobileBannerEnabled: true,
  vibrateEnabled: true,
  volume: 0.85,
  selectedSoundType: 'builtin',
  builtinSoundId: 'chime_soft',
  customSoundId: '',
  channels: {
    staff_community: true,
    lost_found: true,
    complaints: true,
    facility_events: true,
    pilot_feedback: true,
  },
  communityUrgentOnly: false,
};

export function normalizeAlarmSettings(
  raw?: Partial<AlarmSettingsPayload> | null
): AlarmSettingsPayload {
  const rawChannels = raw?.channels ?? ({} as Partial<Record<AlarmChannelKey, boolean>>);
  const builtinSoundId: BuiltinAlarmSoundId =
    typeof raw?.builtinSoundId === 'string' && VALID_BUILTIN_IDS.has(raw.builtinSoundId)
      ? (raw.builtinSoundId as BuiltinAlarmSoundId)
      : DEFAULT_ALARM_SETTINGS.builtinSoundId;

  const customSoundId =
    typeof raw?.customSoundId === 'string' &&
    /^sound_[a-zA-Z0-9_-]{6,48}$/.test(raw.customSoundId.trim())
      ? raw.customSoundId.trim()
      : '';

  const selectedSoundType: 'builtin' | 'custom' =
    raw?.selectedSoundType === 'custom' && customSoundId ? 'custom' : 'builtin';

  const rawVol = typeof raw?.volume === 'number' ? raw.volume : DEFAULT_ALARM_SETTINGS.volume;
  const volume = Math.min(1, Math.max(0.1, Number.isFinite(rawVol) ? rawVol : 0.85));

  return {
    enabled:
      typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_ALARM_SETTINGS.enabled,
    soundEnabled:
      typeof raw?.soundEnabled === 'boolean'
        ? raw.soundEnabled
        : DEFAULT_ALARM_SETTINGS.soundEnabled,
    mobileSoundEnabled:
      typeof raw?.mobileSoundEnabled === 'boolean'
        ? raw.mobileSoundEnabled
        : DEFAULT_ALARM_SETTINGS.mobileSoundEnabled,
    pcSoundEnabled:
      typeof raw?.pcSoundEnabled === 'boolean'
        ? raw.pcSoundEnabled
        : DEFAULT_ALARM_SETTINGS.pcSoundEnabled,
    pcPopupEnabled:
      typeof raw?.pcPopupEnabled === 'boolean'
        ? raw.pcPopupEnabled
        : DEFAULT_ALARM_SETTINGS.pcPopupEnabled,
    mobileBannerEnabled:
      typeof raw?.mobileBannerEnabled === 'boolean'
        ? raw.mobileBannerEnabled
        : DEFAULT_ALARM_SETTINGS.mobileBannerEnabled,
    vibrateEnabled:
      typeof raw?.vibrateEnabled === 'boolean'
        ? raw.vibrateEnabled
        : DEFAULT_ALARM_SETTINGS.vibrateEnabled,
    volume,
    selectedSoundType,
    builtinSoundId,
    customSoundId,
    channels: {
      staff_community:
        typeof rawChannels.staff_community === 'boolean'
          ? rawChannels.staff_community
          : DEFAULT_ALARM_SETTINGS.channels.staff_community,
      lost_found:
        typeof rawChannels.lost_found === 'boolean'
          ? rawChannels.lost_found
          : DEFAULT_ALARM_SETTINGS.channels.lost_found,
      complaints:
        typeof rawChannels.complaints === 'boolean'
          ? rawChannels.complaints
          : DEFAULT_ALARM_SETTINGS.channels.complaints,
      facility_events:
        typeof rawChannels.facility_events === 'boolean'
          ? rawChannels.facility_events
          : DEFAULT_ALARM_SETTINGS.channels.facility_events,
      pilot_feedback:
        typeof rawChannels.pilot_feedback === 'boolean'
          ? rawChannels.pilot_feedback
          : DEFAULT_ALARM_SETTINGS.channels.pilot_feedback,
    },
    communityUrgentOnly:
      typeof raw?.communityUrgentOnly === 'boolean'
        ? raw.communityUrgentOnly
        : DEFAULT_ALARM_SETTINGS.communityUrgentOnly,
  };
}

function formatTs(ts: unknown): string | undefined {
  if (
    ts &&
    typeof ts === 'object' &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    const d = (ts as { toDate: () => Date }).toDate();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes()
    ).padStart(2, '0')}`;
  }
  return undefined;
}

export function subscribePortalAlarmSounds(
  onData: (sounds: PortalAlarmSoundRecord[]) => void
): Unsubscribe {
  const colRef = collection(db, 'portal_alarm_sounds');
  const q = query(colRef, where('uploadedDate', '>=', '2020-01-01'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PortalAlarmSoundRecord[] = [];
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const soundId = String(data.soundId ?? d.id).trim();
        const audioDataUrl = String(data.audioDataUrl ?? '');
        if (!soundId || !audioDataUrl) return;
        list.push({
          soundId,
          name: String(data.name ?? '사용자 알람음').slice(0, 60),
          mimeType: String(data.mimeType ?? 'audio/mpeg'),
          audioDataUrl,
          fileSizeBytes: Number(data.fileSizeBytes ?? 0),
          uploadedDate: String(data.uploadedDate ?? ''),
          uploadedByName: String(data.uploadedByName ?? '관리자'),
          createdAtText: formatTs(data.createdAt),
        });
      });
      list.sort((a, b) =>
        (b.createdAtText ?? b.uploadedDate).localeCompare(
          a.createdAtText ?? a.uploadedDate
        )
      );
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'portal_alarm_sounds');
    }
  );
}

export async function uploadPortalAlarmSound(params: {
  name: string;
  mimeType: string;
  audioDataUrl: string;
  fileSizeBytes: number;
  uploadedDate: string;
  uploadedByName: string;
}): Promise<string> {
  const rand = Math.random().toString(36).slice(2, 8);
  const soundId = `sound_${Date.now().toString(36)}_${rand}`;
  const cleanName = params.name.trim().slice(0, 60) || '사용자 알람음';
  const cleanMime = VALID_MIME_SET.has(params.mimeType)
    ? params.mimeType
    : 'audio/mpeg';
  const cleanAudio = params.audioDataUrl.trim();
  const cleanBytes = Math.max(1, Math.min(480_000, Math.round(params.fileSizeBytes)));
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(params.uploadedDate)
    ? params.uploadedDate
    : new Date().toISOString().slice(0, 10);
  const cleanUploader = params.uploadedByName.trim().slice(0, 40) || '관리자';

  if (cleanAudio.length < 20 || cleanAudio.length > 650_000) {
    throw new Error('알람 소리 파일 용량이 허용 한도를 초과했습니다.');
  }

  const path = `portal_alarm_sounds/${soundId}`;
  try {
    await setDoc(doc(db, 'portal_alarm_sounds', soundId), {
      soundId,
      name: cleanName,
      mimeType: cleanMime,
      audioDataUrl: cleanAudio,
      fileSizeBytes: cleanBytes,
      uploadedDate: cleanDate,
      uploadedByName: cleanUploader,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return soundId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deletePortalAlarmSound(soundId: string): Promise<void> {
  const cleanId = soundId.trim();
  if (!/^sound_[a-zA-Z0-9_-]{6,48}$/.test(cleanId)) return;
  const path = `portal_alarm_sounds/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'portal_alarm_sounds', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
