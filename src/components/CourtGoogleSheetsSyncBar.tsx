import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Settings2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  buildActiveDayPushPatches,
  buildSpreadsheetUrl,
  DEFAULT_COURT_SHEET_CONFIG,
  executeCourtSheetWritePlan,
  extractSpreadsheetInfo,
  fetchCourtDailySheet,
  fetchSpreadsheetTabs,
  SheetsApiError,
  type FetchedCourtSheetResult,
  type SheetCellPatch,
  type SpreadsheetTabInfo,
} from '../services/googleSheetsCourtSync';
import type {
  CourtDailyPayload,
  CourtScheduleRow,
  CourtSheetSyncConfig,
  InstructorContact,
  MultipurposeGymSlot,
  TennisTimeBlock,
} from '../types/portal';

export interface PendingSheetWriteRequest {
  title: string;
  spreadsheetId: string;
  sheetName: string;
  patches: SheetCellPatch[];
}

interface CourtGoogleSheetsSyncBarProps {
  data: CourtDailyPayload;
  isEditor: boolean;
  editScope: 'daily' | 'master';
  selectedDate: string;
  selectedDayType: 'weekday' | 'weekend';
  activeTennisBlocks: TennisTimeBlock[];
  activeBadmintonRows: CourtScheduleRow[];
  activeTableTennisRows: CourtScheduleRow[];
  activeMultipurposeGym: MultipurposeGymSlot[];
  pendingWriteRequest: PendingSheetWriteRequest | null;
  onClearPendingWrite: () => void;
  onSavePayload: (next: CourtDailyPayload) => Promise<void>;
  onSaveContacts?: (next: InstructorContact[]) => Promise<void>;
}

function getKstTimestamp(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.month}/${map.day} ${map.hour}:${map.minute}:${map.second}`;
  } catch {
    return new Date().toISOString().slice(5, 19).replace('T', ' ');
  }
}

function computeCourtContentFingerprint(payload: CourtDailyPayload): string {
  return JSON.stringify({
    dateLabel: payload.dateLabel,
    tennisWeekday: payload.tennisWeekday,
    tennisWeekend: payload.tennisWeekend,
    badmintonRows: payload.badmintonRows,
    tableTennisRows: payload.tableTennisRows,
    multipurposeGym: payload.multipurposeGym,
    unpaidList: payload.unpaidList,
    facilityNotes: payload.facilityNotes,
  });
}

export const CourtGoogleSheetsSyncBar: React.FC<CourtGoogleSheetsSyncBarProps> = ({
  data,
  isEditor,
  editScope,
  selectedDate,
  selectedDayType,
  activeTennisBlocks,
  activeBadmintonRows,
  activeTableTennisRows,
  activeMultipurposeGym,
  pendingWriteRequest,
  onClearPendingWrite,
  onSavePayload,
  onSaveContacts,
}) => {
  const {
    adminDisplayName,
    hasSheetsAccess,
    getSheetsAccessToken,
    connectGoogleSheets,
    clearSheetsAccessToken,
  } = useAuth();

  const activeConfig: CourtSheetSyncConfig = {
    spreadsheetId:
      data.sheetSync?.spreadsheetId || DEFAULT_COURT_SHEET_CONFIG.spreadsheetId,
    sheetName:
      data.sheetSync?.sheetName || DEFAULT_COURT_SHEET_CONFIG.sheetName,
    gid: data.sheetSync?.gid ?? DEFAULT_COURT_SHEET_CONFIG.gid,
    lastSyncedAt: data.sheetSync?.lastSyncedAt,
    lastSyncedBy: data.sheetSync?.lastSyncedBy,
    lastPushedAt: data.sheetSync?.lastPushedAt,
    lastPushedBy: data.sheetSync?.lastPushedBy,
  };

  const [connecting, setConnecting] = useState(false);
  const [syncingPull, setSyncingPull] = useState(false);
  const [preparingPush, setPreparingPush] = useState(false);
  const [executingPush, setExecutingPush] = useState(false);
  const [autoIntervalSec, setAutoIntervalSec] = useState<0 | 30 | 60>(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [urlOrIdDraft, setUrlOrIdDraft] = useState(activeConfig.spreadsheetId);
  const [sheetNameDraft, setSheetNameDraft] = useState(activeConfig.sheetName);
  const [availableTabs, setAvailableTabs] = useState<SpreadsheetTabInfo[]>([]);
  const [loadingTabs, setLoadingTabs] = useState(false);

  const [localWriteModal, setLocalWriteModal] =
    useState<PendingSheetWriteRequest | null>(null);

  const lastFingerprintRef = useRef<string>(computeCourtContentFingerprint(data));
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    lastFingerprintRef.current = computeCourtContentFingerprint(data);
  }, [data]);

  const effectiveWriteModal = pendingWriteRequest ?? localWriteModal;

  const closeWriteModal = () => {
    if (executingPush) return;
    setLocalWriteModal(null);
    onClearPendingWrite();
  };

  const handleConnect = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setConnecting(true);
    try {
      const token = await connectGoogleSheets();
      if (token) {
        setStatusMessage(
          'Google Sheets 권한이 연결되었습니다. 이제 시트를 불러오거나 수정 내용을 반영할 수 있습니다.'
        );
      }
    } finally {
      setConnecting(false);
    }
  };

  const applyFetchedSheet = useCallback(
    async (fetched: FetchedCourtSheetResult, silentIfUnchanged: boolean) => {
      const latestData = dataRef.current;
      const incomingFingerprint = computeCourtContentFingerprint(fetched.payload);

      if (silentIfUnchanged && incomingFingerprint === lastFingerprintRef.current) {
        return false;
      }

      const nextSyncConfig: CourtSheetSyncConfig = {
        spreadsheetId: fetched.spreadsheetId,
        sheetName: fetched.resolvedSheetName,
        gid: fetched.resolvedGid,
        lastSyncedAt: getKstTimestamp(),
        lastSyncedBy: adminDisplayName || '관리자',
        lastPushedAt: latestData.sheetSync?.lastPushedAt,
        lastPushedBy: latestData.sheetSync?.lastPushedBy,
      };

      const nextPayload: CourtDailyPayload = {
        ...fetched.payload,
        dailyRecords: latestData.dailyRecords,
        sheetSync: nextSyncConfig,
      };

      await onSavePayload(nextPayload);
      if (fetched.instructorContacts.length > 0 && onSaveContacts) {
        await onSaveContacts(fetched.instructorContacts);
      }
      setAvailableTabs(fetched.tabs);
      return true;
    },
    [adminDisplayName, onSavePayload, onSaveContacts]
  );

  const handlePullFromSheet = useCallback(
    async (silentIfUnchanged = false) => {
      const token = getSheetsAccessToken();
      if (!token) {
        if (!silentIfUnchanged) {
          setErrorMessage('먼저 Google Sheets 연결을 진행해 주세요.');
        }
        return;
      }

      setSyncingPull(true);
      if (!silentIfUnchanged) {
        setErrorMessage(null);
        setStatusMessage(null);
      }

      try {
        const fetched = await fetchCourtDailySheet(token, {
          spreadsheetId: activeConfig.spreadsheetId,
          sheetName: activeConfig.sheetName,
          gid: activeConfig.gid,
        });
        const changed = await applyFetchedSheet(fetched, silentIfUnchanged);
        if (!silentIfUnchanged) {
          setStatusMessage(
            changed
              ? `'${fetched.resolvedSheetName}' 시트의 최신 예약 현황을 불러와 전 직원 화면에 반영했습니다.`
              : `'${fetched.resolvedSheetName}' 시트가 이미 최신 상태입니다.`
          );
        } else if (changed) {
          setStatusMessage(
            `자동 동기화 완료 (${getKstTimestamp()} · '${fetched.resolvedSheetName}')`
          );
        }
      } catch (err) {
        if (err instanceof SheetsApiError && err.status === 401) {
          clearSheetsAccessToken();
          setAutoIntervalSec(0);
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : '구글 시트 데이터를 불러오지 못했습니다.'
        );
      } finally {
        setSyncingPull(false);
      }
    },
    [
      getSheetsAccessToken,
      activeConfig.spreadsheetId,
      activeConfig.sheetName,
      activeConfig.gid,
      applyFetchedSheet,
      clearSheetsAccessToken,
    ]
  );

  // Periodic background sync when editor enables 30s / 60s auto-sync
  useEffect(() => {
    if (!isEditor || !hasSheetsAccess || autoIntervalSec === 0) return;
    const timer = window.setInterval(() => {
      void handlePullFromSheet(true);
    }, autoIntervalSec * 1000);
    return () => window.clearInterval(timer);
  }, [isEditor, hasSheetsAccess, autoIntervalSec, handlePullFromSheet]);

  const handlePreparePushToSheet = async () => {
    const token = getSheetsAccessToken();
    if (!token) {
      setErrorMessage('먼저 Google Sheets 연결을 진행해 주세요.');
      return;
    }

    setPreparingPush(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const fetched = await fetchCourtDailySheet(token, activeConfig);
      setAvailableTabs(fetched.tabs);

      const patches = buildActiveDayPushPatches(
        fetched.matrix,
        fetched.resolvedSheetName,
        {
          selectedDateIso: editScope === 'daily' ? selectedDate : undefined,
          dayType: selectedDayType,
          tennisBlocks: activeTennisBlocks,
          badmintonRows: activeBadmintonRows,
          tableTennisRows: activeTableTennisRows,
          multipurposeGym: activeMultipurposeGym,
        }
      );

      if (patches.length === 0) {
        setStatusMessage(
          '현재 화면의 배정 내용과 구글 시트 내용이 동일하여 반영할 변경사항이 없습니다.'
        );
        return;
      }

      setLocalWriteModal({
        title:
          editScope === 'daily'
            ? `${selectedDate} (${selectedDayType === 'weekend' ? '주말' : '평일'}) 배정 내역을 구글 시트에 반영`
            : `${selectedDayType === 'weekend' ? '주말' : '평일'} 기본 시간표를 구글 시트에 반영`,
        spreadsheetId: fetched.spreadsheetId,
        sheetName: fetched.resolvedSheetName,
        patches,
      });
    } catch (err) {
      if (err instanceof SheetsApiError && err.status === 401) {
        clearSheetsAccessToken();
        setAutoIntervalSec(0);
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : '구글 시트 변경사항 비교 중 오류가 발생했습니다.'
      );
    } finally {
      setPreparingPush(false);
    }
  };

  const handleConfirmExecutePush = async () => {
    if (!effectiveWriteModal || executingPush) return;
    const token = getSheetsAccessToken();
    if (!token) {
      setErrorMessage('Google Sheets 연결이 만료되었습니다. 다시 연결해 주세요.');
      closeWriteModal();
      return;
    }

    setExecutingPush(true);
    setErrorMessage(null);
    try {
      const result = await executeCourtSheetWritePlan(
        token,
        effectiveWriteModal.spreadsheetId,
        effectiveWriteModal.patches
      );

      const nextSyncConfig: CourtSheetSyncConfig = {
        ...activeConfig,
        spreadsheetId: effectiveWriteModal.spreadsheetId,
        sheetName: effectiveWriteModal.sheetName,
        lastPushedAt: getKstTimestamp(),
        lastPushedBy: adminDisplayName || '관리자',
      };

      await onSavePayload({
        ...dataRef.current,
        sheetSync: nextSyncConfig,
      });

      setStatusMessage(
        `구글 시트 '${effectiveWriteModal.sheetName}' 탭의 ${result.totalUpdatedCells}개 셀이 업데이트되었습니다.`
      );
      setLocalWriteModal(null);
      onClearPendingWrite();
    } catch (err) {
      if (err instanceof SheetsApiError && err.status === 401) {
        clearSheetsAccessToken();
        setAutoIntervalSec(0);
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : '구글 시트 반영 중 오류가 발생했습니다.'
      );
    } finally {
      setExecutingPush(false);
    }
  };

  const handleLoadTabsForDraft = async () => {
    const token = getSheetsAccessToken();
    if (!token) {
      setErrorMessage('탭 목록을 불러오려면 먼저 Google Sheets를 연결해 주세요.');
      return;
    }
    const parsed = extractSpreadsheetInfo(urlOrIdDraft);
    if (!parsed.spreadsheetId) return;

    setLoadingTabs(true);
    setErrorMessage(null);
    try {
      const meta = await fetchSpreadsheetTabs(token, parsed.spreadsheetId);
      setAvailableTabs(meta.tabs);
      if (
        meta.tabs.length > 0 &&
        !meta.tabs.some((t) => t.title === sheetNameDraft.trim())
      ) {
        const byGid =
          parsed.gid !== undefined
            ? meta.tabs.find((t) => t.sheetId === parsed.gid)
            : undefined;
        setSheetNameDraft(byGid?.title ?? meta.tabs[0].title);
      }
    } catch (err) {
      if (err instanceof SheetsApiError && err.status === 401) {
        clearSheetsAccessToken();
      }
      setErrorMessage(
        err instanceof Error ? err.message : '시트 탭 목록을 불러오지 못했습니다.'
      );
    } finally {
      setLoadingTabs(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = extractSpreadsheetInfo(urlOrIdDraft);
    const cleanId = parsed.spreadsheetId.trim();
    const cleanSheet = sheetNameDraft.trim() || DEFAULT_COURT_SHEET_CONFIG.sheetName;
    if (!cleanId) return;

    const matchedTab = availableTabs.find((t) => t.title === cleanSheet);
    const nextConfig: CourtSheetSyncConfig = {
      ...activeConfig,
      spreadsheetId: cleanId,
      sheetName: cleanSheet,
      gid: matchedTab?.sheetId ?? parsed.gid ?? activeConfig.gid,
    };

    await onSavePayload({
      ...dataRef.current,
      sheetSync: nextConfig,
    });
    setSettingsOpen(false);
    setStatusMessage(`연동 시트 설정이 '${cleanSheet}'(으)로 저장되었습니다.`);
  };

  // For regular staff (viewer), show only a quiet timestamp line if synced from Google Sheets
  if (!isEditor) {
    if (!activeConfig.lastSyncedAt) return null;
    return (
      <div className="px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>
          Google Sheets (<span className="font-semibold text-slate-700">{activeConfig.sheetName}</span>) 연동 기준
        </span>
        <span className="font-mono tabular-nums">
          최근 동기화 {activeConfig.lastSyncedAt}
        </span>
      </div>
    );
  }

  return (
    <>
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-xs sm:text-sm font-bold text-slate-900">
                Google Sheets 양방향 연동
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <a
                href={buildSpreadsheetUrl(activeConfig.spreadsheetId, activeConfig.gid)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline truncate"
              >
                <span>{activeConfig.sheetName}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
              <span
                className={`text-[11px] font-semibold ${
                  hasSheetsAccess ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {hasSheetsAccess ? '· 연결됨' : '· 권한 연결 필요'}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                시트 불러오기:{' '}
                {activeConfig.lastSyncedAt
                  ? `${activeConfig.lastSyncedAt}${activeConfig.lastSyncedBy ? ` (${activeConfig.lastSyncedBy})` : ''}`
                  : '아직 없음'}
              </span>
              {activeConfig.lastPushedAt && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span>
                    시트 반영: {activeConfig.lastPushedAt}
                    {activeConfig.lastPushedBy ? ` (${activeConfig.lastPushedBy})` : ''}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!hasSheetsAccess ? (
              <button
                type="button"
                disabled={connecting}
                onClick={() => void handleConnect()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 shadow-xs transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>
                  {connecting ? 'Google 연결 중...' : 'Google 계정으로 시트 연결'}
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={syncingPull}
                  onClick={() => void handlePullFromSheet(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncingPull ? 'animate-spin' : ''}`}
                  />
                  {syncingPull ? '불러오는 중...' : '시트 → 포털 동기화'}
                </button>

                <button
                  type="button"
                  disabled={preparingPush}
                  onClick={() => void handlePreparePushToSheet()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  {preparingPush ? '변경 비교 중...' : '포털 → 시트 반영'}
                </button>

                <select
                  aria-label="자동 동기화 주기"
                  value={autoIntervalSec}
                  onChange={(e) =>
                    setAutoIntervalSec(Number(e.target.value) as 0 | 30 | 60)
                  }
                  className="px-2.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value={0}>자동 동기화 끄기</option>
                  <option value={30}>30초마다 자동 동기화</option>
                  <option value={60}>1분마다 자동 동기화</option>
                </select>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setUrlOrIdDraft(activeConfig.spreadsheetId);
                setSheetNameDraft(activeConfig.sheetName);
                setSettingsOpen((prev) => !prev);
              }}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              title="연동 시트 설정"
              aria-label="연동 시트 설정"
            >
              <Settings2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {statusMessage && (
          <div className="px-4 sm:px-5 py-2 bg-emerald-50 border-t border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              {statusMessage}
            </span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-emerald-700 hover:text-emerald-900"
              aria-label="알림 닫기"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="px-4 sm:px-5 py-2 bg-rose-50 border-t border-rose-200 text-xs font-medium text-rose-800 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {errorMessage}
            </span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-rose-700 hover:text-rose-900"
              aria-label="오류 닫기"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {settingsOpen && (
          <form
            onSubmit={(e) => void handleSaveSettings(e)}
            className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 space-y-3 text-xs"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-7 space-y-1">
                <label className="block font-semibold text-slate-700">
                  Google Sheets 링크 또는 스프레드시트 ID
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={urlOrIdDraft}
                    onChange={(e) => setUrlOrIdDraft(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="flex-1 px-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    disabled={loadingTabs || !hasSheetsAccess}
                    onClick={() => void handleLoadTabsForDraft()}
                    className="px-3 py-2 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    {loadingTabs ? '조회 중...' : '탭 불러오기'}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-1">
                <label className="block font-semibold text-slate-700">
                  시트 탭 이름
                </label>
                {availableTabs.length > 0 ? (
                  <select
                    value={sheetNameDraft}
                    onChange={(e) => setSheetNameDraft(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {!availableTabs.some((t) => t.title === sheetNameDraft) && (
                      <option value={sheetNameDraft}>{sheetNameDraft}</option>
                    )}
                    {availableTabs.map((tab) => (
                      <option key={tab.sheetId} value={tab.title}>
                        {tab.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={sheetNameDraft}
                    onChange={(e) => setSheetNameDraft(e.target.value)}
                    placeholder="일일입장 코트 배정표"
                    className="w-full px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="px-3 py-1.5 font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                취소
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                시트 설정 저장
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Explicit User Confirmation Modal before ANY Google Sheets write */}
      {effectiveWriteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Google Sheets 수정 반영 확인
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {effectiveWriteModal.title}
                </p>
              </div>
              <button
                type="button"
                disabled={executingPush}
                onClick={closeWriteModal}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 leading-relaxed">
                연결된 구글 시트(<strong>{effectiveWriteModal.sheetName}</strong>)의 아래{' '}
                <strong>{effectiveWriteModal.patches.length}개 셀</strong>이 덮어쓰기됩니다.
                집계 수식 셀은 건드리지 않고 입력 칸만 안전하게 수정합니다.
              </div>

              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {effectiveWriteModal.patches.map((patch, idx) => (
                  <div key={`${patch.range}-${idx}`} className="px-3.5 py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {patch.description}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        {patch.range.split('!')[1]}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 flex items-center gap-1.5 flex-wrap">
                      <span className="line-through text-slate-400">
                        {patch.prevValue || '(빈 칸)'}
                      </span>
                      <span aria-hidden="true">→</span>
                      <span className="font-bold text-blue-700">
                        {patch.value || '(비움)'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={executingPush}
                onClick={closeWriteModal}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                취소
              </button>
              <button
                type="button"
                disabled={executingPush}
                onClick={() => void handleConfirmExecutePush()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                {executingPush ? '구글 시트 반영 중...' : '구글 시트에 반영 (확인)'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
