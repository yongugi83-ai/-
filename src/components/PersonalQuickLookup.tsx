import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Search,
  User,
  X,
} from 'lucide-react';
import type {
  StudentWorkersPayload,
  TrainingStatusPayload,
} from '../types/portal';
import type { ParsedScheduleData } from '../types/schedule';
import { buildStaffSummaries, getMonthRange } from '../utils/csvParser';

interface PersonalQuickLookupProps {
  scheduleData: ParsedScheduleData;
  studentWorkers?: StudentWorkersPayload;
  trainingStatus: TrainingStatusPayload;
  selectedDate: string;
  viewerStaffName: string;
  loggedInStaffName: string;
  isEditor: boolean;
  onChangeViewerName: (name: string) => void;
  onSelectDate: (isoDate: string) => void;
  onOpenStaffDetail: (staffName: string) => void;
  onOpenTraining: () => void;
}

function normalizeName(raw: string): string {
  return raw.replace(/\s+/g, '').trim();
}

export const PersonalQuickLookup: React.FC<PersonalQuickLookupProps> = ({
  scheduleData,
  studentWorkers,
  trainingStatus,
  selectedDate,
  viewerStaffName,
  loggedInStaffName,
  isEditor,
  onChangeViewerName,
  onSelectDate,
  onOpenStaffDetail,
  onOpenTraining,
}) => {
  const [nameInput, setNameInput] = useState<string>(viewerStaffName);
  const [expanded, setExpanded] = useState(false);
  const [editingName, setEditingName] = useState(false);

  // Sync input when viewerStaffName updates externally (e.g. Google login auto-match)
  useEffect(() => {
    setNameInput(viewerStaffName);
    if (viewerStaffName) {
      setEditingName(false);
    }
  }, [viewerStaffName]);

  const activeMonth = selectedDate.slice(0, 7);
  const monthRange = useMemo(
    () => getMonthRange(activeMonth),
    [activeMonth]
  );

  const staffSummaries = useMemo(
    () => buildStaffSummaries(scheduleData, activeMonth, studentWorkers),
    [scheduleData, activeMonth, studentWorkers]
  );

  const allStaffNames = useMemo(() => {
    const seen = new Map<string, string>();
    staffSummaries.forEach((s) => {
      const key = normalizeName(s.name);
      if (key && !seen.has(key)) seen.set(key, s.name);
    });
    trainingStatus.staffNames.forEach((n) => {
      const key = normalizeName(n);
      if (key && !seen.has(key)) seen.set(key, n);
    });
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'ko'));
  }, [staffSummaries, trainingStatus.staffNames]);

  const trimmed = normalizeName(nameInput);

  const matchedSummary = useMemo(() => {
    if (!trimmed) return null;
    return (
      staffSummaries.find((s) => normalizeName(s.name) === trimmed) ??
      staffSummaries.find((s) => normalizeName(s.name).includes(trimmed)) ??
      null
    );
  }, [staffSummaries, trimmed]);

  const matchedTrainingName = useMemo(() => {
    if (!trimmed) return '';
    return (
      trainingStatus.staffNames.find((n) => normalizeName(n) === trimmed) ??
      trainingStatus.staffNames.find((n) =>
        normalizeName(n).includes(trimmed)
      ) ??
      ''
    );
  }, [trainingStatus.staffNames, trimmed]);

  const resolvedName = matchedSummary?.name ?? matchedTrainingName ?? '';

  const isSyncedWithLogin = Boolean(
    loggedInStaffName &&
      resolvedName &&
      normalizeName(resolvedName) === normalizeName(loggedInStaffName)
  );

  // Regular staff matched via Google login stay locked to their own profile;
  // editors and non-logged-in staff can switch/select names.
  const canSwitchName = isEditor || !loggedInStaffName;

  const todayRoles = useMemo(() => {
    if (!matchedSummary) return [];
    return matchedSummary.records.filter((r) => r.isoDate === selectedDate);
  }, [matchedSummary, selectedDate]);

  const upcomingShifts = useMemo(() => {
    if (!matchedSummary) return [];
    const upcoming = matchedSummary.records.filter(
      (r) => r.isoDate >= selectedDate
    );
    return (upcoming.length > 0 ? upcoming : matchedSummary.records).slice(0, 5);
  }, [matchedSummary, selectedDate]);

  const nextShiftAfterSelected = useMemo(() => {
    if (!matchedSummary) return null;
    return (
      matchedSummary.records.find(
        (r) => r.isoDate > selectedDate && !r.isLeave
      ) ?? null
    );
  }, [matchedSummary, selectedDate]);

  const pendingTrainings = useMemo(() => {
    if (!matchedTrainingName) return [];
    return trainingStatus.courses.filter(
      (c) => (c.statuses[matchedTrainingName] ?? '').trim() === '미수료'
    );
  }, [trainingStatus.courses, matchedTrainingName]);

  const hasTrainingProfile = Boolean(matchedTrainingName);

  const handleChangeName = (nextVal: string, closePicker = false) => {
    setNameInput(nextVal);
    const clean = normalizeName(nextVal);
    if (!clean) {
      onChangeViewerName('');
      setExpanded(false);
      return;
    }

    const exact =
      allStaffNames.find((n) => normalizeName(n) === clean) ??
      (closePicker
        ? allStaffNames.find((n) => normalizeName(n).includes(clean))
        : undefined);

    if (exact) {
      onChangeViewerName(exact);
      if (closePicker) {
        setEditingName(false);
      }
    }
  };

  const todayRoleSummaryText = useMemo(() => {
    if (todayRoles.length > 0) {
      return todayRoles
        .map((r) => {
          const slot =
            r.slotLabel !== '종일' && r.slotLabel !== '정상'
              ? ` ${r.slotLabel}`
              : '';
          const note = r.note ? `(${r.note})` : '';
          return `${r.roleLabel}${slot}${note}`;
        })
        .join(', ');
    }
    if (nextShiftAfterSelected) {
      return `휴무 · 다음 근무 ${nextShiftAfterSelected.isoDate.slice(5)}(${nextShiftAfterSelected.dayLabel})`;
    }
    return '배정 근무 없음';
  }, [todayRoles, nextShiftAfterSelected]);

  const showCompactSavedBar = Boolean(resolvedName) && !editingName;

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {showCompactSavedBar ? (
        <div className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex-1 min-w-0 min-h-[40px] flex flex-wrap items-center gap-x-2 gap-y-0.5 text-left focus:outline-none group"
            aria-expanded={expanded}
          >
            <User className="w-4 h-4 text-blue-700 shrink-0" />
            <span className="text-sm font-bold text-slate-900 whitespace-nowrap">
              {resolvedName}
            </span>
            {isSyncedWithLogin && (
              <span className="text-[11px] font-semibold text-blue-700 whitespace-nowrap">
                (내 계정)
              </span>
            )}
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="text-xs sm:text-sm font-medium text-slate-700 truncate">
              {todayRoleSummaryText}
            </span>
            {hasTrainingProfile && (
              <>
                <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    pendingTrainings.length > 0
                      ? 'text-rose-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {pendingTrainings.length > 0
                    ? `미수료 교육 ${pendingTrainings.length}건`
                    : '필수 교육 완료'}
                </span>
              </>
            )}
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {loggedInStaffName && !isSyncedWithLogin && (
              <button
                type="button"
                onClick={() => handleChangeName(loggedInStaffName, true)}
                className="hidden sm:inline-flex px-2.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap"
              >
                내 이름({loggedInStaffName})
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <span>{expanded ? '접기' : '내 일정'}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
            {canSwitchName && (
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className="px-2.5 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
              >
                변경
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <User className="w-4 h-4 text-blue-700 shrink-0" />
            <span className="text-xs sm:text-sm font-bold text-slate-900 whitespace-nowrap">
              내 근무 · 교육 바로보기
            </span>
            <span className="text-xs text-slate-400 hidden md:inline truncate">
              본인 이름을 1회 선택하면 내 근무 강조 및 필수 교육이 자동 표시됩니다
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {loggedInStaffName && (
              <button
                type="button"
                onClick={() => handleChangeName(loggedInStaffName, true)}
                className="px-2.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
              >
                내 계정 ({loggedInStaffName})
              </button>
            )}

            <div className="relative flex-1 sm:w-44 min-w-[120px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={nameInput}
                onChange={(e) => handleChangeName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && resolvedName) {
                    onChangeViewerName(resolvedName);
                    setEditingName(false);
                  }
                }}
                placeholder="본인 이름 입력"
                aria-label="내 이름 입력"
                className="w-full pl-8 pr-7 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {nameInput && (
                <button
                  type="button"
                  onClick={() => handleChangeName('')}
                  aria-label="이름 지우기"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="직원 목록에서 선택"
              value={resolvedName}
              onChange={(e) => handleChangeName(e.target.value, true)}
              className="px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">직원 선택...</option>
              {allStaffNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            {editingName && resolvedName && (
              <button
                type="button"
                onClick={() => {
                  onChangeViewerName(resolvedName);
                  setEditingName(false);
                }}
                className="px-2.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
              >
                완료
              </button>
            )}
          </div>
        </div>
      )}

      {expanded && resolvedName && (
        <div className="border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 text-xs">
          {/* Selected Day & Monthly Summary */}
          <div className="lg:col-span-4 p-4 sm:p-5 space-y-3 bg-slate-50/40">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">
                  {resolvedName}
                </span>
                {matchedSummary && (
                  <span className="text-xs text-slate-500">
                    {matchedSummary.department}
                  </span>
                )}
              </div>
              {matchedSummary && (
                <button
                  type="button"
                  onClick={() => onOpenStaffDetail(matchedSummary.name)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
                >
                  월별 통계
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200/80">
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                선택일 ({selectedDate}) 근무
              </div>
              <div className="mt-1 font-bold text-sm text-slate-900">
                {todayRoles.length > 0 ? (
                  todayRoles.map((r, i) => (
                    <span key={i} className="block">
                      {r.roleLabel}
                      {r.slotLabel !== '종일' && r.slotLabel !== '정상'
                        ? ` · ${r.slotLabel}`
                        : ''}
                      {r.note ? ` (${r.note})` : ''}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-500 font-medium">
                    배정 근무 없음 (휴무·휴관)
                  </span>
                )}
              </div>
            </div>

            {matchedSummary && (
              <div className="grid grid-cols-3 divide-x divide-slate-200 pt-2.5 border-t border-slate-200/80 text-center">
                <div className="px-2">
                  <div className="text-[11px] text-slate-500">
                    {monthRange.month}월 출근
                  </div>
                  <div className="font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {matchedSummary.totalDays}일
                  </div>
                </div>
                <div className="px-2">
                  <div className="text-[11px] text-slate-500">
                    {monthRange.month}월 당직
                  </div>
                  <div className="font-bold font-mono tabular-nums text-blue-700 mt-0.5">
                    {matchedSummary.dutyCount}회
                  </div>
                </div>
                <div className="px-2">
                  <div className="text-[11px] text-slate-500">
                    {monthRange.month}월 주말
                  </div>
                  <div className="font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {matchedSummary.weekendCount}일
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Upcoming Shifts */}
          <div className="lg:col-span-4 p-4 sm:p-5 space-y-2">
            <div className="flex items-center gap-1.5 font-bold text-slate-800">
              <CalendarCheck className="w-3.5 h-3.5 text-slate-500" />
              다가오는 근무 ({monthRange.month}월)
            </div>
            {upcomingShifts.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {upcomingShifts.map((rec, idx) => (
                  <button
                    key={`${rec.isoDate}-${idx}`}
                    type="button"
                    onClick={() => onSelectDate(rec.isoDate)}
                    className={`w-full py-2 px-1.5 flex items-center justify-between text-left hover:bg-slate-50 rounded transition-colors ${
                      rec.isoDate === selectedDate ? 'bg-blue-50/60' : ''
                    }`}
                  >
                    <span className="font-mono tabular-nums font-semibold text-slate-800">
                      {rec.isoDate.slice(5)} ({rec.dayLabel})
                    </span>
                    <span
                      className={`font-medium ${
                        rec.isLeave ? 'text-rose-700' : 'text-slate-700'
                      }`}
                    >
                      {rec.roleLabel}
                      {rec.slotLabel !== '종일' && rec.slotLabel !== '정상'
                        ? ` · ${rec.slotLabel}`
                        : ''}
                      {rec.note ? ` (${rec.note})` : ''}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-3 text-slate-400">
                표시할 근무표 일정이 없습니다.
              </div>
            )}
          </div>

          {/* Pending Trainings */}
          <div className="lg:col-span-4 p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <GraduationCap className="w-3.5 h-3.5 text-slate-500" />
                내 필수 교육 현황
              </div>
              <button
                type="button"
                onClick={onOpenTraining}
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                자세히 보기
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {!hasTrainingProfile ? (
              <div className="py-2 text-slate-500">
                필수 교육 명단에 등록된 직원이 아닙니다.
              </div>
            ) : pendingTrainings.length > 0 ? (
              <div className="divide-y divide-rose-100 max-h-40 overflow-y-auto">
                {pendingTrainings.map((c) => (
                  <div key={c.id} className="py-2">
                    <div className="font-semibold text-slate-900">
                      {c.courseName}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      기한 {c.dueDate || '상시'} · {c.institution || '기관 미기재'}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-2 font-semibold text-emerald-700">
                미수료 필수 교육이 없습니다.
              </div>
            )}
          </div>
        </div>
      )}

      {trimmed && !matchedSummary && !resolvedName && (
        <div className="px-4 sm:px-5 py-2.5 text-xs text-slate-500 border-t border-slate-100">
          &ldquo;{trimmed}&rdquo; 이름과 일치하는 직원을 찾지 못했습니다. 목록에서 선택해 주세요.
        </div>
      )}
    </section>
  );
};
