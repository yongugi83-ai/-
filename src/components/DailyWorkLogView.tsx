import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ListChecks,
  PackageMinus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type {
  DailyWorkLogRecord,
  WarehouseCatalogPayload,
  WarehouseItem,
  WarehouseTxnRecord,
  WorkLogRow,
  WorkLogTeamId,
} from '../types/portal';
import type { DaySchedule, ParsedScheduleData } from '../types/schedule';
import {
  buildRoutineRowsForDate,
  createEmptyWorkLogRows,
  DEFAULT_WORK_LOG_PHRASES,
  ensureMealRows,
  getKoreanDayOfWeek,
  isLastWednesdayOfMonth,
  WORK_LOG_TEAMS,
} from '../data/warehouseAndWorkLogData';
import {
  approveDailyWorkLog,
  createWarehouseTxn,
  fetchDailyWorkLogOnce,
  saveDailyWorkLog,
  saveWorkLogPhrases,
  subscribeDailyWorkLog,
  subscribeWorkLogPhrases,
} from '../services/opsSync';
import { WarehouseOutModal } from './WarehouseOutModal';

interface DailyWorkLogViewProps {
  scheduleData: ParsedScheduleData;
  todayIso: string;
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  warehouseCatalog: WarehouseCatalogPayload;
  warehouseTxns: WarehouseTxnRecord[];
  isEditor: boolean;
  currentUserName: string;
  allStaffNames: string[];
  onNavigateWarehouse: () => void;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(d.getDate()).padStart(2, '0')}`;
}

function guessInitialTeam(
  userName: string,
  roster: ParsedScheduleData['roster']
): WorkLogTeamId {
  if (!userName) return 'cleaning_m';
  if (roster.cleaning.includes(userName)) return 'cleaning_m';
  if (roster.desk.includes(userName)) return 'desk';
  if ((roster.electricalDuty ?? []).includes(userName)) return 'electric';
  if (roster.facilityDuty.includes(userName)) return 'facility';
  if (
    (roster.generalAdmin ?? []).includes(userName) ||
    (roster.studentWorkers ?? []).includes(userName)
  ) {
    return 'general';
  }
  return 'cleaning_m';
}

export const DailyWorkLogView: React.FC<DailyWorkLogViewProps> = ({
  scheduleData,
  todayIso,
  selectedDate,
  onSelectDate,
  warehouseCatalog,
  warehouseTxns,
  isEditor,
  currentUserName,
  allStaffNames,
  onNavigateWarehouse,
}) => {
  const [activeTeam, setActiveTeam] = useState<WorkLogTeamId>(() =>
    guessInitialTeam(currentUserName, scheduleData.roster)
  );
  const [activeDate, setActiveDate] = useState<string>(selectedDate || todayIso);

  const [dbRecord, setDbRecord] = useState<DailyWorkLogRecord | null>(null);
  const [existsInDb, setExistsInDb] = useState(false);

  const [rows, setRows] = useState<WorkLogRow[]>(() =>
    createEmptyWorkLogRows(selectedDate || todayIso)
  );
  const [supplyNote, setSupplyNote] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);
  const [copyingPrev, setCopyingPrev] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [activeRowId, setActiveRowId] = useState<string>('slot_07');
  const [customPhrases, setCustomPhrases] = useState<string[]>(
    DEFAULT_WORK_LOG_PHRASES.cleaning_m
  );
  const [phrasesExistInDb, setPhrasesExistInDb] = useState(false);
  const [newPhraseInput, setNewPhraseInput] = useState('');
  const [managePhrasesMode, setManagePhrasesMode] = useState(false);
  const [savingPhrases, setSavingPhrases] = useState(false);
  const [outModalOpen, setOutModalOpen] = useState(false);

  const teamMeta = useMemo(
    () =>
      WORK_LOG_TEAMS.find((t) => t.id === activeTeam) ?? WORK_LOG_TEAMS[0],
    [activeTeam]
  );

  const isFamilyDay = useMemo(
    () => isLastWednesdayOfMonth(activeDate),
    [activeDate]
  );
  const dowInfo = useMemo(() => getKoreanDayOfWeek(activeDate), [activeDate]);

  const scheduleDay: DaySchedule | undefined = useMemo(
    () => scheduleData.allDays.find((d) => d.isoDate === activeDate),
    [scheduleData.allDays, activeDate]
  );

  // Scheduled workers for quick 1-tap assignment
  const scheduledTeamWorkers = useMemo(() => {
    const pickNames = (cell?: DaySchedule['duty']) =>
      (cell?.entries ?? [])
        .filter((e) => !e.note || e.note.includes('당직') || e.note.includes('시차'))
        .map((e) => e.name);

    const priority: string[] = [];
    if (scheduleDay) {
      if (activeTeam === 'cleaning_m' || activeTeam === 'cleaning_f') {
        priority.push(
          ...pickNames(scheduleDay.cleaningStaggeredAm),
          ...pickNames(scheduleDay.cleaningStaggeredPm),
          ...pickNames(scheduleDay.cleaningRegular)
        );
      } else if (activeTeam === 'facility') {
        priority.push(
          ...pickNames(scheduleDay.duty),
          ...pickNames(scheduleDay.facilityRegular),
          ...scheduleData.roster.facilityDuty
        );
      } else if (activeTeam === 'electric') {
        priority.push(
          ...(scheduleData.roster.electricalDuty ?? []),
          ...pickNames(scheduleDay.duty),
          ...pickNames(scheduleDay.facilityRegular)
        );
      } else if (activeTeam === 'desk') {
        priority.push(
          ...pickNames(scheduleDay.deskStaggeredAm),
          ...pickNames(scheduleDay.deskStaggeredPm),
          ...pickNames(scheduleDay.deskRegular)
        );
      } else {
        priority.push(
          ...(scheduleData.roster.generalAdmin ?? []),
          ...(scheduleData.roster.studentWorkers ?? []),
          ...pickNames(scheduleDay.duty),
          ...pickNames(scheduleDay.facilityRegular),
          ...pickNames(scheduleDay.deskRegular)
        );
      }
    } else if (activeTeam === 'electric') {
      priority.push(...(scheduleData.roster.electricalDuty ?? []));
    } else if (activeTeam === 'facility') {
      priority.push(...scheduleData.roster.facilityDuty);
    } else if (activeTeam === 'general') {
      priority.push(
        ...(scheduleData.roster.generalAdmin ?? []),
        ...(scheduleData.roster.studentWorkers ?? [])
      );
    }
    if (currentUserName) priority.push(currentUserName);
    return Array.from(new Set(priority.filter(Boolean)));
  }, [scheduleDay, activeTeam, currentUserName, scheduleData.roster]);

  // Subscribe to selected date + team work log
  useEffect(() => {
    setDirty(false);
    const unsub = subscribeDailyWorkLog(activeDate, activeTeam, (rec, exists) => {
      setDbRecord(rec);
      setExistsInDb(exists);
      if (rec) {
        setRows(ensureMealRows(rec.rows));
        setSupplyNote(rec.supplyNote ?? '');
      } else {
        setRows(createEmptyWorkLogRows(activeDate));
        setSupplyNote('');
      }
      setDirty(false);
    });
    return () => unsub();
  }, [activeDate, activeTeam]);

  // Subscribe to customizable team quick phrases
  useEffect(() => {
    const unsub = subscribeWorkLogPhrases(activeTeam, (phrases, exists) => {
      setPhrasesExistInDb(exists);
      if (phrases && phrases.length > 0) {
        setCustomPhrases(phrases);
      } else {
        setCustomPhrases(DEFAULT_WORK_LOG_PHRASES[activeTeam]);
      }
    });
    return () => unsub();
  }, [activeTeam]);

  // Auto-linked warehouse outbound transactions for activeDate
  const daySupplyTxns = useMemo(() => {
    return warehouseTxns.filter(
      (t) => !t.cancelled && t.type === 'out' && t.date === activeDate
    );
  }, [warehouseTxns, activeDate]);

  const supplySummaryLines = useMemo(() => {
    const map = new Map<
      string,
      { itemName: string; unit: string; qty: number; places: Set<string> }
    >();
    for (const t of daySupplyTxns) {
      const key = `${t.itemName}__${t.unit}`;
      const cur = map.get(key);
      if (cur) {
        cur.qty += t.qty;
        if (t.usagePlace) cur.places.add(t.usagePlace);
      } else {
        map.set(key, {
          itemName: t.itemName,
          unit: t.unit,
          qty: t.qty,
          places: new Set(t.usagePlace ? [t.usagePlace] : []),
        });
      }
    }
    return Array.from(map.values()).map((entry) => {
      const placeStr =
        entry.places.size > 0
          ? ` (${Array.from(entry.places).join(', ')})`
          : '';
      return `${entry.itemName} : ${entry.qty}${entry.unit}${placeStr}`;
    });
  }, [daySupplyTxns]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3200);
  };

  const handleDateChange = (nextDate: string) => {
    setActiveDate(nextDate);
    onSelectDate(nextDate);
  };

  const updateRow = (id: string, patch: Partial<WorkLogRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...patch } : r))
    );
    setDirty(true);
  };

  const toggleWorkerOnRow = (rowId: string, workerName: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const exists = r.workers.includes(workerName);
        return {
          ...r,
          workers: exists
            ? r.workers.filter((w) => w !== workerName)
            : [...r.workers, workerName],
        };
      })
    );
    setDirty(true);
  };

  const handleInsertPhraseToRow = (rowId: string, phrase: string) => {
    if (!phrase) return;
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const cur = r.content.trim();
        const nextText = cur ? `${cur}\n${phrase}` : phrase;
        return {
          ...r,
          content: nextText,
          workers:
            r.workers.length === 0 && !r.isMealRow && currentUserName
              ? [currentUserName]
              : r.workers,
        };
      })
    );
    setDirty(true);
  };

  const handleApplyDayRoutine = () => {
    const preset = buildRoutineRowsForDate(activeDate, activeTeam, scheduleDay);
    setRows(preset);
    setDirty(true);
    showToast(
      isFamilyDay
        ? `${dowInfo.label}요일 + 가정의 날(1시간 단축·지연) 기본 루틴을 불러왔습니다. 저장 버튼을 눌러 확정해 주세요.`
        : `${dowInfo.label}요일 기본 루틴을 불러왔습니다. 저장 버튼을 눌러 확정해 주세요.`
    );
  };

  const handleCopyPreviousDay = async () => {
    setCopyingPrev(true);
    try {
      const prevDate = shiftIsoDate(activeDate, -1);
      const prevLog = await fetchDailyWorkLogOnce(prevDate, activeTeam);
      if (!prevLog) {
        showToast(`전날(${prevDate})에 저장된 ${teamMeta.label} 업무일지가 없습니다.`);
        return;
      }
      setRows(ensureMealRows(prevLog.rows));
      setDirty(true);
      showToast(`전날(${prevDate}) 일지 내용을 불러왔습니다. 수정 후 저장해 주세요.`);
    } finally {
      setCopyingPrev(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveDailyWorkLog({
        date: activeDate,
        teamId: activeTeam,
        title: teamMeta.printTitle,
        isFamilyDay,
        rows: ensureMealRows(rows),
        supplyNote,
        updatedByName: currentUserName || '직원',
        existsInDb,
      });
      setDirty(false);
      showToast(`${activeDate} ${teamMeta.label} 업무일지가 저장되었습니다.`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleApproval = async () => {
    if (!isEditor) return;
    setApproving(true);
    try {
      if (!existsInDb || dirty) {
        await saveDailyWorkLog({
          date: activeDate,
          teamId: activeTeam,
          title: teamMeta.printTitle,
          isFamilyDay,
          rows: ensureMealRows(rows),
          supplyNote,
          updatedByName: currentUserName || '관리자',
          existsInDb,
        });
        setDirty(false);
      }
      const alreadyApproved = Boolean(dbRecord?.approvedBy);
      await approveDailyWorkLog({
        date: activeDate,
        teamId: activeTeam,
        approvedBy: currentUserName || '관리자',
        clearApproval: alreadyApproved,
      });
      showToast(
        alreadyApproved
          ? '관리자 확인 표시를 취소했습니다.'
          : '업무일지 확인(결재)이 완료되었습니다.'
      );
    } finally {
      setApproving(false);
    }
  };

  const handleAddCustomPhrase = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPhraseInput.trim();
    if (!clean) return;
    setSavingPhrases(true);
    try {
      const next = Array.from(new Set([...customPhrases, clean])).sort((a, b) =>
        a.localeCompare(b, 'ko')
      );
      setCustomPhrases(next);
      setNewPhraseInput('');
      await saveWorkLogPhrases({
        teamId: activeTeam,
        phrases: next,
        updatedByName: currentUserName || '직원',
        existsInDb: phrasesExistInDb,
      });
      showToast('작업 목록에 새 항목이 추가되었습니다.');
    } finally {
      setSavingPhrases(false);
    }
  };

  const handleDeleteCustomPhrase = async (target: string) => {
    setSavingPhrases(true);
    try {
      const next = customPhrases.filter((p) => p !== target);
      setCustomPhrases(next);
      await saveWorkLogPhrases({
        teamId: activeTeam,
        phrases: next,
        updatedByName: currentUserName || '직원',
        existsInDb: phrasesExistInDb,
      });
    } finally {
      setSavingPhrases(false);
    }
  };

  const handleResetDefaultPhrases = async () => {
    setSavingPhrases(true);
    try {
      const defaults = DEFAULT_WORK_LOG_PHRASES[activeTeam];
      setCustomPhrases(defaults);
      await saveWorkLogPhrases({
        teamId: activeTeam,
        phrases: defaults,
        updatedByName: currentUserName || '직원',
        existsInDb: phrasesExistInDb,
      });
      showToast('기본 상용구 목록으로 복원했습니다.');
    } finally {
      setSavingPhrases(false);
    }
  };

  const handleQuickSupplyWithdraw = async (payload: {
    date: string;
    warehouseId: string;
    item: WarehouseItem;
    qty: number;
    usagePlace: string;
    teamId: string;
    note: string;
  }) => {
    await createWarehouseTxn({
      date: payload.date,
      warehouseId: payload.warehouseId,
      itemId: payload.item.id,
      itemName: payload.item.name,
      unit: payload.item.unit,
      zone: payload.item.zone,
      type: 'out',
      qty: payload.qty,
      usagePlace: payload.usagePlace,
      teamId: payload.teamId,
      staffName: currentUserName || '직원',
      note: payload.note,
    });
    showToast(
      `${payload.item.name} ${payload.qty}${payload.item.unit} 반출이 창고 재고 및 업무일지에 반영되었습니다.`
    );
  };

  const sortedPhrases = useMemo(
    () => [...customPhrases].sort((a, b) => a.localeCompare(b, 'ko')),
    [customPhrases]
  );

  return (
    <div className="space-y-4">
      {/* Screen Workspace (hidden in print) */}
      <div className="space-y-4 print:hidden">
        {/* Top Control Card */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3.5">
          {/* Row 1: Team 6-way Segmented Tabs */}
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {WORK_LOG_TEAMS.map((team) => {
                const active = activeTeam === team.id;
                return (
                  <button
                    key={team.id}
                    type="button"
                    onClick={() => setActiveTeam(team.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {team.label}
                  </button>
                );
              })}
            </div>

            {/* Date Navigation */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleDateChange(shiftIsoDate(activeDate, -1))}
                className="h-9 px-2.5 inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <ChevronLeft className="w-4 h-4" />
                이전
              </button>
              <input
                type="date"
                aria-label="업무일지 날짜"
                value={activeDate}
                onChange={(e) => e.target.value && handleDateChange(e.target.value)}
                className="h-9 px-2.5 text-xs font-mono tabular-nums font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <span className="text-xs font-bold text-slate-700 px-1 whitespace-nowrap">
                ({dowInfo.label})
              </span>
              <button
                type="button"
                onClick={() => handleDateChange(shiftIsoDate(activeDate, 1))}
                className="h-9 px-2.5 inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                다음
                <ChevronRight className="w-4 h-4" />
              </button>
              {activeDate !== todayIso && (
                <button
                  type="button"
                  onClick={() => handleDateChange(todayIso)}
                  className="h-9 px-2.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                >
                  오늘
                </button>
              )}
            </div>
          </div>

          {/* Family Day (매월 마지막주 수요일) Notice */}
          {isFamilyDay && (
            <div className="px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold">
                가정의 날 (매월 마지막주 수요일) · 오전·정상 근무자 1시간 조기 퇴근 / 오후 근무자 1시간 지연 출근 적용일입니다.
              </div>
              <span className="text-[11px] text-blue-700 font-medium">
                기본 루틴 채우기 시 가정의 날 시간이 자동 반영됩니다
              </span>
            </div>
          )}

          {/* Row 2: Title, Meta, Primary Actions */}
          <div className="pt-2.5 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {teamMeta.printTitle}
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {existsInDb
                    ? `최근 저장: ${dbRecord?.updatedByName || '직원'} (${
                        dbRecord?.updatedAtText || '저장됨'
                      })`
                    : '미작성 상태'}
                </span>
                {dbRecord?.approvedBy && (
                  <span className="text-xs font-semibold text-emerald-700">
                    · 관리자 확인 완료 ({dbRecord.approvedBy})
                  </span>
                )}
                {dirty && (
                  <span className="text-xs font-semibold text-amber-700">
                    · 저장되지 않은 변경사항 있음
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                점심 시간(12~13시)과 저녁 시간(18~19시)은 모든 일지에 항상 표시됩니다 · 시간 라벨(예: 8:30 ~ 9, 20:30)은 직접 수정할 수 있습니다.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleApplyDayRoutine}
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                요일 기본 루틴 채우기
              </button>
              <button
                type="button"
                disabled={copyingPrev}
                onClick={() => void handleCopyPreviousDay()}
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap disabled:opacity-50"
              >
                <Copy className="w-3.5 h-3.5" />
                전날 일지 복사
              </button>
              <button
                type="button"
                onClick={() => setManagePhrasesMode((v) => !v)}
                className={`h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg whitespace-nowrap border ${
                  managePhrasesMode
                    ? 'text-blue-800 bg-blue-50 border-blue-300'
                    : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                목록 항목 관리 ({sortedPhrases.length})
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                A4 인쇄 · PDF
              </button>
              {isEditor && (
                <button
                  type="button"
                  disabled={approving}
                  onClick={() => void handleToggleApproval()}
                  className={`h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg whitespace-nowrap border ${
                    dbRecord?.approvedBy
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                      : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {dbRecord?.approvedBy ? '확인 취소' : '관리자 확인'}
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? '저장 중...' : '일지 저장'}
              </button>
            </div>
          </div>

          {feedback && (
            <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              {feedback}
            </div>
          )}
        </section>

        {/* Collapsible Dropdown Item Manager (only shown when user clicks 목록 항목 관리) */}
        {managePhrasesMode && (
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <span className="font-bold text-slate-900">
                  {teamMeta.label} 작업 내용 목록 항목 관리 ({sortedPhrases.length}개 · 가나다순)
                </span>
                <span className="text-slate-500 ml-2">
                  여기에 등록된 항목이 각 시간대 작업 내용의 목록 상자에 표시됩니다.
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={savingPhrases}
                  onClick={() => void handleResetDefaultPhrases()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  기본 목록 복원
                </button>
                <button
                  type="button"
                  onClick={() => setManagePhrasesMode(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                  aria-label="목록 관리 닫기"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleAddCustomPhrase(e)}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                maxLength={200}
                value={newPhraseInput}
                onChange={(e) => setNewPhraseInput(e.target.value)}
                placeholder="목록 상자에 추가할 작업 문구를 입력하세요 (예: 옥상 배수로 점검)"
                className="flex-1 h-9 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={savingPhrases || !newPhraseInput.trim()}
                className="h-9 px-3.5 inline-flex items-center justify-center gap-1 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                목록에 추가
              </button>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-56 overflow-y-auto pt-1">
              {sortedPhrases.map((phrase) => (
                <div
                  key={phrase}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800"
                >
                  <span className="truncate" title={phrase}>
                    {phrase.replace(/\n/g, ' / ')}
                  </span>
                  <button
                    type="button"
                    disabled={savingPhrases}
                    onClick={() => void handleDeleteCustomPhrase(phrase)}
                    aria-label="항목 삭제"
                    className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Main 3-Column Hourly Work Log Table */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                  <th className="py-2.5 px-3 text-center font-bold w-[112px] sm:w-[130px] border-r border-slate-200">
                    근무 시간
                  </th>
                  <th className="py-2.5 px-3 text-left font-bold border-r border-slate-200">
                    작업 내용
                  </th>
                  <th className="py-2.5 px-3 text-left font-bold w-[170px] sm:w-[220px]">
                    근무자
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((row) => {
                  const isActiveRow = activeRowId === row.id;
                  const isMeal = Boolean(row.isMealRow);
                  return (
                    <tr
                      key={row.id}
                      onClick={() => setActiveRowId(row.id)}
                      className={`align-top transition-colors ${
                        isMeal
                          ? 'bg-amber-50/45'
                          : isActiveRow
                          ? 'bg-blue-50/35'
                          : 'bg-white hover:bg-slate-50/60'
                      }`}
                    >
                      {/* Time Label (Editable for 8:30~9, 20:30 etc.) */}
                      <td className="p-2 border-r border-slate-200 text-center">
                        <input
                          type="text"
                          aria-label="근무 시간 라벨"
                          value={row.timeLabel}
                          onChange={(e) =>
                            updateRow(row.id, { timeLabel: e.target.value })
                          }
                          className="w-full text-center font-mono tabular-nums font-semibold text-xs text-slate-800 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-white rounded px-1.5 py-1.5 focus:outline-none"
                        />
                        {isMeal && (
                          <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800">
                            <Utensils className="w-3 h-3" />
                            식사 시간
                          </div>
                        )}
                      </td>

                      {/* Work Content (Inline Excel-style Dropdown Selector + Free Textarea) */}
                      <td className="p-2 border-r border-slate-200 space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`${row.timeLabel} 작업 내용 목록 선택`}
                            value=""
                            onFocus={() => setActiveRowId(row.id)}
                            onChange={(e) => {
                              if (e.target.value) {
                                handleInsertPhraseToRow(row.id, e.target.value);
                              }
                            }}
                            className="flex-1 min-w-0 h-8 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                          >
                            <option value="">
                              + 작업 내용 목록에서 선택 (연속 추가 가능)
                            </option>
                            {sortedPhrases.map((phrase) => (
                              <option key={phrase} value={phrase}>
                                {phrase.replace(/\n/g, ' / ')}
                              </option>
                            ))}
                          </select>
                          {row.content.trim() !== '' && !isMeal && (
                            <button
                              type="button"
                              onClick={() => updateRow(row.id, { content: '' })}
                              title="이 시간대 작업 내용 비우기"
                              className="h-8 px-2 text-[11px] font-semibold text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md shrink-0"
                            >
                              비우기
                            </button>
                          )}
                        </div>
                        <textarea
                          rows={Math.max(
                            isMeal ? 1 : 2,
                            row.content.split('\n').length
                          )}
                          value={row.content}
                          onFocus={() => setActiveRowId(row.id)}
                          onChange={(e) =>
                            updateRow(row.id, { content: e.target.value })
                          }
                          placeholder={
                            isMeal
                              ? '점심 / 저녁 시간'
                              : '위 목록 상자에서 선택하거나 작업 내용을 직접 입력하세요'
                          }
                          className={`w-full text-xs leading-relaxed text-slate-900 bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded-md px-2 py-1.5 resize-y focus:outline-none ${
                            isMeal ? 'font-semibold text-amber-950' : ''
                          }`}
                        />
                      </td>

                      {/* Workers Multi-Select */}
                      <td className="p-2 space-y-1.5">
                        {/* Selected workers */}
                        <div className="flex flex-wrap gap-1 min-h-[26px]">
                          {row.workers.map((w) => (
                            <button
                              key={w}
                              type="button"
                              onClick={() => toggleWorkerOnRow(row.id, w)}
                              title="클릭하여 근무자 제거"
                              className="px-2 py-1 rounded-md text-xs font-semibold bg-slate-900 text-white hover:bg-rose-700 transition-colors whitespace-nowrap"
                            >
                              {w} ×
                            </button>
                          ))}
                        </div>

                        {/* Quick toggles for today's scheduled staff on active row */}
                        {isActiveRow && (
                          <div className="space-y-1.5 pt-1 border-t border-slate-100">
                            {scheduledTeamWorkers.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {scheduledTeamWorkers
                                  .filter((w) => !row.workers.includes(w))
                                  .map((w) => (
                                    <button
                                      key={w}
                                      type="button"
                                      onClick={() => toggleWorkerOnRow(row.id, w)}
                                      className="px-2 py-1 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 whitespace-nowrap"
                                    >
                                      + {w}
                                    </button>
                                  ))}
                              </div>
                            )}
                            <select
                              aria-label="전체 직원 중 근무자 추가"
                              value=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  toggleWorkerOnRow(row.id, e.target.value);
                                }
                              }}
                              className="w-full h-8 px-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                            >
                              <option value="">+ 다른 직원 선택...</option>
                              {allStaffNames
                                .filter((n) => !row.workers.includes(n))
                                .map((n) => (
                                  <option key={n} value={n}>
                                    {n}
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bottom Supply Usage Auto-Link Card */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {teamMeta.supplyHeading} (창고 반출 자동 연동)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                창고 재고에서 {activeDate} 날짜로 반출 등록된 물품이 자동으로 표시되며, 여기서 바로 반출 등록도 가능합니다.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setOutModalOpen(true)}
                className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <PackageMinus className="w-3.5 h-3.5" />
                오늘 사용 물품 반출 등록
              </button>
              <button
                type="button"
                onClick={onNavigateWarehouse}
                className="h-9 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
              >
                창고 재고 관리 이동
              </button>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs space-y-1">
            <div className="font-bold text-slate-800">
              {teamMeta.supplyHeading} :{' '}
              {supplySummaryLines.length === 0 && !supplyNote.trim() ? (
                <span className="font-semibold text-slate-500">없음</span>
              ) : null}
            </div>
            {supplySummaryLines.map((line) => (
              <div key={line} className="text-slate-800 font-medium tabular-nums">
                · {line}
              </div>
            ))}
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700">
              추가 수기 메모 (선택 · 인쇄 시 용품 사용 현황 하단에 함께 표기)
            </label>
            <input
              type="text"
              maxLength={400}
              value={supplyNote}
              onChange={(e) => {
                setSupplyNote(e.target.value);
                setDirty(true);
              }}
              placeholder="예: 락스(대) 개봉 잔량 1/3 확인, 특이사항 없음"
              className="w-full h-9 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </section>
      </div>

      {/* Dedicated A4 Print Form (Matches Uploaded PDF 1:1) */}
      <div className="hidden print:block text-black bg-white p-2">
        <h1 className="text-center text-2xl font-bold tracking-tight mb-4">
          {teamMeta.printTitle}
        </h1>
        <div className="flex items-end justify-between text-xs font-semibold mb-1.5">
          <span className="font-mono tabular-nums">
            {activeDate} ({dowInfo.label})
            {isFamilyDay ? ' · 가정의 날' : ''}
          </span>
          {dbRecord?.approvedBy && (
            <span>확인자: {dbRecord.approvedBy}</span>
          )}
        </div>
        <table className="w-full border-collapse border-2 border-black text-[11px]">
          <thead>
            <tr className="border-b-2 border-black">
              <th className="border-r border-black py-1.5 px-2 text-center font-bold w-[16%]">
                근무 시간
              </th>
              <th className="border-r border-black py-1.5 px-2 text-center font-bold w-[68%]">
                작업 내용
              </th>
              <th className="py-1.5 px-2 text-center font-bold w-[16%]">
                근무자
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-black">
                <td className="border-r border-black py-1.5 px-2 text-center font-mono tabular-nums align-middle whitespace-nowrap">
                  {row.timeLabel}
                </td>
                <td className="border-r border-black py-1.5 px-2.5 whitespace-pre-line leading-snug align-top">
                  {row.content}
                </td>
                <td className="py-1.5 px-2 text-center whitespace-pre-line align-middle font-medium">
                  {row.workers.join('\n')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-2.5 text-xs leading-relaxed">
          <div className="font-bold">
            {teamMeta.supplyHeading} :{' '}
            {supplySummaryLines.length === 0 && !supplyNote.trim()
              ? '없음'
              : ''}
          </div>
          {supplySummaryLines.map((line) => (
            <div key={line}>{line}</div>
          ))}
          {supplyNote.trim() && <div>{supplyNote.trim()}</div>}
        </div>
      </div>

      {/* Quick Supply Withdrawal Modal */}
      {outModalOpen && (
        <WarehouseOutModal
          catalog={warehouseCatalog}
          txns={warehouseTxns}
          defaultDate={activeDate}
          defaultTeamId={activeTeam}
          staffName={currentUserName}
          onClose={() => setOutModalOpen(false)}
          onSubmit={handleQuickSupplyWithdraw}
        />
      )}
    </div>
  );
};
