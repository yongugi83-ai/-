import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  ChevronRight,
  Settings,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AlarmSettingsPayload,
  PortalAlarmSoundRecord,
  PortalAlertItem,
  PortalSection,
} from '../types/portal';
import {
  getBrowserNotificationPermission,
  isEmbeddedPreviewFrame,
  playConfiguredAlarmSound,
  requestBrowserNotificationPermission,
  unlockAlarmAudio,
} from '../utils/alarmSoundEngine';
import { AdminAlarmSettingsPanel } from './AdminAlarmSettingsPanel';

interface NotificationBellButtonProps {
  unreadCount: number;
  globallyEnabled: boolean;
  localMuted: boolean;
  onClick: () => void;
}

export const NotificationBellButton: React.FC<NotificationBellButtonProps> = ({
  unreadCount,
  globallyEnabled,
  localMuted,
  onClick,
}) => {
  const isMutedState = !globallyEnabled || localMuted;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`통합 알림 센터 열기${unreadCount > 0 ? ` (미확인 ${unreadCount}건)` : ''}`}
      title={
        !globallyEnabled
          ? '통합 알림 센터 (관리자 설정: 꺼짐)'
          : localMuted
          ? '통합 알림 센터 (내 기기 소리 끔)'
          : '통합 알림 센터'
      }
      className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors shrink-0 cursor-pointer"
    >
      {isMutedState ? (
        <BellOff className="w-4 h-4 text-slate-400" />
      ) : unreadCount > 0 ? (
        <BellRing className="w-4 h-4 text-blue-700" />
      ) : (
        <Bell className="w-4 h-4 text-slate-600" />
      )}
      {unreadCount > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
};

interface NotificationToastStackProps {
  toasts: PortalAlertItem[];
  onDismiss: (id: string) => void;
  onOpenAlert: (alert: PortalAlertItem) => void;
}

export const NotificationToastStack: React.FC<NotificationToastStackProps> = ({
  toasts,
  onDismiss,
  onOpenAlert,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="print:hidden fixed top-16 right-3 left-3 sm:left-auto sm:right-5 z-[60] sm:w-[370px] space-y-2 pointer-events-none"
      aria-live="polite"
    >
      {toasts.slice(0, 3).map((alert) => (
        <div
          key={alert.id}
          className={`pointer-events-auto rounded-xl border bg-white shadow-xl p-3.5 transition-all ${
            alert.urgent
              ? 'border-rose-300 ring-2 ring-rose-100'
              : 'border-blue-200 ring-2 ring-blue-50'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                alert.urgent
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-blue-100 text-blue-700'
              }`}
            >
              <BellRing className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-bold rounded shrink-0 ${
                      alert.urgent
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-900 text-white'
                    }`}
                  >
                    {alert.badge}
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono shrink-0">
                    {alert.timeText}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onDismiss(alert.id)}
                  className="p-0.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                  aria-label="알림 닫기"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-xs font-bold text-slate-900 mt-1 line-clamp-1">
                {alert.title}
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2 leading-snug">
                {alert.body}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-400 truncate">
                  {alert.authorName ? `작성: ${alert.authorName}` : '실시간 알림'}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenAlert(alert)}
                  className="inline-flex items-center gap-0.5 text-[11px] font-bold text-blue-700 hover:text-blue-800 cursor-pointer shrink-0"
                >
                  바로 확인
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

interface NotificationCenterDrawerProps {
  open: boolean;
  onClose: () => void;
  alerts: PortalAlertItem[];
  settings: AlarmSettingsPayload;
  customSounds: PortalAlarmSoundRecord[];
  localMuted: boolean;
  onToggleLocalMute: () => void;
  onOpenAlert: (alert: PortalAlertItem) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  isMainAdmin: boolean;
  todayIso: string;
  adminDisplayName: string;
  onSaveSettings: (next: AlarmSettingsPayload) => Promise<void>;
  onNavigateTab: (tab: PortalSection) => void;
  onTestFullAlert?: () => void;
}

export const NotificationCenterDrawer: React.FC<
  NotificationCenterDrawerProps
> = ({
  open,
  onClose,
  alerts,
  settings,
  customSounds,
  localMuted,
  onToggleLocalMute,
  onOpenAlert,
  onMarkAllRead,
  onClearAll,
  isMainAdmin,
  todayIso,
  adminDisplayName,
  onSaveSettings,
  onTestFullAlert,
}) => {
  const [activeView, setActiveView] = useState<'feed' | 'admin'>('feed');
  const [browserPerm, setBrowserPerm] = useState<
    NotificationPermission | 'unsupported'
  >(() => getBrowserNotificationPermission());
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const inEmbeddedFrame = isEmbeddedPreviewFrame();

  useEffect(() => {
    if (!open) return;
    setBrowserPerm(getBrowserNotificationPermission());
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!isMainAdmin && activeView === 'admin') {
      setActiveView('feed');
    }
  }, [isMainAdmin, activeView]);

  if (!open) return null;

  const unreadCount = alerts.filter((a) => !a.read).length;

  const handleRequestBrowserPermission = async () => {
    await unlockAlarmAudio();
    if (inEmbeddedFrame && getBrowserNotificationPermission() === 'denied') {
      setTestNotice(
        '현재 미리보기 창 안에서는 OS 바탕화면 팝업 권한만 브라우저가 제한합니다. 화면 내 알림 배너·알람 소리는 정상 작동하며, 바탕화면 팝업까지 쓰려면 공유 주소(새 창)나 설치 앱에서 허용해 주세요.'
      );
      return;
    }
    const result = await requestBrowserNotificationPermission();
    setBrowserPerm(result);
    if (result === 'granted') {
      setTestNotice('브라우저 바탕화면·기기 알림이 허용되었습니다.');
      window.setTimeout(() => setTestNotice(null), 3000);
    } else if (result === 'denied') {
      setTestNotice(
        inEmbeddedFrame
          ? '미리보기 창 안에서는 OS 바탕화면 팝업 권한이 제한됩니다. 공유 주소(새 창) 또는 모바일 설치 앱에서 허용해 주세요. (화면 내 알림 배너와 소리는 그대로 작동합니다.)'
          : '브라우저 설정에서 알림이 차단되어 있습니다. 주소창 왼쪽 자물쇠/설정 아이콘에서 알림을 허용해 주세요.'
      );
    }
  };

  const handleTestSoundLocal = async () => {
    await unlockAlarmAudio();
    const activeCustom =
      settings.selectedSoundType === 'custom'
        ? customSounds.find((s) => s.soundId === settings.customSoundId)
        : undefined;
    const ok = await playConfiguredAlarmSound({
      soundType: activeCustom ? 'custom' : 'builtin',
      builtinSoundId: settings.builtinSoundId,
      customAudioDataUrl: activeCustom?.audioDataUrl,
      volume: settings.volume,
    });
    setTestNotice(
      ok
        ? '알람 소리가 정상적으로 재생되었습니다. (오디오 잠금 해제 완료)'
        : '브라우저 오디오 재생이 차단되었습니다. 기기 음량을 확인해 주세요.'
    );
    window.setTimeout(() => setTestNotice(null), 3200);
  };

  const handleTriggerFullTest = async () => {
    await unlockAlarmAudio();
    onTestFullAlert?.();
    setTestNotice(
      '테스트 알림을 발송했습니다. 화면 상단 알림 배너와 소리·진동 동작을 확인해 보세요.'
    );
    window.setTimeout(() => setTestNotice(null), 3500);
  };

  return (
    <div className="print:hidden fixed inset-0 z-50 flex justify-end pointer-events-none">
      <div
        className="fixed inset-0 bg-slate-900/15 sm:bg-transparent pointer-events-auto"
        onClick={onClose}
      />

      <div
        className={`relative z-10 pointer-events-auto w-full ${
          activeView === 'admin' ? 'max-w-2xl' : 'max-w-md'
        } bg-white h-full shadow-[0_0_32px_rgba(15,23,42,0.14)] flex flex-col border-l border-slate-200 transition-all`}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BellRing className="w-4 h-4 text-blue-700 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 truncate">
              통합 실시간 알림 센터
            </h2>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded-full tabular-nums">
                {unreadCount}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
            aria-label="알림 센터 닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar for Main Admin */}
        {isMainAdmin && (
          <div className="px-4 sm:px-5 pt-2.5 pb-2 border-b border-slate-200 bg-slate-50 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('feed')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                activeView === 'feed'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              수신 알림 ({alerts.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveView('admin')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                activeView === 'admin'
                  ? 'bg-blue-700 text-white'
                  : 'bg-white text-blue-700 border border-blue-200 hover:bg-blue-50'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              알림 · 알람소리 관리자 설정
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeView === 'admin' && isMainAdmin ? (
            <AdminAlarmSettingsPanel
              settings={settings}
              customSounds={customSounds}
              todayIso={todayIso}
              adminDisplayName={adminDisplayName}
              onSaveSettings={onSaveSettings}
              compact
            />
          ) : (
            <>
              {/* Quick Controls for Staff & Admin */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-800">
                    현재 포털 알림 상태:{' '}
                    <span
                      className={
                        settings.enabled
                          ? 'text-emerald-700 font-bold'
                          : 'text-slate-500 font-bold'
                      }
                    >
                      {settings.enabled
                        ? settings.soundEnabled
                          ? '켜짐 (알람소리 ON)'
                          : '켜짐 (관리자 무음 설정)'
                        : '관리자가 일시 중지함'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleLocalMute}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      localMuted
                        ? 'bg-slate-200 border-slate-300 text-slate-700'
                        : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    {localMuted ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                        내 기기 무음 중 (켜기)
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-blue-700" />
                        내 기기 소리 켜짐
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleTestSoundLocal()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <BellRing className="w-3.5 h-3.5 text-emerald-700" />
                    알람음 테스트
                  </button>

                  {onTestFullAlert && (
                    <button
                      type="button"
                      onClick={() => void handleTriggerFullTest()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      알림 배너 테스트
                    </button>
                  )}

                  {!inEmbeddedFrame &&
                    browserPerm !== 'unsupported' &&
                    browserPerm !== 'granted' && (
                      <button
                        type="button"
                        onClick={() => void handleRequestBrowserPermission()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-blue-700 text-white hover:bg-blue-800 cursor-pointer"
                      >
                        <Bell className="w-3.5 h-3.5" />
                        PC·기기 알림 팝업 허용
                      </button>
                    )}

                  {inEmbeddedFrame && browserPerm !== 'granted' && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium border border-slate-200">
                      화면 내 배너·소리 작동 (OS 팝업은 공유 주소에서 허용)
                    </span>
                  )}

                  {browserPerm === 'granted' && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-800 text-[11px] font-semibold border border-emerald-200">
                      기기 팝업 허용됨
                    </span>
                  )}
                </div>

                {testNotice && (
                  <div className="text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5">
                    {testNotice}
                  </div>
                )}

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  직원 커뮤니티 · 분실물 · 민원 · 행사·공지 · 의견 제보에 새 항목이 등록되면 이 화면과 상단 배너로 실시간 안내됩니다.
                </p>
              </div>

              {/* Feed Actions */}
              {alerts.length > 0 && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-600">
                    최근 수신 알림 {alerts.length}건
                  </span>
                  <div className="flex items-center gap-2">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllRead}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        모두 읽음
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onClearAll}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      비우기
                    </button>
                  </div>
                </div>
              )}

              {/* Alert List */}
              {alerts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-12 px-4 text-center space-y-2">
                  <Bell className="w-7 h-7 text-slate-300 mx-auto" />
                  <div className="text-xs font-semibold text-slate-600">
                    아직 수신된 새 알림이 없습니다
                  </div>
                  <p className="text-[11px] text-slate-400">
                    포털에 접속해 있는 동안 새 공지·커뮤니티 글·분실물·민원이 등록되면 여기에 자동으로 쌓입니다.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {alerts.map((alert) => (
                    <button
                      key={alert.id}
                      type="button"
                      onClick={() => onOpenAlert(alert)}
                      className={`w-full text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                        alert.read
                          ? 'border-slate-200 bg-white hover:bg-slate-50'
                          : alert.urgent
                          ? 'border-rose-300 bg-rose-50/40 hover:bg-rose-50/70'
                          : 'border-blue-200 bg-blue-50/40 hover:bg-blue-50/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {!alert.read && (
                            <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                          )}
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded shrink-0 ${
                              alert.urgent
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-800 text-white'
                            }`}
                          >
                            {alert.badge}
                          </span>
                          {alert.authorName && (
                            <span className="text-[11px] text-slate-500 truncate">
                              {alert.authorName}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {alert.timeText}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 mt-1.5 line-clamp-1">
                        {alert.title}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2 leading-snug">
                        {alert.body}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
