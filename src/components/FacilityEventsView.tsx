import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  FacilityCalendarEvent,
  FacilityEventsPayload,
} from '../types/portal';
import {
  formatKoreanDate,
  formatMonthLabel,
  getMonthRange,
  shiftYearMonth,
} from '../utils/csvParser';
import { normalizeFacilityEventsPayload } from '../utils/portalCsvParsers';

interface FacilityEventsViewProps {
  data: FacilityEventsPayload;
  todayIso?: string;
  isEditor: boolean;
  onSave: (next: FacilityEventsPayload) => Promise<void>;
}

const WEEKDAY_HEADERS = ['일', '월', '화', '수', '목', '금', '토'];

const FACILITY_PRESETS = [
  '양벌테니스돔',
  '시민체육관 다목적체육관',
  '배드민턴장',
  '탁구장',
  '전 시설',
];

const FACILITY_FILTERS = ['전체 시설', ...FACILITY_PRESETS] as const;

type EventFormState = {
  id: string | null;
  isoDate: string;
  facility: string;
  title: string;
  timeRange: string;
  attendees: string;
  note: string;
  isClosed: boolean;
};

export const FacilityEventsView: React.FC<FacilityEventsViewProps> = ({
  data,
  todayIso = '2026-12-01',
  isEditor,
  onSave,
}) => {
  const normalizedData = useMemo(
    () => normalizeFacilityEventsPayload(data),
    [data]
  );

  const allEvents = useMemo(
    () =>
      [...(normalizedData.events ?? [])].sort((a, b) =>
        a.isoDate !== b.isoDate
          ? a.isoDate.localeCompare(b.isoDate)
          : a.timeRange.localeCompare(b.timeRange)
      ),
    [normalizedData.events]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const evt of allEvents) {
      if (evt.isoDate && evt.isoDate.length >= 7) {
        set.add(evt.isoDate.slice(0, 7));
      }
    }
    return Array.from(set).sort();
  }, [allEvents]);

  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    if (allEvents.some((e) => e.isoDate.startsWith('2026-12'))) return '2026-12';
    const todayYm = todayIso.slice(0, 7);
    if (allEvents.some((e) => e.isoDate.startsWith(todayYm))) return todayYm;
    return availableMonths[availableMonths.length - 1] ?? '2026-12';
  });

  const [facilityFilter, setFacilityFilter] = useState<string>('전체 시설');
  const [focusedDate, setFocusedDate] = useState<string>(() => {
    const firstDec = allEvents.find((e) => e.isoDate.startsWith('2026-12'));
    return firstDec?.isoDate ?? `${selectedMonth}-01`;
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [formState, setFormState] = useState<EventFormState>({
    id: null,
    isoDate: '2026-12-01',
    facility: '양벌테니스돔',
    title: '',
    timeRange: '',
    attendees: '',
    note: '',
    isClosed: false,
  });

  const monthRange = useMemo(
    () => getMonthRange(selectedMonth),
    [selectedMonth]
  );

  const monthEvents = useMemo(() => {
    return allEvents.filter((evt) => {
      if (!evt.isoDate.startsWith(monthRange.yearMonth)) return false;
      if (facilityFilter === '전체 시설') return true;
      return evt.facility.includes(facilityFilter) || facilityFilter.includes(evt.facility);
    });
  }, [allEvents, monthRange.yearMonth, facilityFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, FacilityCalendarEvent[]>();
    for (const evt of monthEvents) {
      const list = map.get(evt.isoDate) ?? [];
      list.push(evt);
      map.set(evt.isoDate, list);
    }
    return map;
  }, [monthEvents]);

  const calendarCells = useMemo(() => {
    const [year, month] = monthRange.yearMonth.split('-').map(Number);
    if (!year || !month) return [];
    const firstDay = new Date(year, month - 1, 1);
    const lastDay = new Date(year, month, 0);
    const startOffset = firstDay.getDay();
    const totalDays = lastDay.getDate();

    const cells: Array<{ isoDate: string; dayNum: number; dow: number } | null> =
      [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = new Date(year, month - 1, d).getDay();
      cells.push({ isoDate, dayNum: d, dow });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [monthRange.yearMonth]);

  const effectiveFocusedDate = useMemo(() => {
    if (focusedDate.startsWith(monthRange.yearMonth)) return focusedDate;
    const firstEvt = monthEvents[0];
    if (firstEvt) return firstEvt.isoDate;
    return todayIso.startsWith(monthRange.yearMonth)
      ? todayIso
      : monthRange.start;
  }, [focusedDate, monthRange.yearMonth, monthRange.start, monthEvents, todayIso]);

  const focusedDayEvents = useMemo(
    () => eventsByDate.get(effectiveFocusedDate) ?? [],
    [eventsByDate, effectiveFocusedDate]
  );

  const handleMonthChange = (ym: string) => {
    setSelectedMonth(ym);
    const firstInMonth = allEvents.find((e) => e.isoDate.startsWith(ym));
    setFocusedDate(firstInMonth?.isoDate ?? `${ym}-01`);
    setPendingDeleteId(null);
  };

  const openCreateModal = (isoDate?: string) => {
    const targetDate = isoDate ?? effectiveFocusedDate ?? monthRange.start;
    setFormState({
      id: null,
      isoDate: targetDate,
      facility:
        facilityFilter !== '전체 시설' ? facilityFilter : '양벌테니스돔',
      title: '',
      timeRange: '',
      attendees: '',
      note: '',
      isClosed: false,
    });
    setModalOpen(true);
  };

  const openEditModal = (evt: FacilityCalendarEvent) => {
    setFormState({
      id: evt.id,
      isoDate: evt.isoDate,
      facility: evt.facility || '양벌테니스돔',
      title: evt.title,
      timeRange: evt.timeRange,
      attendees: evt.attendees,
      note: evt.note,
      isClosed: Boolean(evt.isClosed),
    });
    setModalOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = formState.title.trim();
    if (!cleanTitle || !formState.isoDate || saving) return;

    setSaving(true);
    try {
      const nextItem: FacilityCalendarEvent = {
        id:
          formState.id ??
          `evt-${formState.isoDate}-${Date.now().toString(36)}`,
        isoDate: formState.isoDate,
        facility: formState.facility.trim() || '전 시설',
        title: cleanTitle,
        timeRange: formState.timeRange.trim(),
        attendees: formState.attendees.trim(),
        note: formState.note.trim(),
        isClosed: Boolean(formState.isClosed),
      };

      const nextEvents = formState.id
        ? allEvents.map((item) => (item.id === formState.id ? nextItem : item))
        : [...allEvents, nextItem];

      await onSave({
        title: normalizedData.title || '시설 행사 · 휴관 일정',
        weeks: normalizedData.weeks ?? [],
        events: nextEvents,
        ...(normalizedData.notices ? { notices: normalizedData.notices } : {}),
      });

      const savedYm = nextItem.isoDate.slice(0, 7);
      if (savedYm !== selectedMonth) {
        setSelectedMonth(savedYm);
      }
      setFocusedDate(nextItem.isoDate);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    if (saving) return;
    setSaving(true);
    try {
      const nextEvents = allEvents.filter((item) => item.id !== id);
      await onSave({
        title: normalizedData.title || '시설 행사 · 휴관 일정',
        weeks: normalizedData.weeks ?? [],
        events: nextEvents,
        ...(normalizedData.notices ? { notices: normalizedData.notices } : {}),
      });
      setPendingDeleteId(null);
    } finally {
      setSaving(false);
    }
  };

  const closedCount = monthEvents.filter((e) => e.isClosed).length;
  const eventCount = monthEvents.length - closedCount;

  return (
    <div className="space-y-6">
      {/* Header & Month / Facility Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              시설 행사 · 휴관 일정 ({monthRange.label})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              기준 기간: {monthRange.start} ~ {monthRange.end} (매월 1일~말일) ·
              행사 {eventCount}건 / 휴관 {closedCount}건
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() =>
                  handleMonthChange(shiftYearMonth(monthRange.yearMonth, -1))
                }
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors"
                title="이전 달"
                aria-label="이전 달"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="month"
                value={monthRange.yearMonth}
                onChange={(e) => {
                  if (e.target.value) handleMonthChange(e.target.value);
                }}
                aria-label="행사 조회 연도 및 월 선택"
                className="px-2 py-1 text-xs font-bold font-mono text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={() =>
                  handleMonthChange(shiftYearMonth(monthRange.yearMonth, 1))
                }
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors"
                title="다음 달"
                aria-label="다음 달"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {isEditor && (
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                행사 · 휴관 등록
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-slate-100">
          {/* Quick Month Tabs for months with events */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1 inline-flex items-center gap-1">
              <CalendarDays className="w-3.5 h-3.5" />
              등록된 월:
            </span>
            {availableMonths.map((ym) => {
              const active = monthRange.yearMonth === ym;
              return (
                <button
                  key={ym}
                  type="button"
                  onClick={() => handleMonthChange(ym)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap tabular-nums ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {formatMonthLabel(ym)}
                </button>
              );
            })}
          </div>

          {/* Facility Filter */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {FACILITY_FILTERS.map((fac) => {
              const active = facilityFilter === fac;
              return (
                <button
                  key={fac}
                  type="button"
                  onClick={() => setFacilityFilter(fac)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {fac}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Calendar + Focused Date Detail Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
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

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 border-b border-slate-200">
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="min-h-28 bg-slate-50/40"
                  />
                );
              }

              const dayEvents = eventsByDate.get(cell.isoDate) ?? [];
              const isToday = cell.isoDate === todayIso;
              const isSelected = cell.isoDate === effectiveFocusedDate;
              const hasClosed = dayEvents.some((e) => e.isClosed);

              return (
                <div
                  key={cell.isoDate}
                  onClick={() => {
                    setFocusedDate(cell.isoDate);
                    setPendingDeleteId(null);
                  }}
                  className={`min-h-28 p-1.5 sm:p-2 text-left flex flex-col gap-1.5 cursor-pointer transition-colors group ${
                    isSelected
                      ? 'bg-blue-50/70 ring-2 ring-inset ring-blue-600'
                      : hasClosed
                      ? 'bg-rose-50/35 hover:bg-rose-50/60'
                      : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-xs font-mono tabular-nums font-bold ${
                        cell.dow === 0
                          ? 'text-rose-700'
                          : cell.dow === 6
                          ? 'text-blue-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    <div className="flex items-center gap-1">
                      {isToday && (
                        <span className="text-[10px] font-bold text-blue-700">
                          오늘
                        </span>
                      )}
                      {isEditor && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFocusedDate(cell.isoDate);
                            openCreateModal(cell.isoDate);
                          }}
                          title={`${cell.dayNum}일 일정 등록`}
                          aria-label={`${cell.dayNum}일 일정 등록`}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded transition-opacity"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    {dayEvents.map((evt) => (
                      <div
                        key={evt.id}
                        className={`px-1.5 py-1 rounded border text-[11px] leading-tight space-y-0.5 ${
                          evt.isClosed
                            ? 'bg-rose-50 border-rose-200 text-rose-800'
                            : 'bg-blue-50/80 border-blue-200 text-slate-900'
                        }`}
                      >
                        <div className="font-bold truncate">
                          {evt.isClosed ? `[휴관] ${evt.title}` : evt.title}
                        </div>
                        {(evt.timeRange || evt.attendees) && (
                          <div className="text-[10px] text-slate-600 font-mono tabular-nums truncate">
                            {[evt.timeRange, evt.attendees]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                        {evt.note && (
                          <div className="text-[10px] text-slate-500 truncate">
                            기타: {evt.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Focused Day Management Panel */}
        <aside className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit sticky top-20">
          <div className="pb-3 border-b border-slate-200 flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-slate-500">선택 일자 일정 상세</div>
              <h3 className="text-lg font-bold text-slate-900 mt-0.5 tabular-nums">
                {formatKoreanDate(effectiveFocusedDate)}
              </h3>
            </div>
            {isEditor && (
              <button
                type="button"
                onClick={() => openCreateModal(effectiveFocusedDate)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                이 날짜에 등록
              </button>
            )}
          </div>

          {focusedDayEvents.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-xs text-slate-500">
                선택한 날짜에 등록된 행사 또는 휴관 일정이 없습니다.
              </p>
              {isEditor && (
                <button
                  type="button"
                  onClick={() => openCreateModal(effectiveFocusedDate)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  행사 · 휴관 추가하기
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {focusedDayEvents.map((evt) => (
                <div
                  key={evt.id}
                  className={`p-3.5 rounded-lg border space-y-2.5 ${
                    evt.isClosed
                      ? 'bg-rose-50/60 border-rose-200'
                      : 'bg-slate-50/70 border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                            evt.isClosed
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {evt.isClosed ? '휴관' : '행사 · 대회'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          {evt.facility}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 leading-snug">
                        {evt.title}
                      </h4>
                    </div>

                    {isEditor && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(evt)}
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-white rounded-md border border-transparent hover:border-slate-200"
                          title="수정"
                          aria-label="일정 수정"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDeleteId(
                              pendingDeleteId === evt.id ? null : evt.id
                            )
                          }
                          className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-white rounded-md border border-transparent hover:border-rose-200"
                          title="삭제"
                          aria-label="일정 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <dl className="grid grid-cols-1 gap-1.5 text-xs pt-2 border-t border-slate-200/70">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        시간
                      </dt>
                      <dd className="font-mono tabular-nums font-semibold text-slate-800">
                        {evt.timeRange || '-'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        참석인원
                      </dt>
                      <dd className="font-semibold text-slate-800">
                        {evt.attendees || '-'}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <dt className="text-slate-500 shrink-0">기타(비고)</dt>
                      <dd className="text-right text-slate-700">
                        {evt.note || '-'}
                      </dd>
                    </div>
                  </dl>

                  {isEditor && pendingDeleteId === evt.id && (
                    <div className="pt-2 border-t border-rose-200 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-rose-700">
                        이 일정을 삭제하시겠습니까?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setPendingDeleteId(null)}
                          className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-300 rounded"
                        >
                          취소
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDeleteEvent(evt.id)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-700 rounded hover:bg-rose-800 disabled:opacity-50"
                        >
                          삭제 확인
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* Selected Month Full Table (Matches Major Events Plan Layout) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            {monthRange.label} 주요 행사 · 휴관 일정 목록 ({monthEvents.length}건)
          </h3>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {monthRange.start} ~ {monthRange.end}
          </span>
        </div>

        {monthEvents.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {monthRange.label}에 등록된 시설 행사 또는 휴관 일정이 없습니다.
          </div>
        ) : (
          <>
            {/* Mobile Card List (avoids narrow horizontal scrolling & vertical text stacking) */}
            <div className="md:hidden divide-y divide-slate-200">
              {monthEvents.map((evt, index) => {
                const isFocused = evt.isoDate === effectiveFocusedDate;
                return (
                  <div
                    key={evt.id}
                    onClick={() => setFocusedDate(evt.isoDate)}
                    className={`p-4 space-y-2.5 cursor-pointer transition-colors ${
                      isFocused
                        ? 'bg-blue-50/70'
                        : evt.isClosed
                        ? 'bg-rose-50/40'
                        : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="text-[11px] font-mono tabular-nums font-bold text-slate-400">
                          #{index + 1}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-bold rounded shrink-0 ${
                            evt.isClosed
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {evt.isClosed ? '휴관' : '행사 · 대회'}
                        </span>
                        <span className="text-xs font-semibold text-slate-700 break-keep">
                          {evt.facility}
                        </span>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-700 whitespace-nowrap shrink-0">
                        {formatKoreanDate(evt.isoDate).replace(/^\d+년\s*/, '')}
                      </span>
                    </div>

                    <div className="text-sm font-bold text-slate-900 leading-snug break-keep">
                      {evt.title}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {evt.timeRange || '-'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {evt.attendees || '-'}
                      </span>
                    </div>

                    {evt.note && (
                      <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5 leading-relaxed break-keep">
                        <span className="font-semibold text-slate-500 mr-1.5">
                          비고
                        </span>
                        {evt.note}
                      </div>
                    )}

                    {isEditor && (
                      <div
                        className="pt-1 flex items-center justify-end gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {pendingDeleteId === evt.id ? (
                          <div className="w-full pt-2 border-t border-rose-200 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-rose-700">
                              이 일정을 삭제하시겠습니까?
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setPendingDeleteId(null)}
                                className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-300 rounded"
                              >
                                취소
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleDeleteEvent(evt.id)}
                                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-700 rounded hover:bg-rose-800 disabled:opacity-50"
                              >
                                삭제 확인
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(evt)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                            >
                              수정
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFocusedDate(evt.isoDate);
                                setPendingDeleteId(evt.id);
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100"
                            >
                              삭제
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop / Tablet Table with guaranteed generous width for 행사 내용 · 휴관 사유 */}
            <div className="hidden md:block overflow-x-auto">
              <table
                className={`w-full ${
                  isEditor ? 'min-w-[990px]' : 'min-w-[900px]'
                } border-collapse text-xs`}
              >
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="w-12 px-3 py-2.5 text-center font-bold whitespace-nowrap">
                      연번
                    </th>
                    <th className="w-36 px-3 py-2.5 text-left font-bold whitespace-nowrap">
                      구분
                    </th>
                    <th className="min-w-[240px] px-3 py-2.5 text-left font-bold whitespace-nowrap">
                      행사 내용 · 휴관 사유
                    </th>
                    <th className="w-28 px-3 py-2.5 text-center font-bold whitespace-nowrap">
                      시기
                    </th>
                    <th className="w-28 px-3 py-2.5 text-center font-bold whitespace-nowrap">
                      시간
                    </th>
                    <th className="w-20 px-3 py-2.5 text-center font-bold whitespace-nowrap">
                      참석인원
                    </th>
                    <th className="min-w-[160px] w-48 px-3 py-2.5 text-left font-bold whitespace-nowrap">
                      기타(비고)
                    </th>
                    {isEditor && (
                      <th className="w-24 px-3 py-2.5 text-center font-bold whitespace-nowrap">
                        관리
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {monthEvents.map((evt, index) => {
                    const isFocused = evt.isoDate === effectiveFocusedDate;
                    return (
                      <tr
                        key={evt.id}
                        onClick={() => setFocusedDate(evt.isoDate)}
                        className={`cursor-pointer transition-colors ${
                          isFocused
                            ? 'bg-blue-50/70'
                            : evt.isClosed
                            ? 'bg-rose-50/40 hover:bg-rose-50/70'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {index + 1}
                        </td>
                        <td className="px-3 py-3 font-semibold text-slate-800 break-keep leading-snug">
                          {evt.facility}
                        </td>
                        <td className="min-w-[240px] px-3 py-3 font-bold text-slate-900 break-keep leading-relaxed">
                          {evt.isClosed && (
                            <span className="inline-block mr-1.5 px-1.5 py-0.5 text-[10px] font-bold bg-rose-100 text-rose-800 rounded align-middle">
                              휴관
                            </span>
                          )}
                          <span>{evt.title}</span>
                        </td>
                        <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatKoreanDate(evt.isoDate).replace(/^\d+년\s*/, '')}
                        </td>
                        <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {evt.timeRange || '-'}
                        </td>
                        <td className="px-3 py-3 text-center font-medium text-slate-700 whitespace-nowrap">
                          {evt.attendees || '-'}
                        </td>
                        <td className="min-w-[160px] px-3 py-3 text-slate-600 break-keep leading-relaxed">
                          {evt.note || '-'}
                        </td>
                        {isEditor && (
                          <td
                            className="px-3 py-3 text-center whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(evt)}
                                className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                              >
                                수정
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setFocusedDate(evt.isoDate);
                                  setPendingDeleteId(evt.id);
                                }}
                                className="px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100"
                              >
                                삭제
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Add / Edit Event Modal */}
      {modalOpen && isEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {formState.id
                    ? '시설 행사 · 휴관 수정'
                    : '새 시설 행사 · 휴관 등록'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  캘린더와 월간 목록에 행사 내용, 시간, 참석인원, 기타 사항이 함께 표시됩니다.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    일자 <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formState.isoDate}
                    onChange={(e) =>
                      setFormState({ ...formState, isoDate: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    일정 유형
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() =>
                        setFormState({ ...formState, isClosed: false })
                      }
                      className={`py-1.5 font-semibold rounded-md transition-colors ${
                        !formState.isClosed
                          ? 'bg-white text-blue-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      행사 · 대회
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFormState({
                          ...formState,
                          isClosed: true,
                          title: formState.title || '정기 휴관',
                        })
                      }
                      className={`py-1.5 font-semibold rounded-md transition-colors ${
                        formState.isClosed
                          ? 'bg-white text-rose-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      휴관
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  구분 (시설명) <span className="text-rose-600">*</span>
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {FACILITY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setFormState({ ...formState, facility: preset })
                      }
                      className={`px-2.5 py-1 rounded border font-medium transition-colors ${
                        formState.facility === preset
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  value={formState.facility}
                  onChange={(e) =>
                    setFormState({ ...formState, facility: e.target.value })
                  }
                  placeholder="시설명 직접 입력"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  행사 내용 · 휴관 사유 <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formState.title}
                  onChange={(e) =>
                    setFormState({ ...formState, title: e.target.value })
                  }
                  placeholder="예: 광주시어울림테니스대회 또는 정기 휴관"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    시간
                  </label>
                  <input
                    type="text"
                    value={formState.timeRange}
                    onChange={(e) =>
                      setFormState({ ...formState, timeRange: e.target.value })
                    }
                    placeholder="예: 08:00~13:00"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    참석인원
                  </label>
                  <input
                    type="text"
                    value={formState.attendees}
                    onChange={(e) =>
                      setFormState({ ...formState, attendees: e.target.value })
                    }
                    placeholder="예: 약50명"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  기타 (비고)
                </label>
                <input
                  type="text"
                  value={formState.note}
                  onChange={(e) =>
                    setFormState({ ...formState, note: e.target.value })
                  }
                  placeholder="예: 7~12번 코트, 개회식 9:00 (주요내빈 참석)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  {saving ? '저장 중...' : formState.id ? '수정 저장' : '등록 저장'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
