import React, { useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Music,
  Play,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AlarmChannelKey,
  AlarmSettingsPayload,
  BuiltinAlarmSoundId,
  PortalAlarmSoundRecord,
} from '../types/portal';
import {
  ALARM_CHANNEL_META,
  deletePortalAlarmSound,
  uploadPortalAlarmSound,
} from '../services/alarmSync';
import {
  BUILTIN_ALARM_SOUNDS,
  playBuiltinAlarmSound,
  playConfiguredAlarmSound,
  playCustomAlarmAudioUrl,
  prepareUploadedAlarmAudioFile,
  stopAlarmAudio,
  unlockAlarmAudio,
} from '../utils/alarmSoundEngine';

interface AdminAlarmSettingsPanelProps {
  settings: AlarmSettingsPayload;
  customSounds: PortalAlarmSoundRecord[];
  todayIso: string;
  adminDisplayName: string;
  onSaveSettings: (next: AlarmSettingsPayload) => Promise<void>;
  compact?: boolean;
}

function formatFileSizeKb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}

export const AdminAlarmSettingsPanel: React.FC<AdminAlarmSettingsPanelProps> = ({
  settings,
  customSounds,
  todayIso,
  adminDisplayName,
  onSaveSettings,
  compact = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [customTitleInput, setCustomTitleInput] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const showFeedback = (msg: string) => {
    setFeedback(msg);
    setErrorMsg(null);
    window.setTimeout(() => {
      setFeedback((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  const commitSettings = async (
    next: AlarmSettingsPayload,
    successText?: string
  ) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSaveSettings(next);
      if (successText) showFeedback(successText);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : '알림 설정을 저장하는 중 오류가 발생했습니다.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = (
    key:
      | 'enabled'
      | 'soundEnabled'
      | 'mobileSoundEnabled'
      | 'pcSoundEnabled'
      | 'pcPopupEnabled'
      | 'mobileBannerEnabled'
      | 'vibrateEnabled'
      | 'communityUrgentOnly',
    label: string
  ) => {
    const nextVal = !settings[key];
    void commitSettings(
      { ...settings, [key]: nextVal },
      `${label}: ${nextVal ? '켜짐' : '꺼짐'}으로 저장되었습니다.`
    );
  };

  const handleToggleChannel = (channelKey: AlarmChannelKey, label: string) => {
    const nextVal = !settings.channels[channelKey];
    void commitSettings(
      {
        ...settings,
        channels: {
          ...settings.channels,
          [channelKey]: nextVal,
        },
      },
      `${label} 알림이 ${nextVal ? '켜졌습니다.' : '꺼졌습니다.'}`
    );
  };

  const handleSelectBuiltin = (soundId: BuiltinAlarmSoundId) => {
    void commitSettings(
      {
        ...settings,
        selectedSoundType: 'builtin',
        builtinSoundId: soundId,
      },
      '기본 알람 소리가 적용되었습니다.'
    );
  };

  const handleSelectCustom = (soundId: string) => {
    void commitSettings(
      {
        ...settings,
        selectedSoundType: 'custom',
        customSoundId: soundId,
      },
      '업로드한 알람 소리가 적용되었습니다.'
    );
  };

  const handlePreviewBuiltin = async (soundId: BuiltinAlarmSoundId) => {
    stopAlarmAudio();
    await unlockAlarmAudio();
    setPlayingId(soundId);
    await playBuiltinAlarmSound(soundId, settings.volume);
    window.setTimeout(() => {
      setPlayingId((cur) => (cur === soundId ? null : cur));
    }, 1100);
  };

  const handlePreviewCustom = async (sound: PortalAlarmSoundRecord) => {
    if (playingId === sound.soundId) {
      stopAlarmAudio();
      setPlayingId(null);
      return;
    }
    await unlockAlarmAudio();
    setPlayingId(sound.soundId);
    const ok = await playCustomAlarmAudioUrl(sound.audioDataUrl, settings.volume);
    if (!ok) {
      setPlayingId(null);
      setErrorMsg('이 브라우저에서 해당 오디오 파일을 재생하지 못했습니다.');
      return;
    }
    window.setTimeout(() => {
      setPlayingId((cur) => (cur === sound.soundId ? null : cur));
    }, 5500);
  };

  const handleTestCurrentSound = async () => {
    await unlockAlarmAudio();
    const activeCustom =
      settings.selectedSoundType === 'custom'
        ? customSounds.find((s) => s.soundId === settings.customSoundId)
        : undefined;
    setPlayingId('__current__');
    await playConfiguredAlarmSound({
      soundType: activeCustom ? 'custom' : 'builtin',
      builtinSoundId: settings.builtinSoundId,
      customAudioDataUrl: activeCustom?.audioDataUrl,
      volume: settings.volume,
    });
    window.setTimeout(() => {
      setPlayingId((cur) => (cur === '__current__' ? null : cur));
    }, 1500);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const prepared = await prepareUploadedAlarmAudioFile(file);
      const displayName =
        customTitleInput.trim().slice(0, 60) || prepared.name;
      const newSoundId = await uploadPortalAlarmSound({
        name: displayName,
        mimeType: prepared.mimeType,
        audioDataUrl: prepared.audioDataUrl,
        fileSizeBytes: prepared.fileSizeBytes,
        uploadedDate: todayIso,
        uploadedByName: adminDisplayName || '관리자',
      });
      await onSaveSettings({
        ...settings,
        selectedSoundType: 'custom',
        customSoundId: newSoundId,
      });
      setCustomTitleInput('');
      showFeedback(
        prepared.wasCompressed
          ? `"${displayName}" 파일(앞부분 5초 자동 최적화)을 등록하고 현재 알람 소리로 적용했습니다.`
          : `"${displayName}" 알람 소리 파일을 등록하고 현재 알람 소리로 적용했습니다.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : '알람 소리 파일 업로드에 실패했습니다.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteCustom = async (sound: PortalAlarmSoundRecord) => {
    setDeletingId(sound.soundId);
    setErrorMsg(null);
    try {
      await deletePortalAlarmSound(sound.soundId);
      if (
        settings.selectedSoundType === 'custom' &&
        settings.customSoundId === sound.soundId
      ) {
        await onSaveSettings({
          ...settings,
          selectedSoundType: 'builtin',
          customSoundId: '',
        });
      }
      setConfirmDeleteId(null);
      showFeedback(`"${sound.name}" 알람 소리를 삭제했습니다.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '알람 소리 삭제 중 오류가 발생했습니다.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const activeCustomSound =
    settings.selectedSoundType === 'custom'
      ? customSounds.find((s) => s.soundId === settings.customSoundId)
      : undefined;

  const activeSoundLabel = activeCustomSound
    ? `업로드 소리 · ${activeCustomSound.name}`
    : BUILTIN_ALARM_SOUNDS.find((s) => s.id === settings.builtinSoundId)?.name ??
      '부드러운 3화음 차임';

  return (
    <section
      className={
        compact
          ? 'space-y-4'
          : 'bg-white border border-slate-200 rounded-xl overflow-hidden'
      }
    >
      {!compact && (
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-blue-700 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900">
              포털 통합 실시간 알림 · 알람 소리 관리 (전 메뉴 통합)
            </h3>
          </div>
          <span className="text-xs text-slate-500">
            설정을 저장하면 모든 직원(모바일·PC)에 실시간 적용됩니다.
          </span>
        </div>
      )}

      <div className={compact ? 'space-y-4' : 'p-5 space-y-5'}>
        {feedback && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}
        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            {errorMsg}
          </div>
        )}

        {/* Master Switches */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-blue-700" />
                실시간 알림 전체 사용
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                끄면 모든 메뉴의 실시간 팝업과 알림음이 일시 중지됩니다.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleToggle('enabled', '실시간 알림 전체')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors shrink-0 cursor-pointer disabled:opacity-60 ${
                settings.enabled
                  ? 'bg-blue-700 text-white hover:bg-blue-800'
                  : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
              }`}
            >
              {settings.enabled ? '켜짐 ON' : '꺼짐 OFF'}
            </button>
          </div>

          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                {settings.soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                )}
                알람 소리 전체 켜기 · 끄기
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                현재 적용 소리: <strong className="text-slate-700">{activeSoundLabel}</strong>
              </p>
            </div>
            <button
              type="button"
              disabled={saving || !settings.enabled}
              onClick={() => handleToggle('soundEnabled', '알람 소리 전체')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
                settings.soundEnabled
                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                  : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
              }`}
            >
              {settings.soundEnabled ? '소리 ON' : '무음 OFF'}
            </button>
          </div>
        </div>

        {/* Device Behavior Controls */}
        <div className="border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="text-xs font-bold text-slate-900">
            기기별 알림 방식 설정 (모바일 · PC)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {[
              {
                key: 'mobileSoundEnabled' as const,
                title: '모바일 알람 소리',
                desc: '휴대폰 접속 시 알람음 재생',
                disabled: !settings.enabled || !settings.soundEnabled,
              },
              {
                key: 'mobileBannerEnabled' as const,
                title: '모바일 상단 배너',
                desc: '화면 상단에 새 소식 카드 표시',
                disabled: !settings.enabled,
              },
              {
                key: 'vibrateEnabled' as const,
                title: '모바일 진동',
                desc: '지원 기기에서 짧은 진동 함께 울림',
                disabled: !settings.enabled,
              },
              {
                key: 'pcPopupEnabled' as const,
                title: 'PC 알림 메시지 · 팝업',
                desc: '우측 상단 배너 + 바탕화면 알림',
                disabled: !settings.enabled,
              },
              {
                key: 'pcSoundEnabled' as const,
                title: 'PC 알람 소리',
                desc: 'PC에서도 알람 소리 함께 재생',
                disabled: !settings.enabled || !settings.soundEnabled,
              },
            ].map((item) => {
              const checked = settings[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={saving || item.disabled}
                  onClick={() => handleToggle(item.key, item.title)}
                  className={`text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                    checked
                      ? 'border-blue-300 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{item.title}</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        checked
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {checked ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {item.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Unified Multi-Menu Channels */}
        <div className="border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-slate-900">
                알림 연동 메뉴 선택 (한곳에서 통합 관리)
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                체크된 메뉴에 새 글·등록 건이 올라오면 실시간 알림을 보냅니다.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {ALARM_CHANNEL_META.map((ch) => {
              const on = settings.channels[ch.key];
              return (
                <button
                  key={ch.key}
                  type="button"
                  disabled={saving || !settings.enabled}
                  onClick={() => handleToggleChannel(ch.key, ch.label)}
                  className={`text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                    on
                      ? 'border-emerald-300 bg-emerald-50/60'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{ch.label}</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        on
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {on ? '연동 중' : '끔'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    {ch.description}
                  </div>
                </button>
              );
            })}
          </div>

          {settings.channels.staff_community && (
            <label className="flex items-center gap-2 pt-1 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={settings.communityUrgentOnly}
                disabled={saving || !settings.enabled}
                onChange={() =>
                  handleToggle(
                    'communityUrgentOnly',
                    '직원 커뮤니티 공지·긴급 글만 알림'
                  )
                }
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>
                직원 커뮤니티는 <strong>공지사항 또는 긴급 표시 글</strong>만
                알림 울리기 (체크 해제 시 모든 새 글 알림)
              </span>
            </label>
          )}
        </div>

        {/* Sound Volume & Built-in Sounds */}
        <div className="border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5 text-blue-700" />
                알람 소리 종류 선택 (기본 제공 6종)
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                미리듣기로 소리를 확인한 뒤 원하는 알람 소리를 선택하세요.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                <Volume2 className="w-3.5 h-3.5 text-slate-500" />
                <span className="font-semibold whitespace-nowrap">
                  음량 {Math.round(settings.volume * 100)}%
                </span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={Math.round(settings.volume * 100)}
                  onChange={(e) => {
                    const nextVol = Number(e.target.value) / 100;
                    void commitSettings({ ...settings, volume: nextVol });
                  }}
                  className="w-20 accent-blue-700"
                />
              </label>

              <button
                type="button"
                onClick={() => void handleTestCurrentSound()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                현재 소리 테스트
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {BUILTIN_ALARM_SOUNDS.map((sound) => {
              const isSelected =
                settings.selectedSoundType === 'builtin' &&
                settings.builtinSoundId === sound.id;
              const isPlaying = playingId === sound.id;
              return (
                <div
                  key={sound.id}
                  className={`rounded-lg border p-3 flex flex-col justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {sound.name}
                      </span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                        {sound.tag}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                      {sound.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void handlePreviewBuiltin(sound.id)}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      {isPlaying ? '재생 중' : '미리듣기'}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSelectBuiltin(sound.id)}
                      className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-bold rounded-md transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                      {isSelected ? '적용 중' : '이 소리 선택'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Custom Admin Sound File Upload */}
        <div className="border border-slate-200 rounded-xl p-4 space-y-3.5 bg-slate-50/50">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-blue-700" />
                관리자 직접 알람 소리 파일 업로드 ({customSounds.length}개 등록됨)
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                MP3, WAV, M4A, OGG, AAC 파일을 직접 올려 전 직원 공통 알람 소리로 사용할 수 있습니다. (450KB 초과 파일은 앞부분 5초를 자동 최적화하여 저장)
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              maxLength={60}
              value={customTitleInput}
              onChange={(e) => setCustomTitleInput(e.target.value)}
              placeholder="소리 표시 이름 입력 (비워두면 파일명 사용)"
              className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.webm"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading || saving}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? '업로드 · 최적화 중...' : '알람 소리 파일 올리기'}
            </button>
          </div>

          {customSounds.length > 0 ? (
            <div className="space-y-2">
              {customSounds.map((sound) => {
                const isSelected =
                  settings.selectedSoundType === 'custom' &&
                  settings.customSoundId === sound.soundId;
                const isPlaying = playingId === sound.soundId;
                const isConfirming = confirmDeleteId === sound.soundId;
                const isDeleting = deletingId === sound.soundId;

                return (
                  <div
                    key={sound.soundId}
                    className={`rounded-lg border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/80'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {sound.name}
                        </span>
                        {isSelected && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-700 text-white rounded shrink-0">
                            현재 적용 중
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                        <span className="font-mono">
                          {formatFileSizeKb(sound.fileSizeBytes)}
                        </span>
                        <span>·</span>
                        <span>등록: {sound.uploadedByName}</span>
                        <span>·</span>
                        <span className="font-mono">{sound.uploadedDate}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handlePreviewCustom(sound)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                      >
                        {isPlaying ? (
                          <>
                            <Square className="w-3 h-3" />
                            정지
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" />
                            미리듣기
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={saving || isSelected}
                        onClick={() => handleSelectCustom(sound.soundId)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold rounded-md cursor-pointer disabled:cursor-default ${
                          isSelected
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                        {isSelected ? '적용됨' : '이 소리 사용'}
                      </button>

                      {isConfirming ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => void handleDeleteCustom(sound)}
                            className="px-2.5 py-1.5 text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-md disabled:opacity-50 cursor-pointer"
                          >
                            {isDeleting ? '삭제...' : '삭제 확인'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            취소
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(sound.soundId)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          aria-label={`${sound.name} 삭제`}
                          title="알람 소리 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-4 text-center text-xs text-slate-500">
              아직 직접 업로드한 알람 소리 파일이 없습니다. 위의{' '}
              <strong className="text-slate-700">[알람 소리 파일 올리기]</strong>{' '}
              버튼으로 원하는 알림음(MP3, WAV, M4A 등)을 추가해 보세요.
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
