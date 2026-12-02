import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Edit3,
  Megaphone,
  MessageSquareText,
  Pin,
  Save,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  ComplaintsPayload,
  FacilityEventsPayload,
  PortalNoticeConfig,
  PortalSection,
  StudentWorkersPayload,
  TrainingStatusPayload,
} from '../types/portal';
import type {
  CellData,
  DaySchedule,
  ParsedScheduleData,
  RosterGroup,
  ShiftTimeRule,
} from '../types/schedule';
import {
  formatKoreanDate,
  formatMonthLabel,
  getAvailableYearMonths,
} from '../utils/csvParser';
import { isLastWednesdayOfMonth } from '../data/warehouseAndWorkLogData';
import type { EditCellTarget } from './CellEditModal';
import { PersonalQuickLookup } from './PersonalQuickLookup';

interface TodayBriefingViewProps {
  scheduleData: ParsedScheduleData;
  allDays: DaySchedule[];
  selectedDate: string;
  todayIso: string;
  onSelectDate: (isoDate: string) => void;
  onJumpToday: () => void;
  roster: RosterGroup;
  timeRules: ShiftTimeRule[];
  facilityEvents: FacilityEventsPayload;
  studentWorkers: StudentWorkersPayload;
  complaints: ComplaintsPayload;
  trainingStatus: TrainingStatusPayload;
  isEditor: boolean;
  adminDisplayName: string;
  viewerStaffName: string;
  loggedInStaffName: string;
  onChangeViewerName: (name: string) => void;
  onSaveTimeRules: (rules: ShiftTimeRule[]) => void;
  onSaveNotices: (nextNotices: PortalNoticeConfig) => Promise<void>;
  onSelectStaff: (name: string) => void;
  onEditCell: (target: EditCellTarget) => void;
  onNavigateTab: (tab: PortalSection) => void;
}

function getKstTimestampShort(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.month}/${map.day} ${map.hour}:${map.minute}`;
  } catch {
    return '';
  }
}

export const TodayBriefingView: React.FC<TodayBriefingViewProps> = ({
  scheduleData,
  allDays,
  selectedDate,
  todayIso,
  onSelectDate,
  onJumpToday,
  roster,
  timeRules,
  facilityEvents,
  studentWorkers,
  complaints,
  trainingStatus,
  isEditor,
  adminDisplayName,
  viewerStaffName,
  loggedInStaffName,
  onChangeViewerName,
  onSaveTimeRules,
  onSaveNotices,
  onSelectStaff,
  onEditCell,
  onNavigateTab,
}) => {
  const [editingTimes, setEditingTimes] = useState(false);
  const [draftRules, setDraftRules] = useState<ShiftTimeRule[]>(timeRules);
  const [showReference, setShowReference] = useState(false);
  const [showAllSlots, setShowAllSlots] = useState(false);
  const [onlyMySchedule, setOnlyMySchedule] = useState(false);

  // Dual notice inline editor state
  const [editingNotices, setEditingNotices] = useState(false);
  const [draftPinnedText, setDraftPinnedText] = useState('');
  const [draftDailyText, setDraftDailyText] = useState('');
  const [savingNotices, setSavingNotices] = useState(false);

  const dayIndex = useMemo(
    () => allDays.findIndex((d) => d.isoDate === selectedDate),
    [allDays, selectedDate]
  );

  const day: DaySchedule | undefined =
    dayIndex >= 0 ? allDays[dayIndex] : allDays[0];

  const availableMonths = useMemo(
    () => getAvailableYearMonths(allDays),
    [allDays]
  );

  const activeYearMonth = day?.isoDate.slice(0, 7) ?? todayIso.slice(0, 7);
  const monthDays = useMemo(
    () => allDays.filter((d) => d.isoDate.startsWith(activeYearMonth)),
    [allDays, activeYearMonth]
  );

  const stats = useMemo(() => {
    if (!day) {
      return {
        totalActive: 0,
        leaveNames: [] as string[],
        isClosed: false,
      };
    }

    const activeNames = new Set<string>();
    const leaveNames: string[] = [];

    const collect = (cell: CellData) => {
      for (const e of cell.entries) {
        if (e.isLeave) {
          leaveNames.push(`${e.name}(${e.note})`);
        } else {
          activeNames.add(e.name);
        }
      }
    };

    collect(day.duty);
    collect(day.facilityRegular);
    collect(day.deskStaggeredAm);
    collect(day.deskStaggeredPm);
    collect(day.deskRegular);
    collect(day.cleaningStaggeredAm);
    collect(day.cleaningStaggeredPm);
    collect(day.cleaningRegular);

    return {
      totalActive: activeNames.size,
      leaveNames,
      isClosed: day.deskRegular.isClosed,
    };
  }, [day]);

  const currentIso = day?.isoDate ?? selectedDate;

  // Today's facility events
  const todayEvents = useMemo(() => {
    const list = facilityEvents.events ?? [];
    return list.filter((e) => e.isoDate === currentIso);
  }, [facilityEvents.events, currentIso]);

  // Open complaints
  const openComplaints = useMemo(
    () => complaints.records.filter((r) => r.status === '처리중'),
    [complaints.records]
  );

  // Today's student workers
  const todayStudentDay = useMemo(() => {
    for (const month of studentWorkers.months) {
      for (const week of month.weeks) {
        const found = week.days.find((d) => d.isoDate === currentIso);
        if (found) return found;
      }
    }
    return null;
  }, [studentWorkers.months, currentIso]);

  const pinnedNotice = facilityEvents.notices?.pinned;
  const dailyNotice = facilityEvents.notices?.daily?.[currentIso];
  const hasPinnedNotice = Boolean(pinnedNotice?.text?.trim());
  const hasDailyNotice = Boolean(dailyNotice?.text?.trim());
  const hasAnyNotice = hasPinnedNotice || hasDailyNotice;

  if (!day) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm text-slate-600">표시할 근무일 데이터가 없습니다.</p>
      </div>
    );
  }

  const hasPrev = dayIndex > 0;
  const hasNext = dayIndex >= 0 && dayIndex < allDays.length - 1;
  const shortDateLabel = `${Number(day.isoDate.slice(5, 7))}/${Number(day.isoDate.slice(8, 10))}`;
  const isClosedDay =
    stats.isClosed || todayEvents.some((ev) => ev.isClosed);

  const openNoticeEditor = () => {
    setDraftPinnedText(pinnedNotice?.text ?? '');
    setDraftDailyText(dailyNotice?.text ?? '');
    setEditingNotices(true);
  };

  const handleSaveNoticesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingNotices) return;
    setSavingNotices(true);
    try {
      const nowStamp = getKstTimestampShort();
      const author = adminDisplayName || '관리자';
      const prevDaily = { ...(facilityEvents.notices?.daily ?? {}) };

      const cleanPinned = draftPinnedText.trim().slice(0, 200);
      const cleanDaily = draftDailyText.trim().slice(0, 200);

      if (cleanDaily) {
        prevDaily[day.isoDate] = {
          text: cleanDaily,
          updatedAt: nowStamp,
          updatedBy: author,
        };
      } else {
        delete prevDaily[day.isoDate];
      }

      const nextNotices: PortalNoticeConfig = {
        ...(cleanPinned
          ? {
              pinned: {
                text: cleanPinned,
                updatedAt: nowStamp,
                updatedBy: author,
              },
            }
          : {}),
        ...(Object.keys(prevDaily).length > 0 ? { daily: prevDaily } : {}),
      };

      await onSaveNotices(nextNotices);
      setEditingNotices(false);
    } finally {
      setSavingNotices(false);
    }
  };

  const handleOpenEdit = (
    fieldKey: EditCellTarget['fieldKey'],
    fieldLabel: string,
    cell: CellData,
    suggestedStaff: string[]
  ) => {
    onEditCell({
      isoDate: day.isoDate,
      fieldKey,
      fieldLabel,
      cell,
      suggestedStaff,
    });
  };

  const normalizedViewer = viewerStaffName.replace(/\s+/g, '').trim();
  const isSelfName = (name: string): boolean =>
    Boolean(normalizedViewer) &&
    name.replace(/\s+/g, '').trim() === normalizedViewer;
  const cellHasSelf = (cell: CellData): boolean =>
    Boolean(normalizedViewer) && cell.entries.some((e) => isSelfName(e.name));
  const filterMineActive = onlyMySchedule && Boolean(normalizedViewer);

  const renderStaffTokens = (
    cell: CellData,
    emptyText = '배정 없음'
  ): React.ReactNode => {
    if (cell.isClosed) {
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          휴관일 (정기 휴무)
        </span>
      );
    }

    const entriesToRender = filterMineActive
      ? cell.entries.filter((entry) => isSelfName(entry.name))
      : cell.entries;

    if (entriesToRender.length === 0) {
      return <span className="text-xs text-slate-400">{emptyText}</span>;
    }

    return (
      <div className="flex flex-wrap gap-1.5">
        {entriesToRender.map((entry, idx) => {
          const isSelf = isSelfName(entry.name);
          return (
            <button
              key={`${entry.name}-${idx}`}
              type="button"
              onClick={() => onSelectStaff(entry.name)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                isSelf
                  ? entry.isLeave
                    ? 'bg-rose-700 border-rose-700 text-white hover:bg-rose-800'
                    : 'bg-blue-700 border-blue-700 text-white hover:bg-blue-800'
                  : entry.isLeave
                  ? 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'
                  : 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-900'
              }`}
            >
              <span>{entry.name}</span>
              {isSelf && (
                <span className="text-[10px] font-bold opacity-85">나</span>
              )}
              {entry.note && (
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    isSelf
                      ? 'text-blue-100'
                      : entry.isLeave
                      ? 'text-rose-600 font-semibold'
                      : 'text-slate-500'
                  }`}
                >
                  ({entry.note})
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const deskSlots: Array<{
    key: EditCellTarget['fieldKey'];
    label: string;
    shortLabel: string;
    cell: CellData;
  }> = [
    {
      key: 'deskStaggeredAm',
      label: '안내데스크(시차) 오전',
      shortLabel: '시차 오전',
      cell: day.deskStaggeredAm,
    },
    {
      key: 'deskStaggeredPm',
      label: '안내데스크(시차) 오후',
      shortLabel: '시차 오후',
      cell: day.deskStaggeredPm,
    },
    {
      key: 'deskRegular',
      label: '안내데스크(정상)',
      shortLabel: '정상',
      cell: day.deskRegular,
    },
  ];

  const cleaningSlots: Array<{
    key: EditCellTarget['fieldKey'];
    label: string;
    shortLabel: string;
    cell: CellData;
  }> = [
    {
      key: 'cleaningStaggeredAm',
      label: '환경관리(시차) 오전',
      shortLabel: '시차 오전',
      cell: day.cleaningStaggeredAm,
    },
    {
      key: 'cleaningStaggeredPm',
      label: '환경관리(시차) 오후',
      shortLabel: '시차 오후',
      cell: day.cleaningStaggeredPm,
    },
    {
      key: 'cleaningRegular',
      label: '환경관리(정상)',
      shortLabel: '정상',
      cell: day.cleaningRegular,
    },
  ];

  const visibleDeskSlots = filterMineActive
    ? deskSlots.filter((s) => cellHasSelf(s.cell))
    : showAllSlots
    ? deskSlots
    : deskSlots.filter((s) => s.cell.entries.length > 0 || s.cell.isClosed);
  const effectiveDeskSlots = filterMineActive
    ? visibleDeskSlots
    : visibleDeskSlots.length > 0
    ? visibleDeskSlots
    : [deskSlots[2]];

  const visibleCleaningSlots = filterMineActive
    ? cleaningSlots.filter((s) => cellHasSelf(s.cell))
    : showAllSlots
    ? cleaningSlots
    : cleaningSlots.filter((s) => s.cell.entries.length > 0 || s.cell.isClosed);
  const effectiveCleaningSlots = filterMineActive
    ? visibleCleaningSlots
    : visibleCleaningSlots.length > 0
    ? visibleCleaningSlots
    : [cleaningSlots[2]];

  const showDutyRow = !filterMineActive || cellHasSelf(day.duty);
  const showFacilityRow = filterMineActive
    ? cellHasSelf(day.facilityRegular)
    : showAllSlots ||
      day.facilityRegular.entries.length > 0 ||
      day.facilityRegular.isClosed;
  const showDeskRow = !filterMineActive || effectiveDeskSlots.length > 0;
  const showCleaningRow = !filterMineActive || effectiveCleaningSlots.length > 0;
  const viewerHasAnyShiftToday =
    cellHasSelf(day.duty) ||
    cellHasSelf(day.facilityRegular) ||
    deskSlots.some((s) => cellHasSelf(s.cell)) ||
    cleaningSlots.some((s) => cellHasSelf(s.cell));
  const viewerIsDutyToday = cellHasSelf(day.duty);

  const dutyNamesText =
    day.duty.entries.length > 0
      ? day.duty.entries.map((e) => e.name).join(', ')
      : '미배정';

  const dutyAndFacilityRoster = useMemo(
    () => Array.from(new Set([...roster.facilityDuty, ...(roster.electricalDuty ?? [])])),
    [roster.facilityDuty, roster.electricalDuty]
  );

  const totalRosterCount =
    roster.facilityDuty.length +
    (roster.electricalDuty?.length ?? 0) +
    roster.desk.length +
    roster.cleaning.length +
    (roster.generalAdmin?.length ?? 0) +
    (roster.studentWorkers?.length ?? 0);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Zone 1: Slim Date & Operating Status Bar */}
      <section className="bg-white border border-slate-200 rounded-xl px-4 sm:px-5 py-3.5">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums tracking-tight whitespace-nowrap">
                {formatKoreanDate(day.isoDate)}
              </h2>
              <span
                className={`text-xs sm:text-sm font-bold whitespace-nowrap ${
                  isClosedDay ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {isClosedDay ? '정기 휴관일' : '정상 개관'}
              </span>
              {day.isoDate === todayIso ? (
                <span className="text-xs font-semibold text-blue-700 whitespace-nowrap">
                  · 오늘
                </span>
              ) : allDays.some((d) => d.isoDate === todayIso) ? (
                <button
                  type="button"
                  onClick={onJumpToday}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-2 whitespace-nowrap"
                >
                  오늘({todayIso.slice(5).replace('-', '/')})로 이동
                </button>
              ) : null}
              {isLastWednesdayOfMonth(day.isoDate) && (
                <span className="text-xs font-semibold text-blue-700 whitespace-nowrap">
                  · 가정의 날 (오전·정상 1h 조기퇴근 / 오후 1h 지연출근)
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <select
              aria-label="월 선택"
              value={activeYearMonth}
              onChange={(e) => {
                const nextYm = e.target.value;
                const firstOfMonth = allDays.find((d) =>
                  d.isoDate.startsWith(nextYm)
                );
                if (firstOfMonth) {
                  onSelectDate(
                    todayIso.startsWith(nextYm) ? todayIso : firstOfMonth.isoDate
                  );
                }
              }}
              className="hidden sm:block h-10 px-2.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums shrink-0"
            >
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {formatMonthLabel(ym)}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!hasPrev}
              onClick={() =>
                hasPrev && onSelectDate(allDays[dayIndex - 1].isoDate)
              }
              aria-label="이전일"
              className="min-h-[42px] min-w-[42px] sm:min-h-[40px] sm:px-2.5 inline-flex items-center justify-center gap-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline">이전</span>
            </button>

            <select
              aria-label="날짜 선택"
              value={day.isoDate}
              onChange={(e) => onSelectDate(e.target.value)}
              className="flex-1 sm:flex-none min-w-0 min-h-[42px] sm:min-h-[40px] px-2.5 text-xs font-mono tabular-nums font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {monthDays.map((d) => (
                <option key={d.isoDate} value={d.isoDate}>
                  {d.isoDate.slice(5)} ({d.dayLabel})
                  {d.isoDate === todayIso ? ' · 오늘' : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!hasNext}
              onClick={() =>
                hasNext && onSelectDate(allDays[dayIndex + 1].isoDate)
              }
              aria-label="다음일"
              className="min-h-[42px] min-w-[42px] sm:min-h-[40px] sm:px-2.5 inline-flex items-center justify-center gap-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">다음</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Zone 2: Combined Notice Banner (상시 고정 공지 + 날짜별 공지) */}
      {(hasAnyNotice || isEditor) && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {editingNotices ? (
            <form
              onSubmit={(e) => void handleSaveNoticesSubmit(e)}
              className="p-4 sm:p-5 space-y-3.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  <Megaphone className="w-4 h-4 text-blue-700" />
                  <span>전 직원 한줄 공지 관리</span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingNotices(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                  aria-label="공지 편집 닫기"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="pinned-notice-input"
                      className="font-semibold text-slate-700 flex items-center gap-1.5"
                    >
                      <Pin className="w-3.5 h-3.5 text-blue-700" />
                      상시 고정 공지 (모든 날짜 표시)
                    </label>
                    {draftPinnedText && (
                      <button
                        type="button"
                        onClick={() => setDraftPinnedText('')}
                        className="text-[11px] text-slate-400 hover:text-rose-600"
                      >
                        비우기
                      </button>
                    )}
                  </div>
                  <input
                    id="pinned-notice-input"
                    type="text"
                    maxLength={200}
                    value={draftPinnedText}
                    onChange={(e) => setDraftPinnedText(e.target.value)}
                    placeholder="예: 동절기 테니스돔 난방기 점검 협조 · 비워두면 미표시"
                    className="w-full px-3 py-2.5 text-xs sm:text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="daily-notice-input"
                      className="font-semibold text-slate-700 flex items-center gap-1.5"
                    >
                      <CalendarDays className="w-3.5 h-3.5 text-amber-700" />
                      {shortDateLabel} ({day.dayLabel}) 날짜별 공지
                    </label>
                    {draftDailyText && (
                      <button
                        type="button"
                        onClick={() => setDraftDailyText('')}
                        className="text-[11px] text-slate-400 hover:text-rose-600"
                      >
                        비우기
                      </button>
                    )}
                  </div>
                  <input
                    id="daily-notice-input"
                    type="text"
                    maxLength={200}
                    value={draftDailyText}
                    onChange={(e) => setDraftDailyText(e.target.value)}
                    placeholder={`예: ${shortDateLabel} 오후 2시 소방 점검 및 주차 통제`}
                    className="w-full px-3 py-2.5 text-xs sm:text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingNotices(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={savingNotices}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingNotices ? '저장 중...' : '공지 저장'}
                </button>
              </div>
            </form>
          ) : hasAnyNotice ? (
            <div className="divide-y divide-slate-200/80">
              {hasPinnedNotice && (
                <div className="px-4 sm:px-5 py-3 bg-blue-50/45 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Pin className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-xs font-bold text-blue-800 whitespace-nowrap">
                          상시 공지
                        </span>
                        <span className="text-sm font-semibold text-slate-900 break-words">
                          {pinnedNotice?.text}
                        </span>
                      </div>
                      {(pinnedNotice?.updatedAt || pinnedNotice?.updatedBy) && (
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {[pinnedNotice.updatedBy, pinnedNotice.updatedAt]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                  {isEditor && (
                    <button
                      type="button"
                      onClick={openNoticeEditor}
                      className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700 hover:bg-white/80 rounded-lg whitespace-nowrap shrink-0"
                    >
                      수정
                    </button>
                  )}
                </div>
              )}

              {hasDailyNotice && (
                <div className="px-4 sm:px-5 py-3 bg-amber-50/55 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Megaphone className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-xs font-bold text-amber-800 whitespace-nowrap tabular-nums">
                          {shortDateLabel} 공지
                        </span>
                        <span className="text-sm font-semibold text-slate-900 break-words">
                          {dailyNotice?.text}
                        </span>
                      </div>
                      {(dailyNotice?.updatedAt || dailyNotice?.updatedBy) && (
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {[dailyNotice.updatedBy, dailyNotice.updatedAt]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                  {isEditor && !hasPinnedNotice && (
                    <button
                      type="button"
                      onClick={openNoticeEditor}
                      className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700 hover:bg-white/80 rounded-lg whitespace-nowrap shrink-0"
                    >
                      수정
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-xs text-slate-500">
              <div className="flex items-center gap-2 min-w-0">
                <Megaphone className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">
                  등록된 공지가 없습니다 · 상시 고정 공지나 {shortDateLabel} 전달사항을 작성할 수 있습니다
                </span>
              </div>
              <button
                type="button"
                onClick={openNoticeEditor}
                className="px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-50 rounded-lg whitespace-nowrap shrink-0"
              >
                공지 작성
              </button>
            </div>
          )}
        </section>
      )}

      {/* Zone 3: Compact 1-Line Personal Quick Lookup */}
      <PersonalQuickLookup
        scheduleData={scheduleData}
        studentWorkers={studentWorkers}
        trainingStatus={trainingStatus}
        selectedDate={selectedDate}
        viewerStaffName={viewerStaffName}
        loggedInStaffName={loggedInStaffName}
        isEditor={isEditor}
        onChangeViewerName={(nextName) => {
          onChangeViewerName(nextName);
          if (!nextName) {
            setOnlyMySchedule(false);
          }
        }}
        onSelectDate={onSelectDate}
        onOpenStaffDetail={onSelectStaff}
        onOpenTraining={() => onNavigateTab('training_status')}
      />

      {/* Zone 4: 2x2 (Mobile) / 4-Column (PC) Operations Summary Strip */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-slate-200">
          {/* 1. 오늘 당직 */}
          <div className={`p-4 sm:px-5 sm:py-4 ${viewerIsDutyToday ? 'bg-blue-50/50' : ''}`}>
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-slate-500">오늘 당직</span>
              {viewerIsDutyToday && (
                <span className="text-[11px] font-bold text-blue-700 whitespace-nowrap">
                  내 당직일
                </span>
              )}
            </div>
            <div className="text-lg sm:text-xl font-bold text-blue-800 mt-1 truncate">
              {dutyNamesText}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums truncate">
              출근 {stats.totalActive}명
              {stats.leaveNames.length > 0
                ? ` · 휴가 ${stats.leaveNames.length}명`
                : ' · 휴가 없음'}
            </div>
          </div>

          {/* 2. 오늘 행사 · 대관 */}
          <button
            type="button"
            onClick={() => onNavigateTab('facility_events')}
            className="p-4 sm:px-5 sm:py-4 text-left hover:bg-slate-50 transition-colors focus:outline-none group"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-slate-500">
                오늘 행사 · 대관
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-600 transition-colors shrink-0" />
            </div>
            <div
              className={`text-lg sm:text-xl font-bold mt-1 tabular-nums ${
                todayEvents.length > 0 ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              {todayEvents.length > 0 ? `${todayEvents.length}건` : '일정 없음'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 truncate">
              {todayEvents.length > 0
                ? `${todayEvents[0].facility ? `${todayEvents[0].facility} · ` : ''}${todayEvents[0].title}`
                : '전체 시설 일정 보기'}
            </div>
          </button>

          {/* 3. 처리중 민원 */}
          <button
            type="button"
            onClick={() => onNavigateTab('complaints')}
            className="p-4 sm:px-5 sm:py-4 text-left hover:bg-slate-50 transition-colors focus:outline-none group"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-slate-500">
                처리중 민원
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-600 transition-colors shrink-0" />
            </div>
            <div
              className={`text-lg sm:text-xl font-bold mt-1 tabular-nums ${
                openComplaints.length > 0 ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {openComplaints.length > 0 ? `${openComplaints.length}건` : '0건'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 truncate">
              {openComplaints.length > 0
                ? openComplaints[0].content || openComplaints[0].category
                : '미처리 민원 없음'}
            </div>
          </button>

          {/* 4. 오늘 근로장학생 */}
          <button
            type="button"
            onClick={() => onNavigateTab('student_workers')}
            className="p-4 sm:px-5 sm:py-4 text-left hover:bg-slate-50 transition-colors focus:outline-none group"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-slate-500">
                근로장학생
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-600 transition-colors shrink-0" />
            </div>
            <div
              className={`text-lg sm:text-xl font-bold mt-1 tabular-nums ${
                todayStudentDay?.isClosed
                  ? 'text-rose-700'
                  : todayStudentDay && todayStudentDay.entries.length > 0
                  ? 'text-slate-900'
                  : 'text-slate-400'
              }`}
            >
              {todayStudentDay?.isClosed
                ? '휴관'
                : todayStudentDay && todayStudentDay.entries.length > 0
                ? `${todayStudentDay.entries.length}명`
                : '배정 없음'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 truncate">
              {todayStudentDay && !todayStudentDay.isClosed && todayStudentDay.entries.length > 0
                ? todayStudentDay.entries
                    .map((e) => (e.hours ? `${e.name}(${e.hours})` : e.name))
                    .join(', ')
                : '근로장학생 일정 보기'}
            </div>
          </button>
        </div>
      </section>

      {/* Zone 5: Adaptive Main Workspace (Mobile Stacked / PC 12-Col Split) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 Cols: Unified Compact Today's Staff Roster */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-baseline gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                {filterMineActive ? `${viewerStaffName} 님의 오늘 근무` : '오늘의 파트별 근무자'}
              </h3>
              {!filterMineActive && (
                <span className="text-xs text-slate-500 tabular-nums">
                  총 {stats.totalActive}명
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {normalizedViewer && (
                <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setOnlyMySchedule(false)}
                    className={`px-2.5 py-1 font-semibold rounded-md transition-colors whitespace-nowrap ${
                      !filterMineActive
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    전체
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyMySchedule(true)}
                    className={`px-2.5 py-1 font-semibold rounded-md transition-colors whitespace-nowrap ${
                      filterMineActive
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    내 근무만
                  </button>
                </div>
              )}
              {isEditor && !filterMineActive && (
                <button
                  type="button"
                  onClick={() => setShowAllSlots((prev) => !prev)}
                  className="text-xs font-semibold text-slate-600 hover:text-blue-700 whitespace-nowrap"
                >
                  {showAllSlots ? '배정 칸만 보기' : '빈 근무조 포함 편집'}
                </button>
              )}
            </div>
          </div>

          {filterMineActive && !viewerHasAnyShiftToday ? (
            <div className="px-5 py-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700">
                {shortDateLabel} ({day.dayLabel})에는 {viewerStaffName} 님의 배정 근무가 없습니다.
              </p>
              <p className="text-xs text-slate-500">
                {isClosedDay
                  ? '정기 휴관일입니다.'
                  : '휴무일이거나 다른 파트 근무일입니다.'}
              </p>
              <button
                type="button"
                onClick={() => setOnlyMySchedule(false)}
                className="inline-flex items-center px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                전체 근무자 보기
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {/* Row 1: 당직 */}
              {showDutyRow && (
                <div className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <div className="sm:w-32 shrink-0 flex items-center justify-between sm:justify-start gap-2">
                    <span className="text-xs font-bold text-blue-800">당직</span>
                    {isEditor && (
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenEdit('duty', '당직', day.duty, dutyAndFacilityRoster)
                        }
                        className="sm:hidden inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-700"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        수정
                      </button>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    {renderStaffTokens(day.duty, '당직 미배정')}
                  </div>
                  {isEditor && (
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenEdit('duty', '당직', day.duty, dutyAndFacilityRoster)
                      }
                      className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-blue-700 shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      수정
                    </button>
                  )}
                </div>
              )}

              {/* Row 2: 시민 시설 (정상) */}
              {showFacilityRow && (
                <div className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <div className="sm:w-32 shrink-0 flex items-center justify-between sm:justify-start gap-2">
                    <span className="text-xs font-bold text-slate-700">
                      시민 시설 (정상)
                    </span>
                    {isEditor && (
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenEdit(
                            'facilityRegular',
                            '시민 시설(정상)',
                            day.facilityRegular,
                            dutyAndFacilityRoster
                          )
                        }
                        className="sm:hidden inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-700"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        수정
                      </button>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    {renderStaffTokens(day.facilityRegular, '평일 외 미운영')}
                  </div>
                  {isEditor && (
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenEdit(
                          'facilityRegular',
                          '시민 시설(정상)',
                          day.facilityRegular,
                          dutyAndFacilityRoster
                        )
                      }
                      className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-blue-700 shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      수정
                    </button>
                  )}
                </div>
              )}

              {/* Row 3: 안내데스크 */}
              {showDeskRow && (
                <div className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-start gap-2.5 sm:gap-4">
                  <div className="sm:w-32 shrink-0 pt-0.5">
                    <span className="text-xs font-bold text-slate-700">안내데스크</span>
                  </div>
                  <div className="flex-1 min-w-0 space-y-2.5">
                    {effectiveDeskSlots.map((slot) => (
                      <div
                        key={slot.key}
                        className="flex items-start justify-between gap-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
                          <span className="text-[11px] font-semibold text-slate-500 sm:w-16 shrink-0">
                            {slot.shortLabel}
                          </span>
                          <div className="min-w-0 flex-1">
                            {renderStaffTokens(slot.cell)}
                          </div>
                        </div>
                        {isEditor && (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenEdit(slot.key, slot.label, slot.cell, roster.desk)
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-blue-700 shrink-0 py-0.5"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            수정
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Row 4: 환경관리 */}
              {showCleaningRow && (
                <div className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-start gap-2.5 sm:gap-4">
                  <div className="sm:w-32 shrink-0 pt-0.5">
                    <span className="text-xs font-bold text-slate-700">환경관리</span>
                  </div>
                  <div className="flex-1 min-w-0 space-y-2.5">
                    {effectiveCleaningSlots.map((slot) => (
                      <div
                        key={slot.key}
                        className="flex items-start justify-between gap-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
                          <span className="text-[11px] font-semibold text-slate-500 sm:w-16 shrink-0">
                            {slot.shortLabel}
                          </span>
                          <div className="min-w-0 flex-1">
                            {renderStaffTokens(slot.cell)}
                          </div>
                        </div>
                        {isEditor && (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenEdit(
                                slot.key,
                                slot.label,
                                slot.cell,
                                roster.cleaning
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-blue-700 shrink-0 py-0.5"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            수정
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Row 5: 휴가 · 공가 (only shown when present and viewing all) */}
              {!filterMineActive && stats.leaveNames.length > 0 && (
                <div className="px-4 sm:px-5 py-3 bg-rose-50/35 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4">
                  <span className="sm:w-32 shrink-0 text-xs font-bold text-rose-700">
                    휴가 · 공가
                  </span>
                  <div className="text-xs sm:text-sm font-semibold text-rose-800">
                    {stats.leaveNames.join(' · ')}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right 4 Cols: Today's Field Briefing Panel (Events + Student Workers + Open Complaints) */}
        <div className="lg:col-span-4 space-y-4 sm:space-y-5">
          {/* Today's Facility Events */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                오늘 시설 행사 · 대관
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('facility_events')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                전체 일정
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {todayEvents.length > 0 ? (
              <div className="divide-y divide-slate-100 text-xs">
                {todayEvents.map((ev) => (
                  <div key={ev.id} className="px-4 sm:px-5 py-3 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                      <span
                        className={
                          ev.isClosed ? 'text-rose-700' : 'text-blue-700'
                        }
                      >
                        {ev.facility || (ev.isClosed ? '휴관' : '센터')}
                      </span>
                      {ev.timeRange && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {ev.timeRange}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-slate-900">
                      {ev.title}
                    </div>
                    {(ev.attendees || ev.note) && (
                      <div className="text-[11px] text-slate-500">
                        {[ev.attendees, ev.note].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-4 sm:px-5 py-4 text-xs text-slate-500">
                {shortDateLabel}에 등록된 행사·대관 일정이 없습니다.
              </div>
            )}
          </section>

          {/* Student Workers & Open Complaints */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
            {/* Student Workers */}
            <div className="p-4 sm:px-5 sm:py-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <UserCheck className="w-4 h-4 text-slate-500" />
                  <span>오늘 근로장학생</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('student_workers')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
                >
                  일정표
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {todayStudentDay?.isClosed ? (
                <div className="text-xs font-semibold text-rose-700">
                  정기 휴관일 (근무 없음)
                </div>
              ) : todayStudentDay && todayStudentDay.entries.length > 0 ? (
                <div className="divide-y divide-slate-100 text-xs">
                  {todayStudentDay.entries.map((entry, idx) => (
                    <div
                      key={`${entry.name}-${idx}`}
                      className="py-1.5 flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-slate-900">
                        {entry.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {entry.hours || '시간 미기재'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-500">
                  오늘 배정된 근로장학생이 없습니다.
                </div>
              )}
            </div>

            {/* Open Complaints */}
            <div className="p-4 sm:px-5 sm:py-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <MessageSquareText className="w-4 h-4 text-slate-500" />
                  <span>처리중 민원</span>
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      openComplaints.length > 0
                        ? 'text-rose-700'
                        : 'text-slate-400'
                    }`}
                  >
                    {openComplaints.length}건
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('complaints')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
                >
                  민원부
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {openComplaints.length > 0 ? (
                <div className="divide-y divide-slate-100 text-xs">
                  {openComplaints.slice(0, 3).map((rec) => (
                    <div key={rec.id} className="py-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700 truncate">
                          {rec.category || rec.type || '민원'}
                        </span>
                        <span className="font-mono tabular-nums shrink-0">
                          {rec.receiptDate}
                        </span>
                      </div>
                      <div className="text-slate-800 line-clamp-2 leading-relaxed">
                        {rec.content}
                      </div>
                      {rec.assignee && (
                        <div className="text-[11px] text-slate-500">
                          담당 {rec.assignee}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-emerald-700 font-medium">
                  현재 처리 대기 중인 민원이 없습니다.
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Zone 6: Collapsible Shift Time Standards & Department Roster */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowReference((prev) => !prev)}
          aria-expanded={showReference}
          className="w-full px-4 sm:px-5 py-3.5 min-h-[48px] flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              출퇴근 시간 기준표 · 부서별 등록 인력 ({totalRosterCount}명)
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 whitespace-nowrap shrink-0">
            {showReference ? '접기' : '펼쳐보기'}
            {showReference ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {showReference && (
          <div className="border-t border-slate-200 grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="lg:col-span-2">
              <div className="px-4 sm:px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="text-xs font-bold text-slate-800">
                  시차 · 주말 근무조 출퇴근 시간 기준
                </div>
                {isEditor &&
                  (editingTimes ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setDraftRules(timeRules);
                          setEditingTimes(false);
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-white whitespace-nowrap"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSaveTimeRules(draftRules);
                          setEditingTimes(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                      >
                        <Save className="w-3.5 h-3.5" />
                        저장
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftRules(timeRules);
                        setEditingTimes(true);
                      }}
                      className="px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-300 bg-white rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      시간 수정
                    </button>
                  ))}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4 sm:px-5">근무조 구분</th>
                      <th className="py-2.5 px-3 sm:px-4">출근 ~ 퇴근</th>
                      <th className="py-2.5 px-4 sm:px-5">비고</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {(editingTimes ? draftRules : timeRules).map((rule, idx) => (
                      <tr key={rule.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 sm:px-5 font-semibold text-slate-900 whitespace-nowrap">
                          {rule.label}
                        </td>
                        <td className="py-2.5 px-3 sm:px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {editingTimes ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="time"
                                value={rule.startTime}
                                onChange={(e) => {
                                  const next = [...draftRules];
                                  next[idx] = {
                                    ...rule,
                                    startTime: e.target.value,
                                  };
                                  setDraftRules(next);
                                }}
                                className="px-2 py-1 text-xs border border-slate-300 rounded"
                              />
                              <span>~</span>
                              <input
                                type="time"
                                value={rule.endTime}
                                onChange={(e) => {
                                  const next = [...draftRules];
                                  next[idx] = {
                                    ...rule,
                                    endTime: e.target.value,
                                  };
                                  setDraftRules(next);
                                }}
                                className="px-2 py-1 text-xs border border-slate-300 rounded"
                              />
                            </div>
                          ) : (
                            `${rule.startTime} ~ ${rule.endTime}`
                          )}
                        </td>
                        <td className="py-2.5 px-4 sm:px-5 text-xs text-slate-600">
                          {editingTimes ? (
                            <input
                              type="text"
                              value={rule.note}
                              onChange={(e) => {
                                const next = [...draftRules];
                                next[idx] = { ...rule, note: e.target.value };
                                setDraftRules(next);
                              }}
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                            />
                          ) : (
                            rule.note
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-3 text-xs">
              <div>
                <h4 className="text-xs font-bold text-slate-900">
                  부서별 등록 인력 현황
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  광주시 시민체육센터 파트별 등록 인명부
                </p>
              </div>
              <div className="space-y-3">
                <div>
                  <div className="font-semibold text-slate-700 mb-1">
                    시설 · 당직 ({roster.facilityDuty.length}명)
                  </div>
                  <div className="text-slate-600 leading-relaxed">
                    {roster.facilityDuty.length > 0
                      ? roster.facilityDuty.join(' · ')
                      : '등록 인원 없음'}
                  </div>
                </div>
                <div className="pt-2.5 border-t border-slate-100">
                  <div className="font-semibold text-slate-700 mb-1">
                    전기 · 당직 ({roster.electricalDuty?.length ?? 0}명)
                  </div>
                  <div className="text-slate-600 leading-relaxed">
                    {(roster.electricalDuty?.length ?? 0) > 0
                      ? (roster.electricalDuty ?? []).join(' · ')
                      : '등록 인원 없음'}
                  </div>
                </div>
                <div className="pt-2.5 border-t border-slate-100">
                  <div className="font-semibold text-slate-700 mb-1">
                    안내데스크 ({roster.desk.length}명)
                  </div>
                  <div className="text-slate-600 leading-relaxed">
                    {roster.desk.join(' · ')}
                  </div>
                </div>
                <div className="pt-2.5 border-t border-slate-100">
                  <div className="font-semibold text-slate-700 mb-1">
                    환경관리 ({roster.cleaning.length}명)
                  </div>
                  <div className="text-slate-600 leading-relaxed">
                    {roster.cleaning.length > 0
                      ? roster.cleaning.join(' · ')
                      : '등록 인원 없음'}
                  </div>
                </div>
                <div className="pt-2.5 border-t border-slate-100">
                  <div className="font-semibold text-slate-700 mb-1">
                    일반사무관리 ({roster.generalAdmin?.length ?? 0}명)
                  </div>
                  <div className="text-slate-600 leading-relaxed">
                    {(roster.generalAdmin?.length ?? 0) > 0
                      ? (roster.generalAdmin ?? []).join(' · ')
                      : '등록 인원 없음'}
                  </div>
                </div>
                <div className="pt-2.5 border-t border-slate-100">
                  <div className="font-semibold text-slate-700 mb-1">
                    근로장학생 ({roster.studentWorkers?.length ?? 0}명)
                  </div>
                  <div className="text-slate-600 leading-relaxed">
                    {(roster.studentWorkers?.length ?? 0) > 0
                      ? (roster.studentWorkers ?? []).join(' · ')
                      : '등록 인원 없음'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
