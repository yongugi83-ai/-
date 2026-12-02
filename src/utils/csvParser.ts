import type { StudentWorkersPayload } from '../types/portal';
import type {
  CellData,
  DaySchedule,
  ParsedScheduleData,
  RosterGroup,
  StaffEntry,
  StaffSummary,
  WeekSchedule,
} from '../types/schedule';

const DAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * RFC-4180 compliant CSV parser supporting multiline quoted fields and escaped quotes.
 */
export function parseRawCsvMatrix(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}

export function normalizeIsoDate(raw: string): string {
  const match = raw.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return '';
  const [, year, month, day] = match;
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

export function formatKoreanDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dayLabel = DAY_LABELS[dt.getDay()] ?? '';
  return `${y}년 ${m}월 ${d}일 (${dayLabel})`;
}

export function formatShortDate(isoDate: string): string {
  const [, m, d] = isoDate.split('-').map(Number);
  return `${m}/${d}`;
}

export function formatMonthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return yearMonth;
  return `${y}년 ${m}월`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function getMonthRange(yearMonth: string): {
  yearMonth: string;
  year: number;
  month: number;
  start: string;
  end: string;
  daysInMonth: number;
  label: string;
  shortRangeLabel: string;
} {
  const [yRaw, mRaw] = yearMonth.split('-').map(Number);
  const year = yRaw || new Date().getFullYear();
  const month = mRaw || new Date().getMonth() + 1;
  const daysInMonth = getDaysInMonth(year, month);
  const mm = String(month).padStart(2, '0');
  const start = `${year}-${mm}-01`;
  const end = `${year}-${mm}-${String(daysInMonth).padStart(2, '0')}`;
  return {
    yearMonth: `${year}-${mm}`,
    year,
    month,
    start,
    end,
    daysInMonth,
    label: `${year}년 ${month}월`,
    shortRangeLabel: `${month}/1~${month}/${daysInMonth}`,
  };
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yRaw, mRaw] = yearMonth.split('-').map(Number);
  const year = yRaw || new Date().getFullYear();
  const month = mRaw || new Date().getMonth() + 1;
  const dt = new Date(year, month - 1 + deltaMonths, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [yRaw, mRaw, dRaw] = isoDate.split('-').map(Number);
  const dt = new Date(yRaw || 2026, (mRaw || 1) - 1, (dRaw || 1) + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function getAvailableYearMonths(allDays: DaySchedule[]): string[] {
  const set = new Set<string>();
  for (const d of allDays) {
    if (d.isoDate && d.isoDate.length >= 7) {
      set.add(d.isoDate.slice(0, 7));
    }
  }
  return Array.from(set).sort();
}

export function resolveDefaultYearMonth(
  allDays: DaySchedule[],
  todayIso: string
): string {
  const months = getAvailableYearMonths(allDays);
  const todayYm = todayIso.slice(0, 7);
  if (months.length === 0) return todayYm;
  if (months.includes(todayYm)) return todayYm;
  const upcoming = months.find((m) => m >= todayYm);
  if (upcoming) return upcoming;
  return months[months.length - 1];
}

export function buildEmptyDaySchedule(isoDate: string): DaySchedule {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay();
  return {
    rawDate: isoDate,
    isoDate,
    dayOfWeekIndex: dow,
    dayLabel: DAY_LABELS[dow] ?? '',
    duty: emptyCell(),
    facilityRegular: emptyCell(),
    deskStaggeredAm: emptyCell(),
    deskStaggeredPm: emptyCell(),
    deskRegular: emptyCell(),
    cleaningStaggeredAm: emptyCell(),
    cleaningStaggeredPm: emptyCell(),
    cleaningRegular: emptyCell(),
  };
}

export function buildMonthWeekSlices(
  allDays: DaySchedule[],
  yearMonth: string,
  startingWeekIndex = 1
): WeekSchedule[] {
  const range = getMonthRange(yearMonth);
  const dayMap = new Map<string, DaySchedule>();
  for (const d of allDays) {
    if (d.isoDate.startsWith(range.yearMonth)) {
      dayMap.set(d.isoDate, d);
    }
  }

  const weeks: WeekSchedule[] = [];
  let currentDays: DaySchedule[] = [];
  let weekCounter = 0;

  for (let dayNum = 1; dayNum <= range.daysInMonth; dayNum++) {
    const isoDate = `${range.yearMonth}-${String(dayNum).padStart(2, '0')}`;
    const existing = dayMap.get(isoDate) ?? buildEmptyDaySchedule(isoDate);
    if (currentDays.length > 0 && existing.dayOfWeekIndex === 0) {
      weekCounter++;
      const startDate = currentDays[0].isoDate;
      const endDate = currentDays[currentDays.length - 1].isoDate;
      weeks.push({
        weekIndex: startingWeekIndex + weekCounter - 1,
        startDate,
        endDate,
        label: `${range.month}월 ${weekCounter}주차 (${formatShortDate(startDate)}~${formatShortDate(endDate)})`,
        days: currentDays,
      });
      currentDays = [];
    }
    currentDays.push(existing);
  }

  if (currentDays.length > 0) {
    weekCounter++;
    const startDate = currentDays[0].isoDate;
    const endDate = currentDays[currentDays.length - 1].isoDate;
    weeks.push({
      weekIndex: startingWeekIndex + weekCounter - 1,
      startDate,
      endDate,
      label: `${range.month}월 ${weekCounter}주차 (${formatShortDate(startDate)}~${formatShortDate(endDate)})`,
      days: currentDays,
    });
  }

  return weeks;
}

export function normalizeScheduleToFullMonths(
  data: ParsedScheduleData
): ParsedScheduleData {
  const months = getAvailableYearMonths(data.allDays);
  if (months.length === 0) {
    return data;
  }

  const dayMap = new Map<string, DaySchedule>();
  for (const d of data.allDays) {
    dayMap.set(d.isoDate, d);
  }

  const normalizedWeeks: WeekSchedule[] = [];
  let nextWeekIndex = 1;
  for (const ym of months) {
    const monthDays = Array.from(dayMap.values()).filter((d) =>
      d.isoDate.startsWith(ym)
    );
    const slices = buildMonthWeekSlices(monthDays, ym, nextWeekIndex);
    normalizedWeeks.push(...slices);
    nextWeekIndex += slices.length;
  }

  const allDays = normalizedWeeks
    .flatMap((w) => w.days)
    .sort((a, b) => a.isoDate.localeCompare(b.isoDate));

  return {
    weeks: normalizedWeeks,
    allDays,
    roster: {
      facilityDuty: data.roster.facilityDuty ?? [],
      electricalDuty: data.roster.electricalDuty ?? [],
      desk: data.roster.desk ?? [],
      cleaning: data.roster.cleaning ?? [],
      generalAdmin: data.roster.generalAdmin ?? [],
      studentWorkers: data.roster.studentWorkers ?? [],
    },
    ...(data.rosterRanks ? { rosterRanks: data.rosterRanks } : {}),
    dateRange: {
      start: allDays[0]?.isoDate ?? '',
      end: allDays[allDays.length - 1]?.isoDate ?? '',
    },
  };
}

export function parseAssignmentCell(rawInput: string | undefined): CellData {
  const raw = (rawInput ?? '').trim();
  if (!raw) {
    return { raw: '', isClosed: false, entries: [] };
  }

  if (raw === '휴관') {
    return { raw, isClosed: true, entries: [] };
  }

  const tokens = raw.match(/[^\s,\n]+(?:\([^)]*\))?/g) ?? [];
  const entries: StaffEntry[] = [];

  for (const token of tokens) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    if (trimmed === '휴관') {
      return { raw, isClosed: true, entries: [] };
    }

    const parenMatch = trimmed.match(/^([^(]+)\(([^)]+)\)$/);
    if (parenMatch) {
      const name = parenMatch[1].trim();
      const note = parenMatch[2].trim();
      entries.push({
        name,
        note,
        isLeave: note.includes('공가') || note.includes('휴가') || note.includes('연차') || note.includes('병가'),
      });
    } else {
      entries.push({ name: trimmed });
    }
  }

  return {
    raw,
    isClosed: false,
    entries,
  };
}

export function serializeCellEntries(cell: CellData): string {
  if (cell.isClosed) return '휴관';
  if (cell.entries.length === 0) return '';
  return cell.entries
    .map((e) => (e.note ? `${e.name}(${e.note})` : e.name))
    .join(', ');
}

function emptyCell(): CellData {
  return { raw: '', isClosed: false, entries: [] };
}

function mergeTwoCells(a: string | undefined, b: string | undefined): CellData {
  const combined = [a?.trim(), b?.trim()].filter(Boolean).join(', ');
  return parseAssignmentCell(combined);
}

/**
 * Parses the Civic Sports Center CSV schedule matrix into structured weeks, days, and roster.
 */
export function parseScheduleCsv(csvText: string): ParsedScheduleData {
  const matrix = parseRawCsvMatrix(csvText);
  const weeks: WeekSchedule[] = [];

  const facilityDutySet = new Set<string>();
  const deskSet = new Set<string>();
  const cleaningSet = new Set<string>();
  const extraCleaningNotes = ['이선숙', '김진배'];

  for (let r = 0; r < matrix.length; r++) {
    const row = matrix[r];
    const rowLabel = (row[0] ?? '').trim();

    if (rowLabel === '일자') {
      const days: DaySchedule[] = [];

      // Collect the 6 shift rows following "일자" + subheader row (r+1)
      const subRows: Record<string, string[]> = {};
      let scan = r + 2;
      while (scan < matrix.length) {
        const label = (matrix[scan][0] ?? '').trim();
        if (label === '일자' || label === '구 분') break;
        if (label) {
          subRows[label] = matrix[scan];
        }
        scan++;
      }

      const dutyRow = subRows['당직'] ?? [];
      const facilityRow = subRows['시민 시설(정상)'] ?? [];
      const deskStaggeredRow = subRows['안내데스크(시차)'] ?? [];
      const deskRegularRow = subRows['안내데스크(정상)'] ?? [];
      const cleaningStaggeredRow =
        subRows['환경관리(시차)'] ?? subRows['시민 미화(시차)'] ?? [];
      const cleaningRegularRow =
        subRows['환경관리(정상)'] ?? subRows['시민 미화(정상)'] ?? [];

      for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
        const colAm = 1 + dayIdx * 2;
        const colPm = colAm + 1;
        const rawDate = (row[colAm] ?? '').trim();
        const isoDate = normalizeIsoDate(rawDate);
        if (!isoDate) continue;

        const [y, m, d] = isoDate.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        const dow = dt.getDay();

        const duty = mergeTwoCells(dutyRow[colAm], dutyRow[colPm]);
        const facilityRegular = mergeTwoCells(facilityRow[colAm], facilityRow[colPm]);
        const deskStaggeredAm = parseAssignmentCell(deskStaggeredRow[colAm]);
        const deskStaggeredPm = parseAssignmentCell(deskStaggeredRow[colPm]);
        const deskRegular = mergeTwoCells(deskRegularRow[colAm], deskRegularRow[colPm]);
        const cleaningStaggeredAm = parseAssignmentCell(cleaningStaggeredRow[colAm]);
        const cleaningStaggeredPm = parseAssignmentCell(cleaningStaggeredRow[colPm]);
        const cleaningRegular = mergeTwoCells(cleaningRegularRow[colAm], cleaningRegularRow[colPm]);

        duty.entries.forEach((e) => facilityDutySet.add(e.name));
        facilityRegular.entries.forEach((e) => facilityDutySet.add(e.name));
        deskStaggeredAm.entries.forEach((e) => deskSet.add(e.name));
        deskStaggeredPm.entries.forEach((e) => deskSet.add(e.name));
        deskRegular.entries.forEach((e) => deskSet.add(e.name));
        cleaningStaggeredAm.entries.forEach((e) => cleaningSet.add(e.name));
        cleaningStaggeredPm.entries.forEach((e) => cleaningSet.add(e.name));
        cleaningRegular.entries.forEach((e) => cleaningSet.add(e.name));

        days.push({
          rawDate,
          isoDate,
          dayOfWeekIndex: dow,
          dayLabel: DAY_LABELS[dow] ?? '',
          duty,
          facilityRegular,
          deskStaggeredAm,
          deskStaggeredPm,
          deskRegular,
          cleaningStaggeredAm,
          cleaningStaggeredPm,
          cleaningRegular,
        });
      }

      if (days.length > 0) {
        const startDate = days[0].isoDate;
        const endDate = days[days.length - 1].isoDate;
        weeks.push({
          weekIndex: weeks.length + 1,
          startDate,
          endDate,
          label: `${weeks.length + 1}주차 (${formatShortDate(startDate)}~${formatShortDate(endDate)})`,
          days,
        });
      }
    }
  }

  // Ensure known extra cleaning staff from the spreadsheet sidebar are searchable if present
  extraCleaningNotes.forEach((name) => {
    if (csvText.includes(name)) {
      cleaningSet.add(name);
    }
  });

  const allDays = weeks.flatMap((w) => w.days).sort((a, b) => a.isoDate.localeCompare(b.isoDate));

  const roster: RosterGroup = {
    facilityDuty: Array.from(facilityDutySet),
    electricalDuty: [],
    desk: Array.from(deskSet),
    cleaning: Array.from(cleaningSet),
    generalAdmin: [],
    studentWorkers: [],
  };

  return normalizeScheduleToFullMonths({
    weeks,
    allDays,
    roster,
    dateRange: {
      start: allDays[0]?.isoDate ?? '',
      end: allDays[allDays.length - 1]?.isoDate ?? '',
    },
  });
}

export function buildStaffSummaries(
  data: ParsedScheduleData,
  targetYearMonth: string | 'all' = 'all',
  studentWorkers?: StudentWorkersPayload
): StaffSummary[] {
  const map = new Map<string, StaffSummary>();

  const ensureStaff = (
    name: string,
    department: StaffSummary['department']
  ): StaffSummary => {
    const existing = map.get(name);
    if (existing) return existing;
    const created: StaffSummary = {
      name,
      rank: data.rosterRanks?.[name],
      department,
      totalDays: 0,
      dutyCount: 0,
      regularCount: 0,
      staggeredAmCount: 0,
      staggeredPmCount: 0,
      weekendCount: 0,
      leaveCount: 0,
      records: [],
    };
    map.set(name, created);
    return created;
  };

  data.roster.facilityDuty.forEach((n) => ensureStaff(n, '시설·당직'));
  (data.roster.electricalDuty ?? []).forEach((n) => ensureStaff(n, '전기·당직'));
  data.roster.desk.forEach((n) => ensureStaff(n, '안내데스크'));
  data.roster.cleaning.forEach((n) => ensureStaff(n, '환경관리'));
  (data.roster.generalAdmin ?? []).forEach((n) => ensureStaff(n, '일반사무관리'));
  (data.roster.studentWorkers ?? []).forEach((n) => ensureStaff(n, '근로장학생'));

  const targetDays =
    targetYearMonth && targetYearMonth !== 'all'
      ? data.allDays.filter((d) => d.isoDate.startsWith(targetYearMonth))
      : data.allDays;

  const workedByDate = new Map<string, Set<string>>();
  const markWorked = (isoDate: string, name: string, isWeekend: boolean, summary: StaffSummary) => {
    let set = workedByDate.get(isoDate);
    if (!set) {
      set = new Set<string>();
      workedByDate.set(isoDate, set);
    }
    if (!set.has(name)) {
      set.add(name);
      summary.totalDays += 1;
      if (isWeekend) summary.weekendCount += 1;
    }
  };

  for (const day of targetDays) {
    const isWeekend = day.dayOfWeekIndex === 0 || day.dayOfWeekIndex === 6;

    const recordEntries = (
      cell: CellData,
      department: StaffSummary['department'],
      roleLabel: string,
      slotLabel: string,
      category: StaffSummary['records'][number]['category'],
      counterKey: 'dutyCount' | 'regularCount' | 'staggeredAmCount' | 'staggeredPmCount'
    ) => {
      for (const entry of cell.entries) {
        const summary = ensureStaff(entry.name, department);
        if (entry.isLeave) {
          summary.leaveCount += 1;
        } else {
          summary[counterKey] += 1;
          markWorked(day.isoDate, entry.name, isWeekend, summary);
        }
        summary.records.push({
          isoDate: day.isoDate,
          dayLabel: day.dayLabel,
          dayOfWeekIndex: day.dayOfWeekIndex,
          roleLabel,
          slotLabel,
          category,
          note: entry.note,
          isLeave: entry.isLeave,
        });
      }
    };

    recordEntries(day.duty, '시설·당직', '당직', '전일/오전', 'duty', 'dutyCount');
    recordEntries(day.facilityRegular, '시설·당직', '시민 시설(정상)', '정상', 'facility', 'regularCount');
    recordEntries(day.deskStaggeredAm, '안내데스크', '안내데스크(시차)', '오전', 'desk', 'staggeredAmCount');
    recordEntries(day.deskStaggeredPm, '안내데스크', '안내데스크(시차)', '오후', 'desk', 'staggeredPmCount');
    recordEntries(day.deskRegular, '안내데스크', '안내데스크(정상)', '정상', 'desk', 'regularCount');
    recordEntries(day.cleaningStaggeredAm, '환경관리', '환경관리(시차)', '오전', 'cleaning', 'staggeredAmCount');
    recordEntries(day.cleaningStaggeredPm, '환경관리', '환경관리(시차)', '오후', 'cleaning', 'staggeredPmCount');
    recordEntries(day.cleaningRegular, '환경관리', '환경관리(정상)', '정상', 'cleaning', 'regularCount');
  }

  // Merge student worker schedule records for staff registered in the roster
  if (studentWorkers?.months?.length) {
    const seenStudentShift = new Set<string>();
    for (const month of studentWorkers.months) {
      for (const week of month.weeks) {
        for (const swDay of week.days) {
          if (swDay.isClosed || !swDay.isoDate) continue;
          if (
            targetYearMonth &&
            targetYearMonth !== 'all' &&
            !swDay.isoDate.startsWith(targetYearMonth)
          ) {
            continue;
          }
          const parts = swDay.isoDate.split('-').map(Number);
          const dow =
            parts.length === 3
              ? new Date(parts[0], parts[1] - 1, parts[2]).getDay()
              : 0;
          const isWeekend = dow === 0 || dow === 6;

          for (const entry of swDay.entries) {
            const cleanName = entry.name.trim();
            if (!cleanName) continue;
            const summary = map.get(cleanName);
            if (!summary) continue;
            const dedupKey = `${cleanName}|${swDay.isoDate}|${entry.hours ?? ''}`;
            if (seenStudentShift.has(dedupKey)) continue;
            seenStudentShift.add(dedupKey);

            summary.regularCount += 1;
            markWorked(swDay.isoDate, cleanName, isWeekend, summary);
            summary.records.push({
              isoDate: swDay.isoDate,
              dayLabel: DAY_LABELS[dow] ?? '',
              dayOfWeekIndex: dow,
              roleLabel: '근로장학생',
              slotLabel: '근로',
              category: 'student_worker',
              note: entry.hours || undefined,
            });
          }
        }
      }
    }

    for (const summary of map.values()) {
      if (summary.records.length > 1) {
        summary.records.sort((a, b) => a.isoDate.localeCompare(b.isoDate));
      }
    }
  }

  return Array.from(map.values());
}

function escapeCsvCell(value: string): string {
  if (!value) return '';
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatCellForCsv(cell: CellData, multiline = false): string {
  if (cell.isClosed) return '휴관';
  if (cell.entries.length === 0) return '';
  const sep = multiline ? '\n' : ', ';
  return cell.entries.map((e) => (e.note ? `${e.name}(${e.note})` : e.name)).join(sep);
}

/**
 * Exports structured weeks back into the exact CSV format compatible with Excel and re-import.
 */
export function exportScheduleToCsv(weeks: WeekSchedule[]): string {
  const lines: string[] = [];
  lines.push('구 분,일,,월,,화,,수,,목,,금,,토,,');

  for (const week of weeks) {
    const dateRow = ['일자'];
    const amPmRow = [''];
    const dutyRow = ['당직'];
    const facilityRow = ['시민 시설(정상)'];
    const deskStagRow = ['안내데스크(시차)'];
    const deskRegRow = ['안내데스크(정상)'];
    const cleanStagRow = ['환경관리(시차)'];
    const cleanRegRow = ['환경관리(정상)'];

    for (let i = 0; i < 7; i++) {
      const day = week.days.find((d) => d.dayOfWeekIndex === i);
      if (!day) {
        dateRow.push('', '');
        amPmRow.push('오전', '오후');
        dutyRow.push('', '');
        facilityRow.push('', '');
        deskStagRow.push('', '');
        deskRegRow.push('', '');
        cleanStagRow.push('', '');
        cleanRegRow.push('', '');
        continue;
      }

      dateRow.push(day.isoDate, '');
      amPmRow.push('오전', '오후');
      dutyRow.push(escapeCsvCell(formatCellForCsv(day.duty)), '');
      facilityRow.push(escapeCsvCell(formatCellForCsv(day.facilityRegular)), '');
      deskStagRow.push(
        escapeCsvCell(formatCellForCsv(day.deskStaggeredAm, true)),
        escapeCsvCell(formatCellForCsv(day.deskStaggeredPm, true))
      );
      deskRegRow.push(escapeCsvCell(formatCellForCsv(day.deskRegular)), '');
      cleanStagRow.push(
        escapeCsvCell(formatCellForCsv(day.cleaningStaggeredAm, true)),
        escapeCsvCell(formatCellForCsv(day.cleaningStaggeredPm, true))
      );
      cleanRegRow.push(escapeCsvCell(formatCellForCsv(day.cleaningRegular)), '');
    }

    lines.push(dateRow.join(','));
    lines.push(amPmRow.join(','));
    lines.push(dutyRow.join(','));
    lines.push(facilityRow.join(','));
    lines.push(deskStagRow.join(','));
    lines.push(deskRegRow.join(','));
    lines.push(cleanStagRow.join(','));
    lines.push(cleanRegRow.join(','));
  }

  return '\uFEFF' + lines.join('\r\n');
}

/**
 * Decodes uploaded CSV ArrayBuffer supporting both UTF-8 and Korean Excel EUC-KR/CP949.
 */
export function decodeUploadedCsvBuffer(buffer: ArrayBuffer): string {
  const utf8Decoder = new TextDecoder('utf-8', { fatal: false });
  const utf8Text = utf8Decoder.decode(buffer);
  if (utf8Text.includes('일자') || utf8Text.includes('당직') || utf8Text.includes('안내데스크')) {
    return utf8Text;
  }

  try {
    const eucKrDecoder = new TextDecoder('euc-kr');
    const eucKrText = eucKrDecoder.decode(buffer);
    if (eucKrText.includes('일자') || eucKrText.includes('당직') || eucKrText.includes('안내데스크')) {
      return eucKrText;
    }
  } catch {
    // Fallback to utf8 if browser doesn't support euc-kr
  }

  return utf8Text;
}

export { emptyCell };
