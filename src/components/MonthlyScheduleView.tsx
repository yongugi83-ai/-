import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Table,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  CellData,
  DaySchedule,
  DepartmentFilter,
  RosterGroup,
  WeekSchedule,
} from '../types/schedule';
import {
  buildEmptyDaySchedule,
  buildMonthWeekSlices,
  formatKoreanDate,
  formatMonthLabel,
  getMonthRange,
  shiftYearMonth,
} from '../utils/csvParser';
import type { EditCellTarget } from './CellEditModal';

interface MonthlyScheduleViewProps {
  weeks: WeekSchedule[];
  allDays: DaySchedule[];
  availableMonths: string[];
  selectedMonth: string;
  onSelectMonth: (yearMonth: string) => void;
  roster: RosterGroup;
  todayIso: string;
  isEditor: boolean;
  hasCustomEdits: boolean;
  viewerStaffName: string;
  onInspectDay: (isoDate: string) => void;
  onEditCell: (target: EditCellTarget) => void;
  onResetToOriginal: () => void;
  onAddMonth: (yearMonth: string) => Promise<void>;
  onDeleteMonth: (yearMonth: string) => Promise<void>;
}

type MonthlyViewMode = 'calendar' | 'table';

const VIEW_MODE_STORAGE_KEY = 'civic_gym_monthly_view_mode_v1';

const WEEKDAY_HEADERS = ['일', '월', '화', '수', '목', '금', '토'];

const DEPARTMENT_TABS: Array<{ id: DepartmentFilter; label: string }> = [
  { id: 'all', label: '전체 보기' },
  { id: 'duty', label: '당직' },
  { id: 'facility', label: '시민 시설' },
  { id: 'desk', label: '안내데스크' },
  { id: 'cleaning', label: '환경관리' },
];

function normalizeName(raw: string): string {
  return raw.replace(/\s+/g, '').trim();
}

function getDefaultViewMode(): MonthlyViewMode {
  try {
    const saved = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (saved === 'calendar' || saved === 'table') return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined' && window.innerWidth < 768) {
    return 'calendar';
  }
  return 'table';
}

interface DayRoleTag {
  label: string;
  isLeave: boolean;
  isDuty: boolean;
}

function getStaffRolesForDay(day: DaySchedule | undefined, staffKey: string): DayRoleTag[] {
  if (!day || !staffKey) return [];
  const tags: DayRoleTag[] = [];

  const checkCell = (cell: CellData, label: string, isDuty = false) => {
    for (const entry of cell.entries) {
      if (normalizeName(entry.name) === staffKey || normalizeName(entry.name).includes(staffKey)) {
        tags.push({
          label: entry.isLeave ? entry.note || '휴가' : label,
          isLeave: Boolean(entry.isLeave),
          isDuty: isDuty && !entry.isLeave,
        });
      }
    }
  };

  checkCell(day.duty, '당직', true);
  checkCell(day.facilityRegular, '시설');
  checkCell(day.deskStaggeredAm, '안내 오전');
  checkCell(day.deskStaggeredPm, '안내 오후');
  checkCell(day.deskRegular, '안내');
  checkCell(day.cleaningStaggeredAm, '환경 오전');
  checkCell(day.cleaningStaggeredPm, '환경 오후');
  checkCell(day.cleaningRegular, '환경');

  return tags;
}

export const MonthlyScheduleView: React.FC<MonthlyScheduleViewProps> = ({
  weeks,
  allDays,
  availableMonths,
  selectedMonth,
  onSelectMonth,
  roster,
  todayIso,
  isEditor,
  hasCustomEdits,
  viewerStaffName,
  onInspectDay,
  onEditCell,
  onResetToOriginal,
  onAddMonth,
  onDeleteMonth,
}) => {
  const [viewMode, setViewMode] = useState<MonthlyViewMode>(getDefaultViewMode);
  const [selectedWeekIndex, setSelectedWeekIndex] = useState<number | 'all'>('all');
  const [departmentFilter, setDepartmentFilter] = useState<DepartmentFilter>('all');
  const [highlightQuery, setHighlightQuery] = useState<string>('');
  const [onlyMySchedule, setOnlyMySchedule] = useState(false);

  const [focusedDate, setFocusedDate] = useState<string>(() =>
    todayIso.startsWith(selectedMonth) ? todayIso : `${selectedMonth}-01`
  );

  const [addMonthModalOpen, setAddMonthModalOpen] = useState(false);
  const [newYearMonth, setNewYearMonth] = useState('');
  const [confirmDeleteMonth, setConfirmDeleteMonth] = useState<string | null>(null);
  const [busyMonthOp, setBusyMonthOp] = useState(false);

  const handleSetViewMode = (next: MonthlyViewMode) => {
    setViewMode(next);
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const monthRange = useMemo(() => getMonthRange(selectedMonth), [selectedMonth]);

  const isRegisteredMonth = useMemo(
    () => availableMonths.includes(monthRange.yearMonth),
    [availableMonths, monthRange.yearMonth]
  );

  const monthWeeks = useMemo(() => {
    const existing = weeks.filter((w) => w.startDate.startsWith(monthRange.yearMonth));
    if (existing.length > 0) return existing;
    return buildMonthWeekSlices([], monthRange.yearMonth, 1);
  }, [weeks, monthRange.yearMonth]);

  const visibleWeeks = useMemo(() => {
    if (selectedWeekIndex === 'all') return monthWeeks;
    const matched = monthWeeks.filter((w) => w.weekIndex === selectedWeekIndex);
    return matched.length > 0 ? matched : monthWeeks;
  }, [monthWeeks, selectedWeekIndex]);

  const dayMap = useMemo(() => {
    const m = new Map<string, DaySchedule>();
    for (const d of allDays) {
      m.set(d.isoDate, d);
    }
    return m;
  }, [allDays]);

  const calendarCells = useMemo(() => {
    const [year, month] = monthRange.yearMonth.split('-').map(Number);
    if (!year || !month) return [];
    const firstDay = new Date(year, month - 1, 1);
    const lastDay = new Date(year, month, 0);
    const startOffset = firstDay.getDay();
    const totalDays = lastDay.getDate();

    const cells: Array<{ isoDate: string; dayNum: number; dow: number } | null> = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = new Date(year, month - 1, d).getDay();
      cells.push({ isoDate, dayNum: d, dow });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [monthRange.yearMonth]);

  const effectiveFocusedDate = focusedDate.startsWith(monthRange.yearMonth)
    ? focusedDate
    : todayIso.startsWith(monthRange.yearMonth)
    ? todayIso
    : monthRange.start;

  const focusedSchedule = useMemo(
    () =>
      dayMap.get(effectiveFocusedDate) ??
      buildEmptyDaySchedule(effectiveFocusedDate),
    [dayMap, effectiveFocusedDate]
  );

  const normalizedViewer = normalizeName(viewerStaffName);
  const normalizedQuery = normalizeName(highlightQuery);
  const activeFocusStaffKey = normalizedQuery || (onlyMySchedule ? normalizedViewer : '');

  const handleChangeMonth = (ym: string) => {
    onSelectMonth(ym);
    setSelectedWeekIndex('all');
    setFocusedDate(todayIso.startsWith(ym) ? todayIso : `${ym}-01`);
  };

  const suggestNextYearMonth = () => {
    const lastYm = availableMonths[availableMonths.length - 1];
    if (!lastYm) return todayIso.slice(0, 7);
    const [y, m] = lastYm.split('-').map(Number);
    const dt = new Date(y, m, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  };

  const matchesHighlight = (cell: CellData): boolean => {
    if (normalizedQuery) {
      return cell.entries.some((e) => normalizeName(e.name).includes(normalizedQuery));
    }
    if (normalizedViewer) {
      return cell.entries.some((e) => normalizeName(e.name) === normalizedViewer);
    }
    return false;
  };

  const isExactSelf = (name: string): boolean =>
    Boolean(normalizedViewer) && normalizeName(name) === normalizedViewer;

  const renderMatrixCellContent = (cell: CellData) => {
    if (cell.isClosed) {
      return <span className="text-xs font-bold text-rose-700">휴관</span>;
    }
    if (cell.entries.length === 0) {
      return <span className="text-slate-300 text-xs">-</span>;
    }

    const entriesToShow =
      onlyMySchedule && normalizedViewer && !normalizedQuery
        ? cell.entries.filter((e) => isExactSelf(e.name))
        : cell.entries;

    if (entriesToShow.length === 0) {
      return <span className="text-slate-200 text-xs">-</span>;
    }

    return (
      <div className="space-y-0.5 leading-snug">
        {entriesToShow.map((entry, idx) => {
          const isSearchMatch =
            normalizedQuery.length > 0 &&
            normalizeName(entry.name).includes(normalizedQuery);
          const isSelf = isExactSelf(entry.name);
          const highlighted = isSearchMatch || isSelf;
          return (
            <div
              key={`${entry.name}-${idx}`}
              className={`text-xs ${
                entry.isLeave
                  ? 'text-rose-700 font-semibold'
                  : highlighted
                  ? 'text-blue-800 font-bold underline decoration-blue-400 underline-offset-2'
                  : 'text-slate-800 font-medium'
              }`}
            >
              <span>{entry.name}</span>
              {entry.note && (
                <span
                  className={`block text-[11px] font-mono tabular-nums ${
                    entry.isLeave ? 'text-rose-600' : 'text-slate-500'
                  }`}
                >
                  ({entry.note})
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const showRow = (rowGroup: DepartmentFilter): boolean => {
    if (departmentFilter === 'all') return true;
    return departmentFilter === rowGroup;
  };

  const openFocusedEditor = (
    fieldKey: EditCellTarget['fieldKey'],
    fieldLabel: string,
    suggestedStaff: string[]
  ) => {
    onEditCell({
      isoDate: focusedSchedule.isoDate,
      fieldKey,
      fieldLabel,
      cell: focusedSchedule[fieldKey],
      suggestedStaff,
    });
  };

  const renderInlineNames = (cell: CellData, includeNotes = false) => {
    if (cell.isClosed) {
      return <span className="text-rose-700 font-bold">휴관</span>;
    }
    if (cell.entries.length === 0) {
      return <span className="text-slate-400">-</span>;
    }
    return (
      <span className="inline-flex flex-wrap justify-end gap-x-1.5 gap-y-0.5">
        {cell.entries.map((e, i) => {
          const self = isExactSelf(e.name);
          const searched =
            normalizedQuery.length > 0 &&
            normalizeName(e.name).includes(normalizedQuery);
          const text = includeNotes && e.note ? `${e.name}(${e.note})` : e.name;
          return (
            <span
              key={`${e.name}-${i}`}
              className={
                e.isLeave
                  ? 'text-rose-700 font-semibold'
                  : self || searched
                  ? 'text-blue-700 font-bold underline decoration-blue-300 underline-offset-2'
                  : 'text-slate-800 font-medium'
              }
            >
              {text}
              {i < cell.entries.length - 1 ? ',' : ''}
            </span>
          );
        })}
      </span>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Shared Unified Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3.5 no-print">
        {/* Top Row: Month Navigation + View Mode Switcher + Admin/Print Actions */}
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Month Stepper */}
            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() =>
                  handleChangeMonth(shiftYearMonth(monthRange.yearMonth, -1))
                }
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors"
                title="이전 달"
                aria-label="이전 달"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="month"
                value={monthRange.yearMonth}
                onChange={(e) => {
                  if (e.target.value) handleChangeMonth(e.target.value);
                }}
                aria-label="조회 연도 및 월 선택"
                className="px-2 py-1 text-xs font-bold font-mono text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={() =>
                  handleChangeMonth(shiftYearMonth(monthRange.yearMonth, 1))
                }
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors"
                title="다음 달"
                aria-label="다음 달"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Registered Months Quick Select */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {availableMonths.map((ym) => {
                const active = monthRange.yearMonth === ym;
                return (
                  <button
                    key={ym}
                    type="button"
                    onClick={() => handleChangeMonth(ym)}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap tabular-nums ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {formatMonthLabel(ym)}
                  </button>
                );
              })}
            </div>

            <div className="hidden md:inline-flex items-center gap-1.5 text-xs text-slate-500 font-mono tabular-nums">
              <span>
                {monthRange.start} ~ {monthRange.end} ({monthRange.daysInMonth}일)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between xl:justify-end gap-2">
            {/* Segmented View Switcher: 캘린더 | 표(주차별) */}
            <div
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0"
              role="tablist"
              aria-label="월간 근무표 보기 방식"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'calendar'}
                onClick={() => handleSetViewMode('calendar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'calendar'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                캘린더
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'table'}
                onClick={() => handleSetViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'table'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table className="w-3.5 h-3.5" />
                표(주차별)
              </button>
            </div>

            {/* Editor & Utility Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              {isEditor && !isRegisteredMonth && (
                <button
                  type="button"
                  disabled={busyMonthOp}
                  onClick={async () => {
                    setBusyMonthOp(true);
                    try {
                      await onAddMonth(monthRange.yearMonth);
                    } finally {
                      setBusyMonthOp(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {monthRange.month}월 저장
                </button>
              )}
              {isEditor && (
                <button
                  type="button"
                  onClick={() => {
                    setNewYearMonth(suggestNextYearMonth());
                    setAddMonthModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  새 월 추가
                </button>
              )}
              {isEditor && isRegisteredMonth && availableMonths.length > 1 && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteMonth(monthRange.yearMonth)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">월 삭제</span>
                </button>
              )}
              {isEditor && hasCustomEdits && (
                <button
                  type="button"
                  onClick={onResetToOriginal}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 whitespace-nowrap"
                  title="원본 근무표로 복원"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">원본 복원</span>
                </button>
              )}
              {viewMode === 'table' && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  인쇄
                </button>
              )}
            </div>
          </div>
        </div>

        {!isRegisteredMonth && (
          <div className="px-3.5 py-2 bg-blue-50/70 border border-blue-200 rounded-lg text-xs text-blue-900">
            <strong>{monthRange.label}</strong> 근무표는 아직 등록된 인원이 없는 빈 월간 서식입니다.
            {isEditor
              ? ' 날짜나 근무 칸을 클릭해 근무자를 입력하면 자동으로 저장됩니다.'
              : ' 관리자가 근무자를 등록하면 자동으로 표시됩니다.'}
          </div>
        )}

        {/* Second Row: Personal Focus Toggle + Search + Table-Only Filters */}
        <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {normalizedViewer && (
              <button
                type="button"
                onClick={() => setOnlyMySchedule((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  onlyMySchedule
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-blue-50/70 text-blue-800 border-blue-200 hover:bg-blue-100/70'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                {onlyMySchedule
                  ? `${viewerStaffName} 근무만 보기 중`
                  : `내 근무만 보기 (${viewerStaffName})`}
              </button>
            )}

            {viewMode === 'table' && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                {DEPARTMENT_TABS.map((tab) => {
                  const active = departmentFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDepartmentFilter(tab.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            )}

            {viewMode === 'calendar' && !normalizedViewer && (
              <span className="text-xs text-slate-500">
                날짜를 선택하면 {isEditor ? '우측(하단)에서 바로 수정' : '전체 근무자를 확인'}할 수 있습니다
              </span>
            )}
          </div>

          {/* Highlight Search (Works in BOTH Calendar & Table!) */}
          <div className="relative w-full lg:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={highlightQuery}
              onChange={(e) => setHighlightQuery(e.target.value)}
              placeholder="직원 이름 강조 검색 (예: 윤웅찬)"
              aria-label="직원 이름 강조 검색"
              className="w-full pl-8 pr-8 py-1.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {highlightQuery && (
              <button
                type="button"
                onClick={() => setHighlightQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label="검색어 지우기"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Week Selector Row (Table Mode Only) */}
        {viewMode === 'table' && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSelectedWeekIndex('all')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap tabular-nums ${
                selectedWeekIndex === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {monthRange.month}월 전체 ({monthRange.shortRangeLabel})
            </button>
            {monthWeeks.map((week) => {
              const active = selectedWeekIndex === week.weekIndex;
              return (
                <button
                  key={week.weekIndex}
                  type="button"
                  onClick={() => setSelectedWeekIndex(week.weekIndex)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap tabular-nums ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {week.label}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* MODE 1: CALENDAR VIEW */}
      {viewMode === 'calendar' ? (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          {/* Calendar Grid */}
          <section className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
              {WEEKDAY_HEADERS.map((label, idx) => (
                <div
                  key={label}
                  className={`py-2.5 text-center text-xs font-bold ${
                    idx === 0
                      ? 'text-rose-700'
                      : idx === 6
                      ? 'text-blue-700'
                      : 'text-slate-600'
                  }`}
                >
                  {label}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
              {calendarCells.map((cell, idx) => {
                if (!cell) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[76px] sm:min-h-24 bg-slate-50/40"
                    />
                  );
                }

                const data = dayMap.get(cell.isoDate);
                const isToday = cell.isoDate === todayIso;
                const isSelected = cell.isoDate === effectiveFocusedDate;
                const isClosed = data?.deskRegular.isClosed ?? false;
                const hasLeave =
                  data &&
                  [
                    ...data.deskStaggeredAm.entries,
                    ...data.deskStaggeredPm.entries,
                    ...data.cleaningStaggeredAm.entries,
                    ...data.cleaningStaggeredPm.entries,
                  ].some((e) => e.isLeave);

                const focusRoles = activeFocusStaffKey
                  ? getStaffRolesForDay(data, activeFocusStaffKey)
                  : [];
                const selfRoles =
                  !activeFocusStaffKey && normalizedViewer
                    ? getStaffRolesForDay(data, normalizedViewer)
                    : [];
                const dimmedByFilter =
                  Boolean(activeFocusStaffKey) &&
                  focusRoles.length === 0 &&
                  !isClosed;

                return (
                  <button
                    key={cell.isoDate}
                    type="button"
                    onClick={() => setFocusedDate(cell.isoDate)}
                    className={`min-h-[76px] sm:min-h-24 p-1.5 sm:p-2 text-left flex flex-col justify-between transition-colors ${
                      isSelected
                        ? 'bg-blue-50/90 ring-2 ring-inset ring-blue-600'
                        : focusRoles.length > 0
                        ? 'bg-blue-50/55 hover:bg-blue-50'
                        : isClosed
                        ? 'bg-rose-50/40 hover:bg-rose-50/70'
                        : !data
                        ? 'bg-slate-50/30 hover:bg-slate-100/70'
                        : 'bg-white hover:bg-slate-50'
                    } ${dimmedByFilter ? 'opacity-45' : ''}`}
                  >
                    <div className="flex items-center justify-between w-full gap-0.5">
                      <span
                        className={`text-xs font-mono tabular-nums font-bold ${
                          cell.dow === 0
                            ? 'text-rose-700'
                            : cell.dow === 6
                            ? 'text-blue-700'
                            : data
                            ? 'text-slate-900'
                            : 'text-slate-500'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {isToday && (
                        <span className="text-[10px] font-bold text-blue-700">
                          오늘
                        </span>
                      )}
                    </div>

                    {data ? (
                      <div className="space-y-0.5 sm:space-y-1 mt-1 w-full overflow-hidden">
                        {/* Focused staff (search OR '내 근무만 보기') */}
                        {activeFocusStaffKey ? (
                          <>
                            {focusRoles.map((tag, i) => (
                              <div
                                key={`${tag.label}-${i}`}
                                className={`text-[10px] sm:text-[11px] font-bold truncate ${
                                  tag.isLeave
                                    ? 'text-rose-700'
                                    : tag.isDuty
                                    ? 'text-blue-800'
                                    : 'text-blue-700'
                                }`}
                              >
                                {tag.label}
                              </div>
                            ))}
                            {isClosed && (
                              <div className="text-[10px] sm:text-[11px] font-bold text-rose-700">
                                휴관
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            {/* Auto highlight viewer's own shift in full calendar */}
                            {selfRoles.length > 0 && (
                              <div
                                className={`text-[10px] sm:text-[11px] font-bold truncate ${
                                  selfRoles.some((r) => r.isLeave)
                                    ? 'text-rose-700'
                                    : 'text-blue-700'
                                }`}
                              >
                                나·{selfRoles.map((r) => r.label).join('/')}
                              </div>
                            )}
                            {data.duty.entries.length > 0 && (
                              <div className="text-[10px] sm:text-[11px] font-semibold text-slate-800 truncate">
                                <span className="hidden sm:inline">당직 </span>
                                {data.duty.entries.map((e) => e.name).join(',')}
                              </div>
                            )}
                            {isClosed ? (
                              <div className="text-[10px] sm:text-[11px] font-bold text-rose-700">
                                휴관
                              </div>
                            ) : (
                              data.deskRegular.entries.length > 0 && (
                                <div className="hidden sm:block text-[11px] text-slate-500 truncate">
                                  안내{' '}
                                  {data.deskRegular.entries
                                    .map((e) => e.name)
                                    .join(',')}
                                </div>
                              )
                            )}
                            {hasLeave && (
                              <div className="hidden sm:block text-[10px] font-semibold text-rose-600">
                                공가 포함
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-400 mt-1">
                        {isEditor ? '미배정' : '-'}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Selected Day Detail & Quick Editor Panel */}
          <aside className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between h-fit xl:sticky xl:top-20">
            <div className="space-y-4">
              <div className="pb-3 border-b border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500">
                    {isEditor ? '선택 일자 근무 요약 · 관리' : '선택 일자 근무 요약'}
                  </span>
                  {!isRegisteredMonth && (
                    <span className="text-[11px] font-semibold text-blue-700">
                      신규 월
                    </span>
                  )}
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 tabular-nums">
                  {formatKoreanDate(focusedSchedule.isoDate)}
                </h3>
              </div>

              <dl className="space-y-2.5 text-xs">
                {/* 당직 */}
                <div className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100">
                  <dt className="font-semibold text-slate-500 shrink-0 pt-0.5">당직</dt>
                  <dd className="flex items-center justify-end gap-2 text-right">
                    {renderInlineNames(focusedSchedule.duty)}
                    {isEditor && (
                      <button
                        type="button"
                        onClick={() =>
                          openFocusedEditor(
                            'duty',
                            '당직',
                            Array.from(
                              new Set([
                                ...roster.facilityDuty,
                                ...(roster.electricalDuty ?? []),
                              ])
                            )
                          )
                        }
                        className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded"
                        title="당직 근무자 편집"
                        aria-label="당직 근무자 편집"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </dd>
                </div>

                {/* 시민 시설(정상) */}
                <div className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100">
                  <dt className="font-semibold text-slate-500 shrink-0 pt-0.5">
                    시민 시설(정상)
                  </dt>
                  <dd className="flex items-center justify-end gap-2 text-right">
                    {renderInlineNames(focusedSchedule.facilityRegular)}
                    {isEditor && (
                      <button
                        type="button"
                        onClick={() =>
                          openFocusedEditor(
                            'facilityRegular',
                            '시민 시설(정상)',
                            Array.from(
                              new Set([
                                ...roster.facilityDuty,
                                ...(roster.electricalDuty ?? []),
                              ])
                            )
                          )
                        }
                        className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded"
                        title="시민 시설 근무자 편집"
                        aria-label="시민 시설 근무자 편집"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </dd>
                </div>

                {/* 안내데스크(시차) */}
                <div className="py-1.5 border-b border-slate-100 space-y-1.5">
                  <dt className="font-semibold text-slate-500">안내데스크(시차)</dt>
                  <dd className="space-y-1 pl-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 flex items-center gap-1.5">
                        <span className="text-slate-400">오전</span>
                        {renderInlineNames(focusedSchedule.deskStaggeredAm, true)}
                      </span>
                      {isEditor && (
                        <button
                          type="button"
                          onClick={() =>
                            openFocusedEditor(
                              'deskStaggeredAm',
                              '안내데스크(시차) 오전',
                              roster.desk
                            )
                          }
                          className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded shrink-0"
                          title="안내데스크 시차 오전 편집"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 flex items-center gap-1.5">
                        <span className="text-slate-400">오후</span>
                        {renderInlineNames(focusedSchedule.deskStaggeredPm, true)}
                      </span>
                      {isEditor && (
                        <button
                          type="button"
                          onClick={() =>
                            openFocusedEditor(
                              'deskStaggeredPm',
                              '안내데스크(시차) 오후',
                              roster.desk
                            )
                          }
                          className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded shrink-0"
                          title="안내데스크 시차 오후 편집"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </dd>
                </div>

                {/* 안내데스크(정상) */}
                <div className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100">
                  <dt className="font-semibold text-slate-500 shrink-0 pt-0.5">
                    안내데스크(정상)
                  </dt>
                  <dd className="flex items-center justify-end gap-2 text-right">
                    {renderInlineNames(focusedSchedule.deskRegular, true)}
                    {isEditor && (
                      <button
                        type="button"
                        onClick={() =>
                          openFocusedEditor(
                            'deskRegular',
                            '안내데스크(정상)',
                            roster.desk
                          )
                        }
                        className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded"
                        title="안내데스크 정상 근무자 편집"
                        aria-label="안내데스크 정상 근무자 편집"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </dd>
                </div>

                {/* 환경관리(시차) */}
                <div className="py-1.5 border-b border-slate-100 space-y-1.5">
                  <dt className="font-semibold text-slate-500">환경관리(시차)</dt>
                  <dd className="space-y-1 pl-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 flex items-center gap-1.5">
                        <span className="text-slate-400">오전</span>
                        {renderInlineNames(focusedSchedule.cleaningStaggeredAm)}
                      </span>
                      {isEditor && (
                        <button
                          type="button"
                          onClick={() =>
                            openFocusedEditor(
                              'cleaningStaggeredAm',
                              '환경관리(시차) 오전',
                              roster.cleaning
                            )
                          }
                          className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded shrink-0"
                          title="환경관리 시차 오전 편집"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 flex items-center gap-1.5">
                        <span className="text-slate-400">오후</span>
                        {renderInlineNames(focusedSchedule.cleaningStaggeredPm)}
                      </span>
                      {isEditor && (
                        <button
                          type="button"
                          onClick={() =>
                            openFocusedEditor(
                              'cleaningStaggeredPm',
                              '환경관리(시차) 오후',
                              roster.cleaning
                            )
                          }
                          className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded shrink-0"
                          title="환경관리 시차 오후 편집"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </dd>
                </div>

                {/* 환경관리(정상) */}
                <div className="flex items-start justify-between gap-3 py-1.5">
                  <dt className="font-semibold text-slate-500 shrink-0 pt-0.5">
                    환경관리(정상)
                  </dt>
                  <dd className="flex items-center justify-end gap-2 text-right">
                    {renderInlineNames(focusedSchedule.cleaningRegular)}
                    {isEditor && (
                      <button
                        type="button"
                        onClick={() =>
                          openFocusedEditor(
                            'cleaningRegular',
                            '환경관리(정상)',
                            roster.cleaning
                          )
                        }
                        className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded"
                        title="환경관리 정상 근무자 편집"
                        aria-label="환경관리 정상 근무자 편집"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => onInspectDay(focusedSchedule.isoDate)}
                className="w-full mt-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                일일 근무 현황에서 전체 보기
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </aside>
        </div>
      ) : (
        /* MODE 2: WEEKLY MATRIX TABLE VIEW */
        <div className="space-y-5">
          {visibleWeeks.map((week) => {
            const tableMinWidthClass =
              week.days.length >= 6
                ? 'min-w-[760px] sm:min-w-[980px]'
                : week.days.length >= 4
                ? 'min-w-[540px] sm:min-w-[680px]'
                : week.days.length === 3
                ? 'min-w-[410px] sm:min-w-[520px]'
                : 'min-w-full';

            const stickyRowHeaderClass =
              'w-[104px] min-w-[104px] max-w-[104px] sm:w-36 sm:min-w-[144px] sm:max-w-[144px] px-2 sm:px-3 py-2.5 text-left text-[11px] sm:text-xs font-bold text-slate-800 bg-slate-50 border-r border-slate-200 whitespace-nowrap sticky left-0 z-10 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]';

            return (
            <section
              key={week.weekIndex}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
                <h3 className="text-sm font-bold text-slate-900 tabular-nums">
                  {week.label}
                </h3>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 no-print">
                  <span className="text-xs text-slate-500">
                    {isEditor
                      ? '각 칸을 클릭하면 배정 인원·근무시간·공가를 바로 수정할 수 있습니다'
                      : '날짜를 클릭하면 일일 근무 현황으로 이동합니다'}
                  </span>
                  {week.days.length >= 3 && (
                    <span className="sm:hidden text-[11px] font-medium text-blue-600">
                      ← 좌우로 밀어 전체 보기 →
                    </span>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table
                  className={`w-full table-fixed border-collapse text-center ${tableMinWidthClass}`}
                >
                  <colgroup>
                    <col className="w-[104px] sm:w-36" />
                    {week.days.map((day) => (
                      <React.Fragment key={`${day.isoDate}-cols`}>
                        <col />
                        <col />
                      </React.Fragment>
                    ))}
                  </colgroup>
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th
                        rowSpan={2}
                        className="w-[104px] min-w-[104px] max-w-[104px] sm:w-36 sm:min-w-[144px] sm:max-w-[144px] px-2 sm:px-3 py-2.5 text-[11px] sm:text-xs font-bold text-slate-700 border-r border-slate-200 bg-slate-100 text-left sticky left-0 z-20 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]"
                      >
                        구 분 / 일자
                      </th>
                      {week.days.map((day) => {
                        const isToday = day.isoDate === todayIso;
                        const isSun = day.dayOfWeekIndex === 0;
                        const isSat = day.dayOfWeekIndex === 6;
                        return (
                          <th
                            key={day.isoDate}
                            colSpan={2}
                            className={`px-1.5 sm:px-2 py-2 border-r border-slate-200 last:border-r-0 ${
                              isToday ? 'bg-blue-50' : ''
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onInspectDay(day.isoDate)}
                              className="inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap hover:underline underline-offset-2"
                              title="이 날짜의 일일 근무 현황 보기"
                            >
                              <span
                                className={`text-xs font-bold ${
                                  isSun
                                    ? 'text-rose-700'
                                    : isSat
                                    ? 'text-blue-700'
                                    : 'text-slate-900'
                                }`}
                              >
                                {day.dayLabel}
                              </span>
                              <span className="text-[11px] sm:text-xs font-mono tabular-nums text-slate-600">
                                {day.isoDate.slice(5)}
                              </span>
                              {isToday && (
                                <span className="text-[10px] sm:text-[11px] font-bold text-blue-700">
                                  오늘
                                </span>
                              )}
                            </button>
                          </th>
                        );
                      })}
                    </tr>

                    <tr className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-semibold text-slate-500">
                      {week.days.map((day) => (
                        <React.Fragment key={`${day.isoDate}-ampm`}>
                          <th className="py-1 px-1 border-r border-slate-200/70">
                            오전
                          </th>
                          <th className="py-1 px-1 border-r border-slate-200 last:border-r-0">
                            오후
                          </th>
                        </React.Fragment>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-200 text-xs">
                    {/* Row 1: 당직 */}
                    {showRow('duty') && (
                      <tr>
                        <td className={stickyRowHeaderClass}>
                          당직
                        </td>
                        {week.days.map((day) => {
                          const hl = matchesHighlight(day.duty);
                          return (
                            <td
                              key={`${day.isoDate}-duty`}
                              colSpan={2}
                              onClick={() =>
                                isEditor &&
                                onEditCell({
                                  isoDate: day.isoDate,
                                  fieldKey: 'duty',
                                  fieldLabel: '당직',
                                  cell: day.duty,
                                  suggestedStaff: Array.from(
                                    new Set([
                                      ...roster.facilityDuty,
                                      ...(roster.electricalDuty ?? []),
                                    ])
                                  ),
                                })
                              }
                              className={`px-1.5 sm:px-2 py-2.5 border-r border-slate-200 last:border-r-0 transition-colors ${
                                isEditor ? 'cursor-pointer hover:bg-blue-50/50' : ''
                              } ${
                                hl ? 'bg-blue-50/85 ring-1 ring-inset ring-blue-300' : ''
                              }`}
                            >
                              {renderMatrixCellContent(day.duty)}
                            </td>
                          );
                        })}
                      </tr>
                    )}

                    {/* Row 2: 시민 시설(정상) */}
                    {showRow('facility') && (
                      <tr>
                        <td className={stickyRowHeaderClass}>
                          시민 시설(정상)
                        </td>
                        {week.days.map((day) => {
                          const hl = matchesHighlight(day.facilityRegular);
                          return (
                            <td
                              key={`${day.isoDate}-facility`}
                              colSpan={2}
                              onClick={() =>
                                isEditor &&
                                onEditCell({
                                  isoDate: day.isoDate,
                                  fieldKey: 'facilityRegular',
                                  fieldLabel: '시민 시설(정상)',
                                  cell: day.facilityRegular,
                                  suggestedStaff: Array.from(
                                    new Set([
                                      ...roster.facilityDuty,
                                      ...(roster.electricalDuty ?? []),
                                    ])
                                  ),
                                })
                              }
                              className={`px-1.5 sm:px-2 py-2.5 border-r border-slate-200 last:border-r-0 transition-colors ${
                                isEditor ? 'cursor-pointer hover:bg-blue-50/50' : ''
                              } ${
                                hl ? 'bg-blue-50/85 ring-1 ring-inset ring-blue-300' : ''
                              }`}
                            >
                              {renderMatrixCellContent(day.facilityRegular)}
                            </td>
                          );
                        })}
                      </tr>
                    )}

                    {/* Row 3: 안내데스크(시차) */}
                    {showRow('desk') && (
                      <tr>
                        <td className={stickyRowHeaderClass}>
                          안내데스크(시차)
                        </td>
                        {week.days.map((day) => {
                          const hlAm = matchesHighlight(day.deskStaggeredAm);
                          const hlPm = matchesHighlight(day.deskStaggeredPm);
                          return (
                            <React.Fragment key={`${day.isoDate}-desk-stag`}>
                              <td
                                onClick={() =>
                                  isEditor &&
                                  onEditCell({
                                    isoDate: day.isoDate,
                                    fieldKey: 'deskStaggeredAm',
                                    fieldLabel: '안내데스크(시차) 오전',
                                    cell: day.deskStaggeredAm,
                                    suggestedStaff: roster.desk,
                                  })
                                }
                                className={`px-1 sm:px-1.5 py-2.5 border-r border-slate-100 transition-colors align-middle ${
                                  isEditor ? 'cursor-pointer hover:bg-blue-50/50' : ''
                                } ${
                                  hlAm ? 'bg-blue-50/85 ring-1 ring-inset ring-blue-300' : ''
                                }`}
                              >
                                {renderMatrixCellContent(day.deskStaggeredAm)}
                              </td>
                              <td
                                onClick={() =>
                                  isEditor &&
                                  onEditCell({
                                    isoDate: day.isoDate,
                                    fieldKey: 'deskStaggeredPm',
                                    fieldLabel: '안내데스크(시차) 오후',
                                    cell: day.deskStaggeredPm,
                                    suggestedStaff: roster.desk,
                                  })
                                }
                                className={`px-1 sm:px-1.5 py-2.5 border-r border-slate-200 last:border-r-0 transition-colors align-middle ${
                                  isEditor ? 'cursor-pointer hover:bg-blue-50/50' : ''
                                } ${
                                  hlPm ? 'bg-blue-50/85 ring-1 ring-inset ring-blue-300' : ''
                                }`}
                              >
                                {renderMatrixCellContent(day.deskStaggeredPm)}
                              </td>
                            </React.Fragment>
                          );
                        })}
                      </tr>
                    )}

                    {/* Row 4: 안내데스크(정상) */}
                    {showRow('desk') && (
                      <tr>
                        <td className={stickyRowHeaderClass}>
                          안내데스크(정상)
                        </td>
                        {week.days.map((day) => {
                          const hl = matchesHighlight(day.deskRegular);
                          return (
                            <td
                              key={`${day.isoDate}-desk-reg`}
                              colSpan={2}
                              onClick={() =>
                                isEditor &&
                                onEditCell({
                                  isoDate: day.isoDate,
                                  fieldKey: 'deskRegular',
                                  fieldLabel: '안내데스크(정상)',
                                  cell: day.deskRegular,
                                  suggestedStaff: roster.desk,
                                })
                              }
                              className={`px-1.5 sm:px-2 py-2.5 border-r border-slate-200 last:border-r-0 transition-colors ${
                                isEditor ? 'cursor-pointer hover:bg-blue-50/50' : ''
                              } ${
                                day.deskRegular.isClosed
                                  ? 'bg-rose-50/70'
                                  : hl
                                  ? 'bg-blue-50/85 ring-1 ring-inset ring-blue-300'
                                  : ''
                              }`}
                            >
                              {renderMatrixCellContent(day.deskRegular)}
                            </td>
                          );
                        })}
                      </tr>
                    )}

                    {/* Row 5: 환경관리(시차) */}
                    {showRow('cleaning') && (
                      <tr>
                        <td className={stickyRowHeaderClass}>
                          환경관리(시차)
                        </td>
                        {week.days.map((day) => {
                          const hlAm = matchesHighlight(day.cleaningStaggeredAm);
                          const hlPm = matchesHighlight(day.cleaningStaggeredPm);
                          return (
                            <React.Fragment key={`${day.isoDate}-clean-stag`}>
                              <td
                                onClick={() =>
                                  isEditor &&
                                  onEditCell({
                                    isoDate: day.isoDate,
                                    fieldKey: 'cleaningStaggeredAm',
                                    fieldLabel: '환경관리(시차) 오전',
                                    cell: day.cleaningStaggeredAm,
                                    suggestedStaff: roster.cleaning,
                                  })
                                }
                                className={`px-1 sm:px-1.5 py-2.5 border-r border-slate-100 transition-colors align-middle ${
                                  isEditor ? 'cursor-pointer hover:bg-blue-50/50' : ''
                                } ${
                                  hlAm ? 'bg-blue-50/85 ring-1 ring-inset ring-blue-300' : ''
                                }`}
                              >
                                {renderMatrixCellContent(day.cleaningStaggeredAm)}
                              </td>
                              <td
                                onClick={() =>
                                  isEditor &&
                                  onEditCell({
                                    isoDate: day.isoDate,
                                    fieldKey: 'cleaningStaggeredPm',
                                    fieldLabel: '환경관리(시차) 오후',
                                    cell: day.cleaningStaggeredPm,
                                    suggestedStaff: roster.cleaning,
                                  })
                                }
                                className={`px-1 sm:px-1.5 py-2.5 border-r border-slate-200 last:border-r-0 transition-colors align-middle ${
                                  isEditor ? 'cursor-pointer hover:bg-blue-50/50' : ''
                                } ${
                                  hlPm ? 'bg-blue-50/85 ring-1 ring-inset ring-blue-300' : ''
                                }`}
                              >
                                {renderMatrixCellContent(day.cleaningStaggeredPm)}
                              </td>
                            </React.Fragment>
                          );
                        })}
                      </tr>
                    )}

                    {/* Row 6: 환경관리(정상) */}
                    {showRow('cleaning') && (
                      <tr>
                        <td className={stickyRowHeaderClass}>
                          환경관리(정상)
                        </td>
                        {week.days.map((day) => {
                          const hl = matchesHighlight(day.cleaningRegular);
                          return (
                            <td
                              key={`${day.isoDate}-clean-reg`}
                              colSpan={2}
                              onClick={() =>
                                isEditor &&
                                onEditCell({
                                  isoDate: day.isoDate,
                                  fieldKey: 'cleaningRegular',
                                  fieldLabel: '환경관리(정상)',
                                  cell: day.cleaningRegular,
                                  suggestedStaff: roster.cleaning,
                                })
                              }
                              className={`px-1.5 sm:px-2 py-2.5 border-r border-slate-200 last:border-r-0 transition-colors ${
                                isEditor ? 'cursor-pointer hover:bg-blue-50/50' : ''
                              } ${
                                hl ? 'bg-blue-50/85 ring-1 ring-inset ring-blue-300' : ''
                              }`}
                            >
                              {renderMatrixCellContent(day.cleaningRegular)}
                            </td>
                          );
                        })}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
            );
          })}
        </div>
      )}

      {/* Add Month Modal */}
      {addMonthModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 no-print">
          <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                새 월 근무표 추가 (1일 ~ 말일)
              </h3>
              <button
                type="button"
                onClick={() => !busyMonthOp && setAddMonthModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newYearMonth || busyMonthOp) return;
                setBusyMonthOp(true);
                try {
                  await onAddMonth(newYearMonth);
                  handleChangeMonth(newYearMonth);
                  setAddMonthModalOpen(false);
                } finally {
                  setBusyMonthOp(false);
                }
              }}
              className="p-5 space-y-4 text-xs"
            >
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  대상 월 선택 (매월 1일 ~ 말일 자동 생성)
                </label>
                <input
                  type="month"
                  required
                  value={newYearMonth}
                  onChange={(e) => setNewYearMonth(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
                {newYearMonth && (
                  <p className="text-[11px] text-slate-500 mt-2 font-mono tabular-nums">
                    생성 기간: {getMonthRange(newYearMonth).start} ~{' '}
                    {getMonthRange(newYearMonth).end} (
                    {getMonthRange(newYearMonth).daysInMonth}일간)
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={busyMonthOp}
                  onClick={() => setAddMonthModalOpen(false)}
                  className="px-3.5 py-2 font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={busyMonthOp}
                  className="px-4 py-2 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  {busyMonthOp ? '생성 중...' : '월 근무표 생성'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Month Modal */}
      {confirmDeleteMonth && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 no-print">
          <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">월 근무표 삭제 확인</h3>
              <button
                type="button"
                onClick={() => !busyMonthOp && setConfirmDeleteMonth(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2 text-xs text-slate-600 leading-relaxed">
              <p className="text-sm font-bold text-slate-900">
                {formatMonthLabel(confirmDeleteMonth)} (
                {getMonthRange(confirmDeleteMonth).start} ~{' '}
                {getMonthRange(confirmDeleteMonth).end}) 근무표를 삭제하시겠습니까?
              </p>
              <p>해당 월의 모든 근무 배정 기록이 함께 삭제됩니다.</p>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={busyMonthOp}
                onClick={() => setConfirmDeleteMonth(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                취소
              </button>
              <button
                type="button"
                disabled={busyMonthOp}
                onClick={async () => {
                  if (busyMonthOp) return;
                  setBusyMonthOp(true);
                  try {
                    await onDeleteMonth(confirmDeleteMonth);
                    setSelectedWeekIndex('all');
                    setConfirmDeleteMonth(null);
                  } finally {
                    setBusyMonthOp(false);
                  }
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 disabled:opacity-50"
              >
                {busyMonthOp ? '삭제 중...' : '삭제 확인'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
