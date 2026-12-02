import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  LayoutGrid,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Table,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CourtDailyPayload,
  CourtDayRecord,
  CourtScheduleRow,
  FacilityEventsPayload,
  InstructorContact,
  MultipurposeGymSlot,
  TennisSlotCourt,
  TennisTimeBlock,
  UnpaidCourtEntry,
} from '../types/portal';
import {
  formatKoreanDate,
  getMonthRange,
  shiftIsoDate,
  shiftYearMonth,
} from '../utils/csvParser';
import {
  isValidTennisBlock,
  normalizeFacilityEventsPayload,
} from '../utils/portalCsvParsers';
import { useAuth } from '../context/AuthContext';
import {
  CourtGoogleSheetsSyncBar,
  type PendingSheetWriteRequest,
} from './CourtGoogleSheetsSyncBar';
import {
  buildSingleGymSlotPatches,
  buildSingleSportRowPatches,
  buildSingleTennisCourtPatches,
  DEFAULT_COURT_SHEET_CONFIG,
  fetchCourtDailySheet,
  SheetsApiError,
  type SheetCellPatch,
} from '../services/googleSheetsCourtSync';

interface CourtDailyViewProps {
  data: CourtDailyPayload;
  todayIso?: string;
  facilityEvents?: FacilityEventsPayload;
  isEditor: boolean;
  instructorContacts: InstructorContact[] | null;
  onSave: (next: CourtDailyPayload) => Promise<void>;
  onSaveContacts?: (next: InstructorContact[]) => Promise<void>;
}

type CourtSubTab = 'tennis' | 'badminton_tt' | 'gym_unpaid' | 'instructors';
type EditScope = 'daily' | 'master';
type TennisViewMode = 'cards' | 'matrix';
type TennisStatusFilter = 'all' | 'empty' | 'booked';
type TennisSlotKind = 'empty' | 'rental' | 'lesson' | 'event';

const WEEKDAY_SHORT = ['일', '월', '화', '수', '목', '금', '토'];

const SPORT_COURT_BADGE_STYLES = [
  'bg-blue-50 text-blue-800 border-blue-200',
  'bg-emerald-50 text-emerald-800 border-emerald-200',
  'bg-amber-50 text-amber-800 border-amber-200',
  'bg-violet-50 text-violet-800 border-violet-200',
  'bg-cyan-50 text-cyan-800 border-cyan-200',
  'bg-rose-50 text-rose-800 border-rose-200',
] as const;

function classifyTennisSlot(renterName: string): TennisSlotKind {
  const trimmed = renterName.trim();
  if (!trimmed) return 'empty';
  if (/대회|행사|정비|점검|휴관|제한|불가|폐쇄|공사/i.test(trimmed)) {
    return 'event';
  }
  if (/레슨|강습|강좌|교실|아카데미|강사|코치/i.test(trimmed)) {
    return 'lesson';
  }
  return 'rental';
}

function getTennisSlotVisual(kind: TennisSlotKind): {
  cardClass: string;
  badgeClass: string;
  tagLabel: string | null;
  tagClass: string;
  nameClass: string;
  matrixCellClass: string;
} {
  switch (kind) {
    case 'lesson':
      return {
        cardClass:
          'bg-emerald-50/65 border border-emerald-200 border-l-4 border-l-emerald-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
        badgeClass: 'bg-emerald-700 text-white',
        tagLabel: '강습',
        tagClass: 'text-emerald-800 bg-emerald-100/90',
        nameClass: 'text-emerald-950 font-bold',
        matrixCellClass: 'bg-emerald-50/75 text-emerald-950',
      };
    case 'event':
      return {
        cardClass:
          'bg-violet-50/70 border border-violet-200 border-l-4 border-l-violet-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
        badgeClass: 'bg-violet-700 text-white',
        tagLabel: '행사·제한',
        tagClass: 'text-violet-800 bg-violet-100/90',
        nameClass: 'text-violet-950 font-bold',
        matrixCellClass: 'bg-violet-50/75 text-violet-950',
      };
    case 'rental':
      return {
        cardClass:
          'bg-white border border-blue-200 border-l-4 border-l-blue-600 shadow-[0_1px_2px_rgba(15,23,42,0.05)]',
        badgeClass: 'bg-blue-700 text-white',
        tagLabel: null,
        tagClass: '',
        nameClass: 'text-slate-900 font-bold',
        matrixCellClass: 'bg-blue-50/55 text-slate-900',
      };
    default:
      return {
        cardClass: 'bg-slate-50/70 border border-dashed border-slate-300',
        badgeClass: 'bg-slate-200/90 text-slate-600',
        tagLabel: null,
        tagClass: '',
        nameClass: 'text-slate-400 font-medium',
        matrixCellClass: 'bg-slate-50/40 text-slate-300',
      };
  }
}

function getSportCourtBadgeClass(courtNo: string): string {
  const numMatch = courtNo.match(/\d+/);
  const idx = numMatch
    ? Math.max(0, parseInt(numMatch[0], 10) - 1) % SPORT_COURT_BADGE_STYLES.length
    : 0;
  return SPORT_COURT_BADGE_STYLES[idx];
}

function sortCourtLabels(labels: string[]): string[] {
  return [...labels].sort((a, b) => {
    const na = parseInt(a.match(/\d+/)?.[0] ?? '999', 10);
    const nb = parseInt(b.match(/\d+/)?.[0] ?? '999', 10);
    if (na !== nb) return na - nb;
    return a.localeCompare(b, 'ko');
  });
}

function cloneTennisBlocks(blocks: TennisTimeBlock[]): TennisTimeBlock[] {
  return blocks.map((b) => ({
    ...b,
    courts: b.courts.map((c) => ({ ...c })),
  }));
}

function getDayType(isoDate: string): 'weekday' | 'weekend' {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  const dow = dt.getDay();
  return dow === 0 || dow === 6 ? 'weekend' : 'weekday';
}

export const CourtDailyView: React.FC<CourtDailyViewProps> = ({
  data,
  todayIso = '2026-11-27',
  facilityEvents,
  isEditor,
  instructorContacts,
  onSave,
  onSaveContacts,
}) => {
  const { hasSheetsAccess, getSheetsAccessToken, clearSheetsAccessToken } =
    useAuth();
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [editScope, setEditScope] = useState<EditScope>('daily');
  const [masterDayType, setMasterDayType] = useState<'weekday' | 'weekend'>(
    () => getDayType(todayIso)
  );
  const [subTab, setSubTab] = useState<CourtSubTab>('tennis');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllPeriods, setShowAllPeriods] = useState(false);
  const [tennisViewMode, setTennisViewMode] = useState<TennisViewMode>('cards');
  const [tennisStatusFilter, setTennisStatusFilter] =
    useState<TennisStatusFilter>('all');
  const [selectedCourtNo, setSelectedCourtNo] = useState<number | 'all'>('all');
  const [badmintonCourtFilter, setBadmintonCourtFilter] = useState<string>('all');
  const [tableTennisCourtFilter, setTableTennisCourtFilter] = useState<string>('all');
  const [unpaidScope, setUnpaidScope] = useState<'day' | 'month'>('day');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [busySave, setBusySave] = useState(false);
  const [pendingSheetWrite, setPendingSheetWrite] =
    useState<PendingSheetWriteRequest | null>(null);
  const [syncAfterEdit, setSyncAfterEdit] = useState(false);
  const [sheetPrepareNotice, setSheetPrepareNotice] = useState<string | null>(
    null
  );

  // Modals
  const [editingCourt, setEditingCourt] = useState<{
    blockId: string;
    timeLabel: string;
    court: TennisSlotCourt;
  } | null>(null);

  const [editingSportRow, setEditingSportRow] = useState<{
    sport: '배드민턴' | '탁구';
    isNew: boolean;
    row: CourtScheduleRow;
  } | null>(null);

  const [editingGymSlot, setEditingGymSlot] =
    useState<MultipurposeGymSlot | null>(null);

  const [newUnpaidOpen, setNewUnpaidOpen] = useState(false);
  const [unpaidDraft, setUnpaidDraft] = useState({
    courtNo: '',
    renterName: '',
    headcount: '',
    note: '현장결제 예정',
  });

  const [newNoteInput, setNewNoteInput] = useState('');
  const [noteInputOpen, setNoteInputOpen] = useState(false);

  const selectedMonth = selectedDate.slice(0, 7);
  const monthRange = useMemo(
    () => getMonthRange(selectedMonth),
    [selectedMonth]
  );

  const selectedDayType =
    editScope === 'master' ? masterDayType : getDayType(selectedDate);
  const dailyRecords = useMemo(
    () => data.dailyRecords ?? {},
    [data.dailyRecords]
  );
  const currentRecord: CourtDayRecord | undefined =
    editScope === 'daily' ? dailyRecords[selectedDate] : undefined;

  // Normalized facility events for date alerts & calendar badges
  const normalizedEvents = useMemo(
    () =>
      facilityEvents
        ? normalizeFacilityEventsPayload(facilityEvents).events ?? []
        : [],
    [facilityEvents]
  );

  const eventsByDateMap = useMemo(() => {
    const map = new Map<
      string,
      { hasClosed: boolean; count: number; items: typeof normalizedEvents }
    >();
    for (const evt of normalizedEvents) {
      const existing = map.get(evt.isoDate) ?? {
        hasClosed: false,
        count: 0,
        items: [],
      };
      existing.count += 1;
      if (evt.isClosed) existing.hasClosed = true;
      existing.items.push(evt);
      map.set(evt.isoDate, existing);
    }
    return map;
  }, [normalizedEvents]);

  const selectedDayEvents = useMemo(
    () => eventsByDateMap.get(selectedDate)?.items ?? [],
    [eventsByDateMap, selectedDate]
  );

  // Resolve active data for current view (daily overlay OR master template)
  const activeTennisBlocks = useMemo(() => {
    const rawBlocks =
      editScope === 'daily' && currentRecord?.tennisBlocks
        ? currentRecord.tennisBlocks
        : selectedDayType === 'weekday'
        ? data.tennisWeekday
        : data.tennisWeekend;
    return rawBlocks.filter(isValidTennisBlock);
  }, [editScope, currentRecord, selectedDayType, data.tennisWeekday, data.tennisWeekend]);

  const activeBadmintonRows = useMemo(() => {
    if (editScope === 'daily' && currentRecord?.badmintonRows) {
      return currentRecord.badmintonRows;
    }
    return data.badmintonRows;
  }, [editScope, currentRecord, data.badmintonRows]);

  const activeTableTennisRows = useMemo(() => {
    if (editScope === 'daily' && currentRecord?.tableTennisRows) {
      return currentRecord.tableTennisRows;
    }
    return data.tableTennisRows;
  }, [editScope, currentRecord, data.tableTennisRows]);

  const activeMultipurposeGym = useMemo(() => {
    if (editScope === 'daily' && currentRecord?.multipurposeGym) {
      return currentRecord.multipurposeGym;
    }
    return data.multipurposeGym;
  }, [editScope, currentRecord, data.multipurposeGym]);

  const activeFacilityNotes = useMemo(() => {
    if (editScope === 'daily' && currentRecord?.facilityNotes !== undefined) {
      return currentRecord.facilityNotes;
    }
    return data.facilityNotes;
  }, [editScope, currentRecord, data.facilityNotes]);

  // Unpaid list (day vs month view)
  const dayUnpaidItems = useMemo(() => {
    const daySpecific = dailyRecords[selectedDate]?.unpaidList ?? [];
    const md = `${Number(selectedDate.slice(5, 7))}/${Number(selectedDate.slice(8, 10))}`;
    const legacyMatching = data.unpaidList
      .filter((u) => u.dateText.trim() === md)
      .map((u) => ({ ...u, _sourceDate: 'legacy' as const }));
    return [
      ...daySpecific.map((u) => ({ ...u, _sourceDate: selectedDate })),
      ...legacyMatching,
    ];
  }, [dailyRecords, selectedDate, data.unpaidList]);

  const monthUnpaidItems = useMemo(() => {
    const items: Array<UnpaidCourtEntry & { _sourceDate: string }> = [];
    const dates = Object.keys(dailyRecords)
      .filter((d) => d.startsWith(selectedMonth))
      .sort();
    for (const d of dates) {
      const list = dailyRecords[d]?.unpaidList ?? [];
      for (const u of list) {
        items.push({ ...u, _sourceDate: d });
      }
    }
    const monthNumPrefix = `${Number(selectedMonth.slice(5, 7))}/`;
    for (const u of data.unpaidList) {
      if (u.dateText.trim().startsWith(monthNumPrefix) || !u.dateText.trim()) {
        items.push({ ...u, _sourceDate: 'legacy' });
      }
    }
    return items;
  }, [dailyRecords, selectedMonth, data.unpaidList]);

  const displayedUnpaid =
    unpaidScope === 'month' ? monthUnpaidItems : dayUnpaidItems;

  // Live statistics
  const liveStats = useMemo(() => {
    let bookedCourts = 0;
    let emptyCourts = 0;
    let totalHeadcount = 0;

    for (const block of activeTennisBlocks) {
      if (block.isMaintenance) continue;
      for (const c of block.courts) {
        if (c.renterName.trim()) {
          bookedCourts += 1;
          const n = parseInt(c.headcount, 10);
          if (!Number.isNaN(n)) totalHeadcount += n;
        } else {
          emptyCourts += 1;
        }
      }
    }

    const periodLabel = selectedDayType === 'weekday' ? '평일' : '주말';
    const badmintonCount = activeBadmintonRows.filter(
      (r) => r.period === periodLabel
    ).length;
    const tableTennisCount = activeTableTennisRows.filter(
      (r) => r.period === periodLabel
    ).length;

    const monthSavedDays = Object.keys(dailyRecords).filter((d) =>
      d.startsWith(selectedMonth)
    ).length;

    return {
      bookedCourts,
      emptyCourts,
      totalHeadcount,
      badmintonCount,
      tableTennisCount,
      monthSavedDays,
      monthUnpaidCount: monthUnpaidItems.length,
    };
  }, [
    activeTennisBlocks,
    activeBadmintonRows,
    activeTableTennisRows,
    selectedDayType,
    dailyRecords,
    selectedMonth,
    monthUnpaidItems.length,
  ]);

  // Month strip days (1 ~ daysInMonth)
  const monthDaysStrip = useMemo(() => {
    const [year, month] = monthRange.yearMonth.split('-').map(Number);
    const list: Array<{
      isoDate: string;
      dayNum: number;
      dow: number;
      hasRecord: boolean;
      hasEvent: boolean;
      hasClosed: boolean;
    }> = [];
    for (let d = 1; d <= monthRange.daysInMonth; d++) {
      const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(
        d
      ).padStart(2, '0')}`;
      const dow = new Date(year, month - 1, d).getDay();
      const evtInfo = eventsByDateMap.get(isoDate);
      list.push({
        isoDate,
        dayNum: d,
        dow,
        hasRecord: Boolean(dailyRecords[isoDate]),
        hasEvent: Boolean(evtInfo && evtInfo.count > 0),
        hasClosed: Boolean(evtInfo?.hasClosed),
      });
    }
    return list;
  }, [monthRange, eventsByDateMap, dailyRecords]);

  // Save helper for daily record patch
  const saveDailyPatch = async (
    targetDate: string,
    patch: Partial<CourtDayRecord>
  ) => {
    if (!isEditor) return;
    setBusySave(true);
    try {
      const existing = dailyRecords[targetDate] ?? { isoDate: targetDate };
      const nextRecord: CourtDayRecord = {
        ...existing,
        ...patch,
        isoDate: targetDate,
        updatedAtText: new Date().toISOString().slice(0, 16).replace('T', ' '),
      };
      await onSave({
        ...data,
        dailyRecords: {
          ...dailyRecords,
          [targetDate]: nextRecord,
        },
      });
    } finally {
      setBusySave(false);
    }
  };

  // Copy from source date (e.g. yesterday or -7 days)
  const handleCopyFromDate = async (sourceIso: string) => {
    if (!isEditor || busySave) return;
    const sourceRec = dailyRecords[sourceIso];
    const sourceDayType = getDayType(sourceIso);
    const sourceTennis = sourceRec?.tennisBlocks
      ? cloneTennisBlocks(sourceRec.tennisBlocks)
      : cloneTennisBlocks(
          sourceDayType === 'weekday' ? data.tennisWeekday : data.tennisWeekend
        );

    const patch: Partial<CourtDayRecord> = {
      tennisBlocks: sourceTennis,
      copiedFromDate: sourceIso,
    };
    if (sourceRec?.badmintonRows) {
      patch.badmintonRows = sourceRec.badmintonRows.map((r) => ({ ...r }));
    }
    if (sourceRec?.tableTennisRows) {
      patch.tableTennisRows = sourceRec.tableTennisRows.map((r) => ({ ...r }));
    }
    if (sourceRec?.multipurposeGym) {
      patch.multipurposeGym = sourceRec.multipurposeGym.map((g) => ({ ...g }));
    }
    if (sourceRec?.facilityNotes) {
      patch.facilityNotes = [...sourceRec.facilityNotes];
    }

    await saveDailyPatch(selectedDate, patch);
  };

  const handleResetDateToMaster = async () => {
    if (!isEditor || busySave) return;
    setBusySave(true);
    try {
      const nextRecords = { ...dailyRecords };
      delete nextRecords[selectedDate];
      await onSave({
        ...data,
        dailyRecords: nextRecords,
      });
      setConfirmResetOpen(false);
    } finally {
      setBusySave(false);
    }
  };

  const prepareSingleSheetWrite = async (
    title: string,
    buildPatches: (matrix: string[][], resolvedSheetName: string) => SheetCellPatch[]
  ) => {
    const token = getSheetsAccessToken();
    if (!token) {
      setSheetPrepareNotice(
        '구글 시트 연결이 만료되었습니다. 상단의 Google 계정으로 시트 연결을 다시 눌러주세요.'
      );
      return;
    }
    const sheetConfig = {
      spreadsheetId:
        data.sheetSync?.spreadsheetId || DEFAULT_COURT_SHEET_CONFIG.spreadsheetId,
      sheetName:
        data.sheetSync?.sheetName || DEFAULT_COURT_SHEET_CONFIG.sheetName,
      gid: data.sheetSync?.gid ?? DEFAULT_COURT_SHEET_CONFIG.gid,
    };

    setSheetPrepareNotice('구글 시트 반영 변경 사항을 확인하는 중...');
    try {
      const fetched = await fetchCourtDailySheet(token, sheetConfig);
      const patches = buildPatches(fetched.matrix, fetched.resolvedSheetName);
      if (patches.length === 0) {
        setSheetPrepareNotice(
          '구글 시트와 내용이 동일하거나 일치하는 셀을 찾지 못해 반영을 건너뛰었습니다.'
        );
        window.setTimeout(() => setSheetPrepareNotice(null), 4000);
        return;
      }
      setSheetPrepareNotice(null);
      setPendingSheetWrite({
        title,
        spreadsheetId: sheetConfig.spreadsheetId,
        sheetName: fetched.resolvedSheetName,
        patches,
      });
    } catch (err) {
      if (err instanceof SheetsApiError && err.status === 401) {
        clearSheetsAccessToken();
        setSheetPrepareNotice(
          'Google 인증이 만료되었습니다. 상단에서 시트를 다시 연결한 뒤 반영해 주세요.'
        );
      } else {
        setSheetPrepareNotice(
          err instanceof Error
            ? `구글 시트 변경 비교 실패: ${err.message}`
            : '구글 시트 변경 비교 중 오류가 발생했습니다.'
        );
      }
    }
  };

  const handleSaveCourtEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCourt || busySave) return;

    const cleanCourt: TennisSlotCourt = {
      ...editingCourt.court,
      renterName: editingCourt.court.renterName.trim(),
      headcount: editingCourt.court.headcount.trim(),
    };
    const targetTimeLabel = editingCourt.timeLabel;
    const targetDayType = selectedDayType;
    const shouldPrepareSheet = isEditor && hasSheetsAccess && syncAfterEdit;

    const updatedBlocks = activeTennisBlocks.map((b) =>
      b.id === editingCourt.blockId
        ? {
            ...b,
            courts: b.courts.map((c) =>
              c.courtNo === cleanCourt.courtNo ? cleanCourt : c
            ),
          }
        : b
    );

    if (editScope === 'master') {
      setBusySave(true);
      try {
        const targetKey =
          masterDayType === 'weekday' ? 'tennisWeekday' : 'tennisWeekend';
        await onSave({
          ...data,
          [targetKey]: updatedBlocks,
        });
      } finally {
        setBusySave(false);
      }
    } else {
      await saveDailyPatch(selectedDate, { tennisBlocks: updatedBlocks });
    }
    setEditingCourt(null);

    if (shouldPrepareSheet) {
      void prepareSingleSheetWrite(
        `테니스 ${cleanCourt.courtNo}번 코트 (${targetTimeLabel}) 수정 반영`,
        (matrix, resolvedSheetName) =>
          buildSingleTennisCourtPatches(
            matrix,
            resolvedSheetName,
            targetDayType,
            targetTimeLabel,
            cleanCourt
          )
      );
    }
  };

  const handleSaveSportRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSportRow || busySave) return;
    const isBadminton = editingSportRow.sport === '배드민턴';
    const currentList = isBadminton ? activeBadmintonRows : activeTableTennisRows;
    const shouldPrepareSheet =
      isEditor && hasSheetsAccess && syncAfterEdit && !editingSportRow.isNew;

    const cleanRow: CourtScheduleRow = {
      ...editingSportRow.row,
      timeLabel: editingSportRow.row.timeLabel.trim(),
      courtNo: editingSportRow.row.courtNo.trim(),
      userOrClass: editingSportRow.row.userOrClass.trim(),
    };

    const nextList = editingSportRow.isNew
      ? [...currentList, cleanRow]
      : currentList.map((r) => (r.id === cleanRow.id ? cleanRow : r));

    if (editScope === 'master') {
      setBusySave(true);
      try {
        await onSave({
          ...data,
          [isBadminton ? 'badmintonRows' : 'tableTennisRows']: nextList,
        });
      } finally {
        setBusySave(false);
      }
    } else {
      await saveDailyPatch(
        selectedDate,
        isBadminton ? { badmintonRows: nextList } : { tableTennisRows: nextList }
      );
    }
    setEditingSportRow(null);

    if (shouldPrepareSheet) {
      void prepareSingleSheetWrite(
        `${cleanRow.sport} ${cleanRow.period} ${cleanRow.timeLabel} 수정 반영`,
        (matrix, resolvedSheetName) =>
          buildSingleSportRowPatches(matrix, resolvedSheetName, cleanRow)
      );
    }
  };

  const handleDeleteSportRow = async (
    sport: '배드민턴' | '탁구',
    rowId: string
  ) => {
    if (!isEditor || busySave) return;
    const isBadminton = sport === '배드민턴';
    const currentList = isBadminton ? activeBadmintonRows : activeTableTennisRows;
    const nextList = currentList.filter((r) => r.id !== rowId);

    if (editScope === 'master') {
      setBusySave(true);
      try {
        await onSave({
          ...data,
          [isBadminton ? 'badmintonRows' : 'tableTennisRows']: nextList,
        });
      } finally {
        setBusySave(false);
      }
    } else {
      await saveDailyPatch(
        selectedDate,
        isBadminton ? { badmintonRows: nextList } : { tableTennisRows: nextList }
      );
    }
  };

  const handleSaveGymSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGymSlot || busySave) return;
    const cleanSlot: MultipurposeGymSlot = {
      ...editingGymSlot,
      weekdayRental: editingGymSlot.weekdayRental.trim(),
      weekdayClass: editingGymSlot.weekdayClass.trim(),
      weekendRental: editingGymSlot.weekendRental.trim(),
    };
    const shouldPrepareSheet = isEditor && hasSheetsAccess && syncAfterEdit;

    const nextSlots = activeMultipurposeGym.map((slot) =>
      slot.id === cleanSlot.id ? cleanSlot : slot
    );

    if (editScope === 'master') {
      setBusySave(true);
      try {
        await onSave({
          ...data,
          multipurposeGym: nextSlots,
        });
      } finally {
        setBusySave(false);
      }
    } else {
      await saveDailyPatch(selectedDate, { multipurposeGym: nextSlots });
    }
    setEditingGymSlot(null);

    if (shouldPrepareSheet) {
      void prepareSingleSheetWrite(
        `다목적 체육관 ${cleanSlot.timeLabel} 수정 반영`,
        (matrix, resolvedSheetName) =>
          buildSingleGymSlotPatches(matrix, resolvedSheetName, cleanSlot)
      );
    }
  };

  const handleAddUnpaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unpaidDraft.renterName.trim() || busySave) return;
    const dateText = `${Number(selectedDate.slice(5, 7))}/${Number(
      selectedDate.slice(8, 10)
    )}`;
    const item: UnpaidCourtEntry = {
      id: `unpaid-${selectedDate}-${Date.now().toString(36)}`,
      dateText,
      courtNo: unpaidDraft.courtNo.trim(),
      renterName: unpaidDraft.renterName.trim(),
      headcount: unpaidDraft.headcount.trim(),
      note: unpaidDraft.note.trim() || '현장결제 예정',
    };
    const existingList = dailyRecords[selectedDate]?.unpaidList ?? [];
    await saveDailyPatch(selectedDate, {
      unpaidList: [item, ...existingList],
    });
    setUnpaidDraft({
      courtNo: '',
      renterName: '',
      headcount: '',
      note: '현장결제 예정',
    });
    setNewUnpaidOpen(false);
  };

  const handleDeleteUnpaid = async (id: string, sourceDate: string) => {
    if (!isEditor || busySave) return;
    if (sourceDate === 'legacy') {
      setBusySave(true);
      try {
        await onSave({
          ...data,
          unpaidList: data.unpaidList.filter((u) => u.id !== id),
        });
      } finally {
        setBusySave(false);
      }
      return;
    }
    const existingList = dailyRecords[sourceDate]?.unpaidList ?? [];
    await saveDailyPatch(sourceDate, {
      unpaidList: existingList.filter((u) => u.id !== id),
    });
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newNoteInput.trim();
    if (!clean || busySave) return;
    const nextNotes = [...activeFacilityNotes, clean];
    if (editScope === 'master') {
      setBusySave(true);
      try {
        await onSave({ ...data, facilityNotes: nextNotes });
      } finally {
        setBusySave(false);
      }
    } else {
      await saveDailyPatch(selectedDate, { facilityNotes: nextNotes });
    }
    setNewNoteInput('');
    setNoteInputOpen(false);
  };

  const handleRemoveNote = async (index: number) => {
    if (!isEditor || busySave) return;
    const nextNotes = activeFacilityNotes.filter((_, i) => i !== index);
    if (editScope === 'master') {
      setBusySave(true);
      try {
        await onSave({ ...data, facilityNotes: nextNotes });
      } finally {
        setBusySave(false);
      }
    } else {
      await saveDailyPatch(selectedDate, { facilityNotes: nextNotes });
    }
  };

  const q = searchQuery.trim();
  const activePeriodLabel = selectedDayType === 'weekday' ? '평일' : '주말';

  const tennisCourtNumbers = useMemo(() => {
    const nums = new Set<number>();
    for (const block of activeTennisBlocks) {
      if (block.isMaintenance) continue;
      for (const c of block.courts) {
        nums.add(c.courtNo);
      }
    }
    if (nums.size === 0) {
      return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    }
    return Array.from(nums).sort((a, b) => a - b);
  }, [activeTennisBlocks]);

  const badmintonCourtOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of activeBadmintonRows) {
      if (!showAllPeriods && r.period !== activePeriodLabel) continue;
      if (r.courtNo.trim()) set.add(r.courtNo.trim());
    }
    return sortCourtLabels(Array.from(set));
  }, [activeBadmintonRows, showAllPeriods, activePeriodLabel]);

  const tableTennisCourtOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of activeTableTennisRows) {
      if (!showAllPeriods && r.period !== activePeriodLabel) continue;
      if (r.courtNo.trim()) set.add(r.courtNo.trim());
    }
    return sortCourtLabels(Array.from(set));
  }, [activeTableTennisRows, showAllPeriods, activePeriodLabel]);

  const filteredBadminton = useMemo(
    () =>
      activeBadmintonRows.filter((r) => {
        if (!showAllPeriods && r.period !== activePeriodLabel) return false;
        if (
          badmintonCourtFilter !== 'all' &&
          r.courtNo.trim() !== badmintonCourtFilter
        ) {
          return false;
        }
        if (!q) return true;
        return (
          r.userOrClass.includes(q) ||
          r.timeLabel.includes(q) ||
          r.courtNo.includes(q)
        );
      }),
    [
      activeBadmintonRows,
      showAllPeriods,
      activePeriodLabel,
      badmintonCourtFilter,
      q,
    ]
  );

  const filteredTableTennis = useMemo(
    () =>
      activeTableTennisRows.filter((r) => {
        if (!showAllPeriods && r.period !== activePeriodLabel) return false;
        if (
          tableTennisCourtFilter !== 'all' &&
          r.courtNo.trim() !== tableTennisCourtFilter
        ) {
          return false;
        }
        if (!q) return true;
        return (
          r.userOrClass.includes(q) ||
          r.timeLabel.includes(q) ||
          r.courtNo.includes(q)
        );
      }),
    [
      activeTableTennisRows,
      showAllPeriods,
      activePeriodLabel,
      tableTennisCourtFilter,
      q,
    ]
  );

  const handleChangeMonth = (ym: string) => {
    if (todayIso.startsWith(ym)) {
      setSelectedDate(todayIso);
    } else {
      setSelectedDate(`${ym}-01`);
    }
    setConfirmResetOpen(false);
  };

  const handleChangeDate = (iso: string) => {
    if (!iso) return;
    setSelectedDate(iso);
    setConfirmResetOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Google Sheets Two-Way Sync Bar */}
      <CourtGoogleSheetsSyncBar
        data={data}
        isEditor={isEditor}
        editScope={editScope}
        selectedDate={selectedDate}
        selectedDayType={selectedDayType}
        activeTennisBlocks={activeTennisBlocks}
        activeBadmintonRows={activeBadmintonRows}
        activeTableTennisRows={activeTableTennisRows}
        activeMultipurposeGym={activeMultipurposeGym}
        pendingWriteRequest={pendingSheetWrite}
        onClearPendingWrite={() => setPendingSheetWrite(null)}
        onSavePayload={onSave}
        onSaveContacts={onSaveContacts}
      />

      {sheetPrepareNotice && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-xl">
          <span>{sheetPrepareNotice}</span>
          <button
            type="button"
            onClick={() => setSheetPrepareNotice(null)}
            className="p-0.5 text-amber-700 hover:text-amber-950"
            aria-label="안내 닫기"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Year/Month/Day & Scope Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          {/* Date & Month Pickers */}
          <div className="flex flex-wrap items-center gap-2.5">
            {editScope === 'daily' ? (
              <>
                <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() =>
                      handleChangeMonth(shiftYearMonth(selectedMonth, -1))
                    }
                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors"
                    title="이전 달"
                    aria-label="이전 달"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => {
                      if (e.target.value) handleChangeMonth(e.target.value);
                    }}
                    aria-label="코트 배정 조회 연도 및 월"
                    className="px-2 py-1 text-xs font-bold font-mono text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleChangeMonth(shiftYearMonth(selectedMonth, 1))
                    }
                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors"
                    title="다음 달"
                    aria-label="다음 달"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() =>
                      handleChangeDate(shiftIsoDate(selectedDate, -1))
                    }
                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors"
                    title="이전 날"
                    aria-label="이전 날"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => handleChangeDate(e.target.value)}
                    aria-label="코트 배정 조회 날짜"
                    className="px-2 py-1 text-xs font-bold font-mono text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleChangeDate(shiftIsoDate(selectedDate, 1))
                    }
                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors"
                    title="다음 날"
                    aria-label="다음 날"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {selectedDate !== todayIso && (
                  <button
                    type="button"
                    onClick={() => handleChangeDate(todayIso)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                  >
                    오늘 ({todayIso.slice(5)})
                  </button>
                )}

                <span
                  className={`px-2.5 py-1 text-xs font-bold rounded-md ${
                    selectedDayType === 'weekend'
                      ? 'bg-blue-50 text-blue-800 border border-blue-200'
                      : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {formatKoreanDate(selectedDate)} ·{' '}
                  {selectedDayType === 'weekend' ? '주말 시간표' : '평일 시간표'}
                </span>

                <span
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md ${
                    currentRecord
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-slate-50 text-slate-500 border border-slate-200'
                  }`}
                >
                  {currentRecord ? '일별 기록 저장됨' : '기본 시간표 적용 중'}
                </span>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-800">
                  기본 시간표(마스터) 편집 대상:
                </span>
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setMasterDayType('weekday')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md ${
                      masterDayType === 'weekday'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    평일 기본 시간표
                  </button>
                  <button
                    type="button"
                    onClick={() => setMasterDayType('weekend')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md ${
                      masterDayType === 'weekend'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    주말 기본 시간표
                  </button>
                </div>
                <span className="text-xs text-slate-500">
                  여기서 수정한 내용은 개별 수정이 없는 모든 날짜에 기본으로 적용됩니다.
                </span>
              </div>
            )}
          </div>

          {/* Scope Toggle (Daily vs Master Template) */}
          {isEditor && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setEditScope('daily')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    editScope === 'daily'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  일별 배정 관리
                </button>
                <button
                  type="button"
                  onClick={() => setEditScope('master')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    editScope === 'master'
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  기본 시간표(마스터) 설정
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Monthly 1일 ~ 말일 Quick Day Strip */}
        {editScope === 'daily' && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="inline-flex items-center gap-2 text-slate-600">
                <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-bold text-slate-800">
                  {monthRange.label} ({monthRange.start} ~ {monthRange.end})
                </span>
                <span className="text-slate-400">|</span>
                <span className="tabular-nums">
                  일별 저장 <strong>{liveStats.monthSavedDays}일</strong> · 월간
                  미결제 <strong>{liveStats.monthUnpaidCount}건</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" />
                  배정 기록됨
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" />
                  행사 예정
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-rose-600 inline-block" />
                  휴관
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {monthDaysStrip.map((d) => {
                const isSelected = d.isoDate === selectedDate;
                const isToday = d.isoDate === todayIso;
                return (
                  <button
                    key={d.isoDate}
                    type="button"
                    onClick={() => handleChangeDate(d.isoDate)}
                    className={`min-w-[40px] px-1.5 py-1.5 rounded-lg border text-center transition-colors shrink-0 ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : isToday
                        ? 'bg-blue-50 text-blue-900 border-blue-300'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`text-[10px] leading-none ${
                        isSelected
                          ? 'text-slate-300'
                          : d.dow === 0
                          ? 'text-rose-600'
                          : d.dow === 6
                          ? 'text-blue-600'
                          : 'text-slate-400'
                      }`}
                    >
                      {WEEKDAY_SHORT[d.dow]}
                    </div>
                    <div className="text-xs font-mono tabular-nums font-bold mt-0.5">
                      {d.dayNum}
                    </div>
                    <div className="flex items-center justify-center gap-0.5 h-2 mt-0.5">
                      {d.hasRecord && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-emerald-400' : 'bg-emerald-600'
                          }`}
                        />
                      )}
                      {d.hasClosed ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                      ) : d.hasEvent ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Daily Copy / Reset Actions + SubTabs + Search */}
        <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                [
                  'tennis',
                  `테니스 ${activePeriodLabel} (1~12코트)`,
                ],
                ['badminton_tt', '배드민턴 · 탁구'],
                ['gym_unpaid', '다목적체육관 · 미결제'],
                ['instructors', '강사 목록'],
              ] as Array<[CourtSubTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  subTab === id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isEditor && editScope === 'daily' && (
              <>
                <button
                  type="button"
                  disabled={busySave}
                  onClick={() =>
                    void handleCopyFromDate(shiftIsoDate(selectedDate, -1))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                  전일 복사
                </button>
                <button
                  type="button"
                  disabled={busySave}
                  onClick={() =>
                    void handleCopyFromDate(shiftIsoDate(selectedDate, -7))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                  지난주 같은 요일 복사
                </button>
                {currentRecord && !confirmResetOpen && (
                  <button
                    type="button"
                    disabled={busySave}
                    onClick={() => setConfirmResetOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    기본 시간표로 초기화
                  </button>
                )}
                {currentRecord && confirmResetOpen && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-rose-50 border border-rose-200 rounded-lg">
                    <span className="text-[11px] font-semibold text-rose-800">
                      이 날짜 기록을 초기화할까요?
                    </span>
                    <button
                      type="button"
                      disabled={busySave}
                      onClick={() => setConfirmResetOpen(false)}
                      className="px-2 py-0.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={busySave}
                      onClick={() => void handleResetDateToMaster()}
                      className="px-2 py-0.5 text-[11px] font-semibold text-white bg-rose-700 rounded hover:bg-rose-800"
                    >
                      확인
                    </button>
                  </div>
                )}
              </>
            )}

            <div className="relative w-full sm:w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="대관자·강좌·코트 검색"
                aria-label="코트 배정표 검색"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Facility Events / Closures Alert Banner for Selected Date */}
      {editScope === 'daily' && selectedDayEvents.length > 0 && (
        <section className="space-y-2">
          {selectedDayEvents.map((evt) => (
            <div
              key={evt.id}
              className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                evt.isClosed
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-blue-50 border-blue-200 text-blue-950'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 ${
                    evt.isClosed ? 'text-rose-600' : 'text-blue-600'
                  }`}
                />
                <div className="font-medium">
                  <strong className="mr-1.5">
                    {evt.isClosed ? '[휴관 안내]' : '[시설 행사 알림]'}
                  </strong>
                  <span className="font-bold">{evt.facility}</span> ·{' '}
                  {evt.title}
                  {evt.timeRange && (
                    <span className="ml-1.5 font-mono tabular-nums">
                      ({evt.timeRange})
                    </span>
                  )}
                  {evt.attendees && (
                    <span className="ml-1.5">· {evt.attendees}</span>
                  )}
                  {evt.note && (
                    <span className="ml-1.5 font-semibold underline decoration-dotted">
                      [{evt.note}]
                    </span>
                  )}
                </div>
              </div>
              <span className="text-[11px] font-semibold opacity-80">
                중복 대관 주의
              </span>
            </div>
          ))}
        </section>
      )}

      {/* Handover / Operational Notes Banner (Editable) */}
      {(activeFacilityNotes.length > 0 || isEditor) && (
        <section className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-950 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold">
              현장 운영 전달사항 ({editScope === 'master' ? '기본 공통' : selectedDate})
            </span>
            {isEditor && (
              <button
                type="button"
                onClick={() => setNoteInputOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100"
              >
                <Plus className="w-3 h-3" />
                전달사항 추가
              </button>
            )}
          </div>

          {activeFacilityNotes.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {activeFacilityNotes.map((note, idx) => (
                <div
                  key={`${note}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white/90 border border-amber-200 rounded-md text-xs font-medium"
                >
                  <span>{note}</span>
                  {isEditor && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveNote(idx)}
                      className="text-amber-600 hover:text-rose-700"
                      aria-label="전달사항 삭제"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-amber-800/80">
              등록된 전달사항이 없습니다. 코트 정비·결제 특이사항이 있으면 추가해 주세요.
            </p>
          )}

          {noteInputOpen && isEditor && (
            <form onSubmit={handleAddNote} className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newNoteInput}
                onChange={(e) => setNewNoteInput(e.target.value)}
                placeholder="예: 7~12번 코트 오전 대회 사용으로 일일입장 제한"
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="submit"
                disabled={busySave}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-800 rounded-lg hover:bg-amber-900 disabled:opacity-50"
              >
                등록
              </button>
            </form>
          )}
        </section>
      )}

      {/* SubTab: Tennis */}
      {subTab === 'tennis' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3">
              <div className="text-xs text-slate-500">테니스 배정 슬롯</div>
              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                {liveStats.bookedCourts}건{' '}
                <span className="text-xs font-normal text-slate-400">
                  (공실 {liveStats.emptyCourts})
                </span>
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-xs text-slate-500">테니스 총 입장 인원</div>
              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                {liveStats.totalHeadcount}명
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-xs text-slate-500">
                배드민턴 · 탁구 ({activePeriodLabel})
              </div>
              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                {liveStats.badmintonCount} / {liveStats.tableTennisCount}건
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-xs text-slate-500">
                {editScope === 'daily'
                  ? `${Number(selectedDate.slice(5, 7))}월 누적 미결제`
                  : '미결제 목록'}
              </div>
              <div className="text-lg font-bold text-rose-700 font-mono tabular-nums mt-0.5">
                {dayUnpaidItems.length}건
                <span className="text-xs font-normal text-slate-500 ml-1">
                  (월 {liveStats.monthUnpaidCount}건)
                </span>
              </div>
            </div>
          </div>

          {/* Tennis Controls: View Switcher + Status Filter + Court Number Filter + Legend */}
          <section className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {/* Card vs Matrix Switcher */}
                <div
                  className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
                  role="tablist"
                  aria-label="테니스 코트 보기 방식"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tennisViewMode === 'cards'}
                    onClick={() => setTennisViewMode('cards')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md transition-colors whitespace-nowrap ${
                      tennisViewMode === 'cards'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    시간대별 카드
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tennisViewMode === 'matrix'}
                    onClick={() => setTennisViewMode('matrix')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md transition-colors whitespace-nowrap ${
                      tennisViewMode === 'matrix'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Table className="w-3.5 h-3.5" />
                    코트별 한눈에 표
                  </button>
                </div>

                {/* Status Filter */}
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['all', '전체'],
                      ['empty', '빈 코트만'],
                      ['booked', '배정됨만'],
                    ] as Array<[TennisStatusFilter, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTennisStatusFilter(id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        tennisStatusFilter === id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Status Color Legend */}
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" />
                  일반 대관
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                  강습 · 레슨
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2.5 h-2.5 rounded-sm bg-violet-600 inline-block" />
                  행사 · 제한
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2.5 h-2.5 rounded-sm border border-dashed border-slate-400 bg-slate-100 inline-block" />
                  빈 코트(공실)
                </span>
              </div>
            </div>

            {/* Quick Court Number Filter Bar (실내 하드코트 1~12코트) */}
            <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-500 mr-1 whitespace-nowrap">
                실내 하드코트
              </span>
              <button
                type="button"
                onClick={() => setSelectedCourtNo('all')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                  selectedCourtNo === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                전체(1~12)
              </button>
              {tennisCourtNumbers.map((courtNo) => {
                const active = selectedCourtNo === courtNo;
                return (
                  <button
                    key={courtNo}
                    type="button"
                    onClick={() =>
                      setSelectedCourtNo((prev) =>
                        prev === courtNo ? 'all' : courtNo
                      )
                    }
                    className={`min-w-[34px] px-2 py-1 text-xs font-mono tabular-nums font-bold rounded-md border transition-colors ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300'
                    }`}
                  >
                    {courtNo}
                  </button>
                );
              })}
            </div>
          </section>

          {tennisViewMode === 'cards' ? (
            /* VIEW MODE A: TIME-BLOCK INDEPENDENT COURT CARDS */
            <div className="space-y-4">
              {activeTennisBlocks.map((block) => {
                if (block.isMaintenance) {
                  return (
                    <div
                      key={block.id}
                      className="bg-slate-100 border border-slate-200 rounded-xl px-5 py-3 flex items-center justify-between text-xs"
                    >
                      <span className="font-mono tabular-nums font-bold text-slate-800">
                        {block.timeLabel}
                      </span>
                      <span className="font-semibold text-slate-600">
                        코트 환경 정비 시간 (이용 제한)
                      </span>
                    </div>
                  );
                }

                const filteredCourts = block.courts.filter((c) => {
                  if (
                    selectedCourtNo !== 'all' &&
                    c.courtNo !== selectedCourtNo
                  ) {
                    return false;
                  }
                  const hasRenter = Boolean(c.renterName.trim());
                  if (tennisStatusFilter === 'empty' && hasRenter) return false;
                  if (tennisStatusFilter === 'booked' && !hasRenter) return false;
                  if (q) {
                    return (
                      c.renterName.includes(q) ||
                      String(c.courtNo).includes(q) ||
                      `${c.courtNo}코트`.includes(q)
                    );
                  }
                  return true;
                });

                if (
                  (q ||
                    selectedCourtNo !== 'all' ||
                    tennisStatusFilter !== 'all') &&
                  filteredCourts.length === 0
                ) {
                  return null;
                }

                const blockBooked = block.courts.filter((c) =>
                  c.renterName.trim()
                ).length;
                const blockEmpty = block.courts.length - blockBooked;
                const blockHeads = block.courts.reduce((acc, c) => {
                  const n = parseInt(c.headcount, 10);
                  return acc + (Number.isNaN(n) ? 0 : n);
                }, 0);

                const firstHalfCourts = filteredCourts.filter(
                  (c) => c.courtNo <= 6
                );
                const secondHalfCourts = filteredCourts.filter(
                  (c) => c.courtNo >= 7
                );
                const showZoneSplit =
                  selectedCourtNo === 'all' &&
                  firstHalfCourts.length > 0 &&
                  secondHalfCourts.length > 0;

                const renderCourtCard = (court: TennisSlotCourt) => {
                  const kind = classifyTennisSlot(court.renterName);
                  const visual = getTennisSlotVisual(kind);
                  const isEmpty = kind === 'empty';
                  return (
                    <button
                      key={court.courtNo}
                      type="button"
                      disabled={!isEditor}
                      onClick={() =>
                        isEditor &&
                        setEditingCourt({
                          blockId: block.id,
                          timeLabel: block.timeLabel,
                          court: { ...court },
                        })
                      }
                      className={`rounded-lg p-2.5 sm:p-3 text-left transition-all min-h-[84px] flex flex-col justify-between ${
                        visual.cardClass
                      } ${
                        isEditor
                          ? 'hover:ring-2 hover:ring-blue-400 hover:-translate-y-[1px] cursor-pointer'
                          : 'cursor-default'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 w-full">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-bold ${visual.badgeClass}`}
                        >
                          {court.courtNo}코트
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {visual.tagLabel && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${visual.tagClass}`}
                            >
                              {visual.tagLabel}
                            </span>
                          )}
                          {court.headcount && (
                            <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-600">
                              {court.headcount}명
                            </span>
                          )}
                        </div>
                      </div>
                      <div
                        className={`text-xs mt-2 truncate ${visual.nameClass}`}
                        title={court.renterName || '비어있음'}
                      >
                        {isEmpty ? '빈 코트' : court.renterName}
                      </div>
                    </button>
                  );
                };

                return (
                  <section
                    key={block.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                  >
                    <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                          {block.timeLabel}
                        </span>
                        <span className="text-xs text-slate-600 font-mono tabular-nums">
                          배정 <strong>{blockBooked}</strong>면 · 입장{' '}
                          <strong>{blockHeads}</strong>명
                        </span>
                        <span className="text-xs text-blue-700 font-semibold font-mono tabular-nums">
                          빈 코트 {blockEmpty}면
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">
                        {isEditor
                          ? editScope === 'master'
                            ? '기본 시간표 코트 수정'
                            : `${selectedDate} 코트 클릭 시 배정·수정`
                          : '실내 하드코트 1~12번 배정 현황'}
                      </span>
                    </div>

                    {showZoneSplit ? (
                      <div className="p-3 sm:p-4 space-y-4">
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">
                              실내 하드코트 · 1~6코트
                            </span>
                            <div className="h-px flex-1 bg-slate-200/80" />
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                            {firstHalfCourts.map(renderCourtCard)}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">
                              실내 하드코트 · 7~12코트
                            </span>
                            <div className="h-px flex-1 bg-slate-200/80" />
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                            {secondHalfCourts.map(renderCourtCard)}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 sm:p-4">
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                          {filteredCourts.map(renderCourtCard)}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            /* VIEW MODE B: COURT x TIME MATRIX TABLE (한눈에 표) */
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    실내 하드코트 시간 × 코트 한눈에 보기
                  </h3>
                  <span className="text-xs text-slate-500">
                    {isEditor
                      ? '셀을 클릭해 바로 배정·수정할 수 있습니다'
                      : '특정 코트의 하루 전체 배정을 세로로 한눈에 비교하세요'}
                  </span>
                </div>
                {selectedCourtNo === 'all' && (
                  <span className="lg:hidden text-[11px] font-medium text-blue-600">
                    ← 좌우로 밀어 1~12코트 보기 →
                  </span>
                )}
              </div>

              <div className="overflow-x-auto">
                {(() => {
                  const visibleCourtNums =
                    selectedCourtNo === 'all'
                      ? tennisCourtNumbers
                      : tennisCourtNumbers.filter((n) => n === selectedCourtNo);

                  return (
                    <table
                      className={`w-full table-fixed border-collapse text-center text-xs ${
                        visibleCourtNums.length >= 8
                          ? 'min-w-[1060px]'
                          : visibleCourtNums.length >= 4
                          ? 'min-w-[600px]'
                          : 'min-w-full'
                      }`}
                    >
                      <colgroup>
                        <col className="w-[106px] sm:w-[124px]" />
                        {visibleCourtNums.map((n) => (
                          <col key={`mcol-${n}`} />
                        ))}
                      </colgroup>
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="w-[106px] sm:w-[124px] px-2.5 py-2.5 text-left text-[11px] sm:text-xs font-bold text-slate-700 bg-slate-100 border-r border-slate-200 sticky left-0 z-20 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">
                            시간 / 코트
                          </th>
                          {visibleCourtNums.map((courtNo) => (
                            <th
                              key={`mth-${courtNo}`}
                              className={`py-2 px-1.5 font-mono tabular-nums font-bold text-slate-800 border-r border-slate-200 last:border-r-0 ${
                                courtNo === 6 && selectedCourtNo === 'all'
                                  ? 'border-r-2 border-r-slate-300'
                                  : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedCourtNo((prev) =>
                                    prev === courtNo ? 'all' : courtNo
                                  )
                                }
                                title="클릭하면 이 코트만 집중 보기"
                                className="inline-flex items-center justify-center px-2 py-0.5 rounded bg-slate-200/80 hover:bg-blue-700 hover:text-white text-[11px] transition-colors whitespace-nowrap"
                              >
                                {courtNo}코트
                              </button>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {activeTennisBlocks.map((block) => {
                          if (block.isMaintenance) {
                            return (
                              <tr key={block.id} className="bg-slate-100/90">
                                <td className="px-2.5 py-2.5 text-left font-mono tabular-nums text-[11px] font-bold text-slate-700 bg-slate-100 border-r border-slate-200 sticky left-0 z-10 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">
                                  {block.timeLabel}
                                </td>
                                <td
                                  colSpan={visibleCourtNums.length}
                                  className="py-2.5 px-3 text-center text-xs font-semibold text-slate-600"
                                >
                                  코트 환경 정비 시간 (이용 제한)
                                </td>
                              </tr>
                            );
                          }

                          const courtMap = new Map<number, TennisSlotCourt>();
                          for (const c of block.courts) {
                            courtMap.set(c.courtNo, c);
                          }

                          return (
                            <tr key={block.id}>
                              <td className="px-2.5 py-2.5 text-left font-mono tabular-nums text-[11px] font-bold text-slate-800 bg-slate-50 border-r border-slate-200 sticky left-0 z-10 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">
                                {block.timeLabel}
                              </td>
                              {visibleCourtNums.map((courtNo) => {
                                const court = courtMap.get(courtNo) ?? {
                                  courtNo,
                                  renterName: '',
                                  headcount: '',
                                };
                                const kind = classifyTennisSlot(court.renterName);
                                const visual = getTennisSlotVisual(kind);
                                const isEmpty = kind === 'empty';
                                const matchSearch =
                                  q.length > 0 &&
                                  (court.renterName.includes(q) ||
                                    String(court.courtNo).includes(q) ||
                                    `${court.courtNo}코트`.includes(q));
                                const dimmedByStatus =
                                  (tennisStatusFilter === 'empty' && !isEmpty) ||
                                  (tennisStatusFilter === 'booked' && isEmpty) ||
                                  (q.length > 0 && !matchSearch);

                                return (
                                  <td
                                    key={`${block.id}-${courtNo}`}
                                    onClick={() =>
                                      isEditor &&
                                      setEditingCourt({
                                        blockId: block.id,
                                        timeLabel: block.timeLabel,
                                        court: { ...court },
                                      })
                                    }
                                    className={`px-1.5 py-2 border-r border-slate-200 last:border-r-0 align-middle transition-colors ${
                                      courtNo === 6 && selectedCourtNo === 'all'
                                        ? 'border-r-2 border-r-slate-300'
                                        : ''
                                    } ${visual.matrixCellClass} ${
                                      isEditor
                                        ? 'cursor-pointer hover:ring-2 hover:ring-inset hover:ring-blue-500'
                                        : ''
                                    } ${
                                      matchSearch
                                        ? 'ring-2 ring-inset ring-blue-600'
                                        : ''
                                    } ${dimmedByStatus ? 'opacity-25' : ''}`}
                                  >
                                    {isEmpty ? (
                                      <span className="text-[11px] text-slate-300">
                                        -
                                      </span>
                                    ) : (
                                      <div className="space-y-0.5">
                                        <div
                                          className="text-[11px] font-bold truncate"
                                          title={court.renterName}
                                        >
                                          {court.renterName}
                                        </div>
                                        {court.headcount && (
                                          <div className="text-[10px] font-mono tabular-nums text-slate-500">
                                            {court.headcount}명
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  );
                })()}
              </div>
            </section>
          )}
        </div>
      )}

      {/* SubTab: Badminton & Table Tennis */}
      {subTab === 'badminton_tt' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
            <span className="text-slate-600">
              현재 <strong>{activePeriodLabel}</strong> 배정 기준으로 표시 중입니다.
            </span>
            <button
              type="button"
              onClick={() => setShowAllPeriods((v) => !v)}
              className="px-3 py-1 font-semibold text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200"
            >
              {showAllPeriods ? `${activePeriodLabel}만 보기` : '평일 · 주말 전체 보기'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Badminton */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    배드민턴장 코트 배정 ({showAllPeriods ? '전체' : activePeriodLabel})
                  </h3>
                  {isEditor && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingSportRow({
                          sport: '배드민턴',
                          isNew: true,
                          row: {
                            id: `bd-custom-${Date.now().toString(36)}`,
                            sport: '배드민턴',
                            period: activePeriodLabel,
                            timeLabel: '',
                            courtNo: '',
                            userOrClass: '',
                            rentalName: '',
                          },
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      배정 추가
                    </button>
                  )}
                </div>

                {badmintonCourtOptions.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setBadmintonCourtFilter('all')}
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors ${
                        badmintonCourtFilter === 'all'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      전체 코트
                    </button>
                    {badmintonCourtOptions.map((cNo) => {
                      const active = badmintonCourtFilter === cNo;
                      return (
                        <button
                          key={`bd-flt-${cNo}`}
                          type="button"
                          onClick={() =>
                            setBadmintonCourtFilter((prev) =>
                              prev === cNo ? 'all' : cNo
                            )
                          }
                          className={`px-2 py-0.5 text-[11px] font-mono tabular-nums font-bold rounded border transition-colors ${
                            active
                              ? 'bg-blue-700 text-white border-blue-700'
                              : `${getSportCourtBadgeClass(cNo)} hover:opacity-80`
                          }`}
                        >
                          {cNo}번
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3">구분</th>
                      <th className="py-2.5 px-3">시간</th>
                      <th className="py-2.5 px-3">코트</th>
                      <th className="py-2.5 px-3">이용자 · 강좌</th>
                      {isEditor && <th className="py-2.5 px-3 text-center">관리</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80">
                    {filteredBadminton.map((row) => (
                      <tr
                        key={row.id}
                        className="odd:bg-white even:bg-slate-50/55 hover:bg-blue-50/40 transition-colors"
                      >
                        <td className="py-2.5 px-3 font-semibold text-slate-700 whitespace-nowrap">
                          {row.period}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {row.timeLabel}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded border font-mono tabular-nums font-bold text-[11px] ${getSportCourtBadgeClass(
                              row.courtNo
                            )}`}
                          >
                            {row.courtNo}번
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-900 font-medium">
                          {row.userOrClass}
                        </td>
                        {isEditor && (
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingSportRow({
                                    sport: '배드민턴',
                                    isNew: false,
                                    row: { ...row },
                                  })
                                }
                                className="p-1 text-slate-400 hover:text-blue-700"
                                aria-label="수정"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDeleteSportRow('배드민턴', row.id)
                                }
                                className="p-1 text-slate-400 hover:text-rose-700"
                                aria-label="삭제"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Table Tennis */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    탁구장 테이블 배정 ({showAllPeriods ? '전체' : activePeriodLabel})
                  </h3>
                  {isEditor && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingSportRow({
                          sport: '탁구',
                          isNew: true,
                          row: {
                            id: `tt-custom-${Date.now().toString(36)}`,
                            sport: '탁구',
                            period: activePeriodLabel,
                            timeLabel: '',
                            courtNo: '',
                            userOrClass: '',
                            rentalName: '',
                          },
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      배정 추가
                    </button>
                  )}
                </div>

                {tableTennisCourtOptions.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTableTennisCourtFilter('all')}
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors ${
                        tableTennisCourtFilter === 'all'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      전체 테이블
                    </button>
                    {tableTennisCourtOptions.map((cNo) => {
                      const active = tableTennisCourtFilter === cNo;
                      return (
                        <button
                          key={`tt-flt-${cNo}`}
                          type="button"
                          onClick={() =>
                            setTableTennisCourtFilter((prev) =>
                              prev === cNo ? 'all' : cNo
                            )
                          }
                          className={`px-2 py-0.5 text-[11px] font-mono tabular-nums font-bold rounded border transition-colors ${
                            active
                              ? 'bg-blue-700 text-white border-blue-700'
                              : `${getSportCourtBadgeClass(cNo)} hover:opacity-80`
                          }`}
                        >
                          {cNo}번
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3">구분</th>
                      <th className="py-2.5 px-3">시간</th>
                      <th className="py-2.5 px-3">테이블</th>
                      <th className="py-2.5 px-3">강습 · 이용자</th>
                      {isEditor && <th className="py-2.5 px-3 text-center">관리</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80">
                    {filteredTableTennis.map((row) => (
                      <tr
                        key={row.id}
                        className="odd:bg-white even:bg-slate-50/55 hover:bg-blue-50/40 transition-colors"
                      >
                        <td className="py-2.5 px-3 font-semibold text-slate-700 whitespace-nowrap">
                          {row.period}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {row.timeLabel}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded border font-mono tabular-nums font-bold text-[11px] ${getSportCourtBadgeClass(
                              row.courtNo
                            )}`}
                          >
                            {row.courtNo}번
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-900 font-medium whitespace-pre-line">
                          {row.userOrClass}
                        </td>
                        {isEditor && (
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingSportRow({
                                    sport: '탁구',
                                    isNew: false,
                                    row: { ...row },
                                  })
                                }
                                className="p-1 text-slate-400 hover:text-blue-700"
                                aria-label="수정"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDeleteSportRow('탁구', row.id)
                                }
                                className="p-1 text-slate-400 hover:text-rose-700"
                                aria-label="삭제"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* SubTab: Multipurpose Gym & Unpaid */}
      {subTab === 'gym_unpaid' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                다목적 체육관 시간별 배정표
              </h3>
              {isEditor && (
                <span className="text-xs text-slate-500">
                  수정 버튼을 눌러 {editScope === 'master' ? '기본표' : selectedDate} 일정을 변경할 수 있습니다
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">시간</th>
                    <th className="py-2.5 px-4">평일 대관</th>
                    <th className="py-2.5 px-4">평일 강좌</th>
                    <th className="py-2.5 px-4">주말 대관</th>
                    {isEditor && <th className="py-2.5 px-3 text-center">수정</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeMultipurposeGym.map((slot) => (
                    <tr key={slot.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                        {slot.timeLabel}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">
                        {slot.weekdayRental || '-'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800 whitespace-pre-line">
                        {slot.weekdayClass || '-'}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-blue-800">
                        {slot.weekendRental || '-'}
                      </td>
                      {isEditor && (
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => setEditingGymSlot({ ...slot })}
                            className="p-1 text-slate-400 hover:text-blue-700"
                            aria-label="체육관 슬롯 수정"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden h-fit">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  미결제 &amp; 현장 결제
                </h3>
                {isEditor && (
                  <button
                    type="button"
                    onClick={() => setNewUnpaidOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    추가
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg text-[11px]">
                <button
                  type="button"
                  onClick={() => setUnpaidScope('day')}
                  className={`py-1 font-semibold rounded-md ${
                    unpaidScope === 'day'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  선택 일자 ({dayUnpaidItems.length}건)
                </button>
                <button
                  type="button"
                  onClick={() => setUnpaidScope('month')}
                  className={`py-1 font-semibold rounded-md ${
                    unpaidScope === 'month'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  {Number(selectedMonth.slice(5, 7))}월 전체 (
                  {monthUnpaidItems.length}건)
                </button>
              </div>
            </div>

            {newUnpaidOpen && isEditor && (
              <form
                onSubmit={handleAddUnpaid}
                className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-2.5 text-xs"
              >
                <div className="text-[11px] font-semibold text-slate-600 font-mono">
                  등록 일자: {selectedDate}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="코트 (예: 3)"
                    value={unpaidDraft.courtNo}
                    onChange={(e) =>
                      setUnpaidDraft({ ...unpaidDraft, courtNo: e.target.value })
                    }
                    className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                  />
                  <input
                    type="text"
                    placeholder="인원수"
                    value={unpaidDraft.headcount}
                    onChange={(e) =>
                      setUnpaidDraft({
                        ...unpaidDraft,
                        headcount: e.target.value,
                      })
                    }
                    className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                  />
                </div>
                <input
                  type="text"
                  placeholder="대관자명"
                  value={unpaidDraft.renterName}
                  onChange={(e) =>
                    setUnpaidDraft({
                      ...unpaidDraft,
                      renterName: e.target.value,
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                  required
                />
                <input
                  type="text"
                  placeholder="비고 (예: 현장결제 예정)"
                  value={unpaidDraft.note}
                  onChange={(e) =>
                    setUnpaidDraft({ ...unpaidDraft, note: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                />
                <button
                  type="submit"
                  disabled={busySave}
                  className="w-full py-1.5 font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
                >
                  미결제 내역 등록
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-100 text-xs">
              {displayedUnpaid.length > 0 ? (
                displayedUnpaid.map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-slate-900">
                        <span className="font-mono tabular-nums text-blue-700 mr-1.5">
                          {item.dateText}
                        </span>
                        {item.renterName}
                      </div>
                      <div className="text-slate-500 mt-0.5 font-mono tabular-nums">
                        {item.courtNo || '-'}번 코트 · {item.headcount || '-'}명 ·{' '}
                        {item.note}
                      </div>
                    </div>
                    {isEditor && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleDeleteUnpaid(item.id, item._sourceDate)
                        }
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                        aria-label="삭제"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-slate-400">
                  해당 기간에 미결제 내역이 없습니다.
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* SubTab: Instructors */}
      {subTab === 'instructors' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                강사 및 코치 현황
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                개인정보 보호를 위해 연락처(휴대전화)는 로그인한 메인 관리자 및 부관리자에게만 표시됩니다.
              </p>
            </div>
            {isEditor && instructorContacts && onSaveContacts && (
              <button
                type="button"
                onClick={() => void onSaveContacts(instructorContacts)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                연락처 DB 동기화
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-5">강사 · 코치명</th>
                  <th className="py-2.5 px-4">종목 · 소속</th>
                  <th className="py-2.5 px-5">연락처 (관리자 전용)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(isEditor && instructorContacts
                  ? instructorContacts
                  : data.instructorPublicNames
                ).map((inst) => {
                  const phone =
                    'phone' in inst ? (inst as InstructorContact).phone : '';
                  return (
                    <tr key={inst.id} className="hover:bg-slate-50">
                      <td className="py-3 px-5 font-bold text-slate-900">
                        {inst.name}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{inst.sport}</td>
                      <td className="py-3 px-5 font-mono tabular-nums text-slate-700">
                        {isEditor ? (
                          phone ? (
                            <span className="inline-flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              {phone}
                            </span>
                          ) : (
                            '-'
                          )
                        ) : (
                          <span className="text-slate-400 font-sans">
                            관리자 로그인 시 확인 가능
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modal 1: Tennis Court Edit */}
      {editingCourt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingCourt.court.courtNo}번 코트 배정 수정
                </h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {editScope === 'master'
                    ? `${activePeriodLabel} 기본 시간표`
                    : selectedDate}{' '}
                  · {editingCourt.timeLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCourt(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCourtEdit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  대관자 · 단체명 (비우면 공실 처리)
                </label>
                <input
                  type="text"
                  value={editingCourt.court.renterName}
                  onChange={(e) =>
                    setEditingCourt({
                      ...editingCourt,
                      court: {
                        ...editingCourt.court,
                        renterName: e.target.value,
                      },
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  인원 수
                </label>
                <input
                  type="text"
                  value={editingCourt.court.headcount}
                  onChange={(e) =>
                    setEditingCourt({
                      ...editingCourt,
                      court: {
                        ...editingCourt.court,
                        headcount: e.target.value,
                      },
                    })
                  }
                  placeholder="예: 4"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              {isEditor && hasSheetsAccess && (
                <label className="flex items-start gap-2 p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncAfterEdit}
                    onChange={(e) => setSyncAfterEdit(e.target.checked)}
                    className="mt-0.5 rounded border-emerald-400 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>
                    <span className="block font-semibold text-emerald-950">
                      포털 저장 후 구글 시트 반영 확인창 열기
                    </span>
                    <span className="block text-[11px] text-emerald-800/90 mt-0.5">
                      변경될 셀 내용을 먼저 확인한 뒤 구글 시트에 반영합니다.
                    </span>
                  </span>
                </label>
              )}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() =>
                    setEditingCourt({
                      ...editingCourt,
                      court: {
                        ...editingCourt.court,
                        renterName: '',
                        headcount: '',
                      },
                    })
                  }
                  className="px-2.5 py-1.5 font-semibold text-slate-600 bg-slate-100 rounded-md hover:bg-slate-200"
                >
                  공실 처리
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingCourt(null)}
                    className="px-3.5 py-2 font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    disabled={busySave}
                    className="px-3.5 py-2 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                  >
                    저장
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Badminton / Table Tennis Row Edit */}
      {editingSportRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingSportRow.sport} 배정{' '}
                  {editingSportRow.isNew ? '추가' : '수정'}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {editScope === 'master'
                    ? '기본 시간표(마스터)'
                    : `${selectedDate} 개별 배정`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSportRow(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSportRow} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    평일 / 주말
                  </label>
                  <select
                    value={editingSportRow.row.period}
                    onChange={(e) =>
                      setEditingSportRow({
                        ...editingSportRow,
                        row: {
                          ...editingSportRow.row,
                          period: e.target.value as '평일' | '주말',
                        },
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="평일">평일</option>
                    <option value="주말">주말</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    코트 · 테이블 번호
                  </label>
                  <input
                    type="text"
                    required
                    value={editingSportRow.row.courtNo}
                    onChange={(e) =>
                      setEditingSportRow({
                        ...editingSportRow,
                        row: {
                          ...editingSportRow.row,
                          courtNo: e.target.value,
                        },
                      })
                    }
                    placeholder="예: 1~4"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  시간
                </label>
                <input
                  type="text"
                  required
                  value={editingSportRow.row.timeLabel}
                  onChange={(e) =>
                    setEditingSportRow({
                      ...editingSportRow,
                      row: {
                        ...editingSportRow.row,
                        timeLabel: e.target.value,
                      },
                    })
                  }
                  placeholder="예: 09:00~11:00"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  이용자 · 강좌명
                </label>
                <input
                  type="text"
                  required
                  value={editingSportRow.row.userOrClass}
                  onChange={(e) =>
                    setEditingSportRow({
                      ...editingSportRow,
                      row: {
                        ...editingSportRow.row,
                        userOrClass: e.target.value,
                      },
                    })
                  }
                  placeholder="예: 일일입장/대기 또는 강좌명"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              {isEditor && hasSheetsAccess && !editingSportRow.isNew && (
                <label className="flex items-start gap-2 p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncAfterEdit}
                    onChange={(e) => setSyncAfterEdit(e.target.checked)}
                    className="mt-0.5 rounded border-emerald-400 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>
                    <span className="block font-semibold text-emerald-950">
                      포털 저장 후 구글 시트 반영 확인창 열기
                    </span>
                    <span className="block text-[11px] text-emerald-800/90 mt-0.5">
                      변경될 셀 내용을 먼저 확인한 뒤 구글 시트에 반영합니다.
                    </span>
                  </span>
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingSportRow(null)}
                  className="px-3.5 py-2 font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={busySave}
                  className="px-3.5 py-2 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  저장
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Multipurpose Gym Slot Edit */}
      {editingGymSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  다목적 체육관 배정 수정
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {editScope === 'master'
                    ? '기본 시간표(마스터)'
                    : selectedDate}{' '}
                  · {editingGymSlot.timeLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingGymSlot(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveGymSlot} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  평일 대관
                </label>
                <input
                  type="text"
                  value={editingGymSlot.weekdayRental}
                  onChange={(e) =>
                    setEditingGymSlot({
                      ...editingGymSlot,
                      weekdayRental: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  평일 강좌
                </label>
                <textarea
                  rows={2}
                  value={editingGymSlot.weekdayClass}
                  onChange={(e) =>
                    setEditingGymSlot({
                      ...editingGymSlot,
                      weekdayClass: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  주말 대관
                </label>
                <input
                  type="text"
                  value={editingGymSlot.weekendRental}
                  onChange={(e) =>
                    setEditingGymSlot({
                      ...editingGymSlot,
                      weekendRental: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              {isEditor && hasSheetsAccess && (
                <label className="flex items-start gap-2 p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncAfterEdit}
                    onChange={(e) => setSyncAfterEdit(e.target.checked)}
                    className="mt-0.5 rounded border-emerald-400 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>
                    <span className="block font-semibold text-emerald-950">
                      포털 저장 후 구글 시트 반영 확인창 열기
                    </span>
                    <span className="block text-[11px] text-emerald-800/90 mt-0.5">
                      변경될 셀 내용을 먼저 확인한 뒤 구글 시트에 반영합니다.
                    </span>
                  </span>
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingGymSlot(null)}
                  className="px-3.5 py-2 font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={busySave}
                  className="px-3.5 py-2 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  저장
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
