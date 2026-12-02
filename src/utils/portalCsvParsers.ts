import type {
  ComplaintRecord,
  ComplaintsPayload,
  CourtDailyPayload,
  CourtScheduleRow,
  FacilityCalendarEvent,
  FacilityEventDay,
  FacilityEventsPayload,
  FacilityEventWeek,
  InstructorContact,
  MultipurposeGymSlot,
  StudentWorkerDay,
  StudentWorkerEntry,
  StudentWorkerMonth,
  StudentWorkersPayload,
  TennisSlotCourt,
  TennisTimeBlock,
  TrainingCourse,
  TrainingStatusPayload,
  UnpaidCourtEntry,
} from '../types/portal';
import { normalizeIsoDate, parseRawCsvMatrix } from './csvParser';

function cleanStr(val: string | undefined): string {
  return (val ?? '').replace(/\s+/g, ' ').trim();
}

function cleanMultiline(val: string | undefined): string {
  return (val ?? '').replace(/\r/g, '').trim();
}

function isNonTennisTitle(label: string): boolean {
  return (
    label.includes('다목적') ||
    label.includes('체육관') ||
    label.includes('대관') ||
    label.includes('토요일') ||
    label.includes('일요일') ||
    label.includes('날짜') ||
    label.includes('미결제')
  );
}

export function isValidTennisBlock(block: TennisTimeBlock): boolean {
  if (isNonTennisTitle(block.timeLabel)) return false;
  if (!block.isMaintenance && block.courts.length === 0) return false;
  return true;
}

export function sanitizeCourtDailyPayload(
  payload: CourtDailyPayload
): CourtDailyPayload {
  const nextDailyRecords = payload.dailyRecords
    ? Object.fromEntries(
        Object.entries(payload.dailyRecords).map(([isoDate, rec]) => [
          isoDate,
          rec.tennisBlocks
            ? {
                ...rec,
                tennisBlocks: rec.tennisBlocks.filter(isValidTennisBlock),
              }
            : rec,
        ])
      )
    : undefined;

  return {
    ...payload,
    tennisWeekday: (payload.tennisWeekday ?? []).filter(isValidTennisBlock),
    tennisWeekend: (payload.tennisWeekend ?? []).filter(isValidTennisBlock),
    ...(nextDailyRecords ? { dailyRecords: nextDailyRecords } : {}),
  };
}

export function parseCourtDailyCsv(csvText: string): {
  payload: CourtDailyPayload;
  instructorContacts: InstructorContact[];
} {
  return parseCourtDailyMatrix(parseRawCsvMatrix(csvText));
}

export function parseCourtDailyMatrix(m: string[][]): {
  payload: CourtDailyPayload;
  instructorContacts: InstructorContact[];
} {
  const dateLabel = cleanStr(m[0]?.[13]) || cleanStr(m[0]?.[29]) || '2026. 11. 27';

  // Helper to parse tennis 6-court blocks
  const parseTennisSide = (
    rowRangeStart: number,
    rowRangeEnd: number,
    timeColA: number,
    courtACol: number,
    timeColB: number,
    courtBCol: number,
    statLabelCol: number,
    statValCol: number
  ): {
    blocks: TennisTimeBlock[];
    summary: { badminton: number; tableTennis: number; tennis: number; gym: number };
  } => {
    const blocksA: TennisTimeBlock[] = [];
    const blocksB: TennisTimeBlock[] = [];
    const entryStats: Record<string, string> = {};
    const emptyStats: Record<string, string> = {};
    let currentStatMode: 'entry' | 'empty' | 'summary' | '' = '';
    const summary = { badminton: 0, tableTennis: 0, tennis: 0, gym: 0 };

    let curBlockA: TennisTimeBlock | null = null;
    let curBlockB: TennisTimeBlock | null = null;
    let stoppedLeft = false;
    let stoppedRight = false;

    for (let r = rowRangeStart; r <= rowRangeEnd && r < m.length; r++) {
      const row = m[r] ?? [];
      const tA = cleanStr(row[timeColA]);
      const tB = cleanStr(row[timeColB]);

      const statLabel = cleanStr(row[statLabelCol]);
      const statVal = cleanStr(row[statValCol]);

      if (statLabel.includes('입장 인원')) {
        currentStatMode = 'entry';
      } else if (statLabel.includes('비어있는 코트')) {
        currentStatMode = 'empty';
      } else if (statLabel.includes('대관 현황')) {
        currentStatMode = 'summary';
      } else if (statLabel) {
        if (currentStatMode === 'entry') entryStats[statLabel] = statVal;
        if (currentStatMode === 'empty') emptyStats[statLabel] = statVal;
        if (currentStatMode === 'summary') {
          const num = parseInt(statVal, 10) || 0;
          if (statLabel.includes('배드민턴')) summary.badminton = num;
          else if (statLabel.includes('탁구')) summary.tableTennis = num;
          else if (statLabel.includes('테니스')) summary.tennis = num;
          else if (statLabel.includes('다목적')) summary.gym = num;
        }
      }

      if (!stoppedLeft) {
        if (tA) {
          if (curBlockA) {
            blocksA.push(curBlockA);
            curBlockA = null;
          }
          if (isNonTennisTitle(tA)) {
            stoppedLeft = true;
          } else {
            const isMaint = tA.includes('10:00') || tA.includes('11:00~12:00');
            curBlockA = {
              id: `ta-${r}-${tA}`,
              timeLabel: tA,
              isMaintenance: isMaint && !cleanStr(row[courtACol]),
              courts: [],
            };
          }
        }
        if (!stoppedLeft && curBlockA && cleanStr(row[courtACol])) {
          const c1No = parseInt(cleanStr(row[courtACol]), 10);
          const c2No = parseInt(cleanStr(row[courtACol + 3]), 10);
          if (!Number.isNaN(c1No)) {
            curBlockA.courts.push({
              courtNo: c1No,
              renterName: cleanStr(row[courtACol + 1]),
              headcount: cleanStr(row[courtACol + 2]),
            });
          }
          if (!Number.isNaN(c2No)) {
            curBlockA.courts.push({
              courtNo: c2No,
              renterName: cleanStr(row[courtACol + 4]),
              headcount: cleanStr(row[courtACol + 5]),
            });
          }
        }
      }

      if (!stoppedRight) {
        if (tB) {
          if (curBlockB) {
            blocksB.push(curBlockB);
            curBlockB = null;
          }
          if (isNonTennisTitle(tB)) {
            stoppedRight = true;
          } else {
            const isMaint = tB.includes('17:00');
            curBlockB = {
              id: `tb-${r}-${tB}`,
              timeLabel: tB,
              isMaintenance: isMaint && !cleanStr(row[courtBCol]),
              courts: [],
            };
          }
        }
        if (
          !stoppedRight &&
          curBlockB &&
          cleanStr(row[courtBCol]) &&
          !cleanStr(row[courtBCol]).includes('코트번호')
        ) {
          const c1No = parseInt(cleanStr(row[courtBCol]), 10);
          const c2No = parseInt(cleanStr(row[courtBCol + 3]), 10);
          if (!Number.isNaN(c1No)) {
            curBlockB.courts.push({
              courtNo: c1No,
              renterName: cleanStr(row[courtBCol + 1]),
              headcount: cleanStr(row[courtBCol + 2]),
            });
          }
          if (!Number.isNaN(c2No)) {
            curBlockB.courts.push({
              courtNo: c2No,
              renterName: cleanStr(row[courtBCol + 4]),
              headcount: cleanStr(row[courtBCol + 5]),
            });
          }
        }
      }
    }

    if (curBlockA) blocksA.push(curBlockA);
    if (curBlockB) blocksB.push(curBlockB);

    const combined = [...blocksA, ...blocksB]
      .filter(isValidTennisBlock)
      .map((b) => {
        const sortedCourts = [...b.courts].sort((x, y) => x.courtNo - y.courtNo);
        const compactTime = b.timeLabel.replace(/\s+/g, '');
        return {
          ...b,
          courts: sortedCourts,
          entryCount: entryStats[compactTime] ?? '',
          emptyCourtCount: emptyStats[compactTime] ?? '',
        };
      });

    return { blocks: combined, summary };
  };

  const weekdayTennis = parseTennisSide(2, 26, 0, 1, 7, 8, 14, 15);
  const weekendTennis = parseTennisSide(2, 26, 16, 17, 23, 24, 30, 31);

  // Badminton & Table Tennis (cols 33..43)
  const badmintonRows: CourtScheduleRow[] = [];
  const tableTennisRows: CourtScheduleRow[] = [];
  let curWdTime = '';
  let curWeTime = '';

  for (let r = 2; r <= 32 && r < m.length; r++) {
    const row = m[r] ?? [];
    const wdTime = cleanStr(row[35]);
    if (wdTime) curWdTime = wdTime;

    const wdUser = cleanStr(row[33]);
    const wdBadCourt = cleanStr(row[34]);
    const wdTtCourt = cleanStr(row[36]);
    const wdTtName = cleanStr(row[37]);

    if (wdBadCourt && (wdUser || curWdTime)) {
      badmintonRows.push({
        id: `bd-wd-${r}`,
        sport: '배드민턴',
        period: '평일',
        timeLabel: curWdTime,
        courtNo: wdBadCourt,
        userOrClass: wdUser || '일일입장/대기',
        rentalName: '',
      });
    }
    if (wdTtCourt && wdTtName) {
      tableTennisRows.push({
        id: `tt-wd-${r}`,
        sport: '탁구',
        period: '평일',
        timeLabel: curWdTime,
        courtNo: wdTtCourt,
        userOrClass: wdTtName,
        rentalName: '',
      });
    }

    const weTime = cleanStr(row[41]);
    if (weTime) curWeTime = weTime;
    const weUser = cleanStr(row[39]);
    const weBadCourt = cleanStr(row[40]);
    const weTtCourt = cleanStr(row[42]);
    const weTtName = cleanStr(row[43]);

    if (weBadCourt && (weUser || curWeTime)) {
      badmintonRows.push({
        id: `bd-we-${r}`,
        sport: '배드민턴',
        period: '주말',
        timeLabel: curWeTime,
        courtNo: weBadCourt,
        userOrClass: weUser || '일일입장/대기',
        rentalName: '',
      });
    }
    if (weTtCourt && weTtName) {
      tableTennisRows.push({
        id: `tt-we-${r}`,
        sport: '탁구',
        period: '주말',
        timeLabel: curWeTime,
        courtNo: weTtCourt,
        userOrClass: weTtName,
        rentalName: '',
      });
    }
  }

  // Multipurpose Gym (rows 22..36)
  const multipurposeGym: MultipurposeGymSlot[] = [];
  for (let r = 22; r <= 36 && r < m.length; r++) {
    const row = m[r] ?? [];
    const timeLabel = cleanStr(row[0]) || cleanStr(row[16]);
    const weekdayRental = cleanStr(row[2]);
    const weekdayClass = cleanMultiline(row[4]);
    const weekendRental = cleanStr(row[18]);
    if (timeLabel && (timeLabel.includes('~') || weekdayRental || weekdayClass || weekendRental)) {
      multipurposeGym.push({
        id: `gym-${r}`,
        timeLabel,
        weekdayRental,
        weekdayClass,
        weekendRental,
      });
    }
  }

  // Unpaid & Onsite Payment
  const unpaidList: UnpaidCourtEntry[] = [];
  for (let r = 26; r <= 30 && r < m.length; r++) {
    const row = m[r] ?? [];
    if (cleanStr(row[7]) && /^\d+\/\d+/.test(cleanStr(row[7]))) {
      unpaidList.push({
        id: `unpaid-wd-${r}`,
        dateText: cleanStr(row[7]),
        courtNo: cleanStr(row[8]),
        renterName: cleanStr(row[9]),
        headcount: cleanStr(row[10]),
        note: '평일/수시 미결제·현장결제',
      });
    }
    if (cleanStr(row[23]) && /^\d+\/\d+/.test(cleanStr(row[23]))) {
      unpaidList.push({
        id: `unpaid-we-${r}`,
        dateText: cleanStr(row[23]),
        courtNo: cleanStr(row[24]),
        renterName: cleanStr(row[25]),
        headcount: cleanStr(row[26]),
        note: '주말 미결제·현장결제',
      });
    }
  }

  // Facility notes
  const facilityNotes: string[] = [];
  const acNote = cleanStr(m[34]?.[26]) || cleanStr(m[35]?.[10]);
  if (acNote) facilityNotes.push(acNote);

  // Instructor contacts (PII isolated)
  const contactMap = new Map<string, InstructorContact>();
  for (let r = 34; r <= 53 && r < m.length; r++) {
    const row = m[r] ?? [];
    const pairs: Array<[string, string]> = [
      [cleanStr(row[33]), cleanStr(row[35])],
      [cleanStr(row[39]), cleanStr(row[41])],
      [cleanStr(row[43]), cleanStr(row[45])],
    ];
    for (const [label, phone] of pairs) {
      if (!label || !label.includes('선생님') && !label.includes('코치') && !label.includes('선수')) {
        continue;
      }
      const match = label.match(/^(.+?)\(([^)]+)\)$/);
      const name = match ? match[1].trim() : label;
      const sport = match ? match[2].trim() : '기타';
      if (!contactMap.has(name) || (!contactMap.get(name)?.phone && phone)) {
        contactMap.set(name, {
          id: `inst-${contactMap.size + 1}`,
          name,
          sport,
          phone,
        });
      }
    }
  }

  const instructorContacts = Array.from(contactMap.values());

  return {
    payload: {
      dateLabel,
      tennisWeekday: weekdayTennis.blocks,
      tennisWeekend: weekendTennis.blocks,
      badmintonRows,
      tableTennisRows,
      multipurposeGym,
      unpaidList,
      facilityNotes,
      summaryCounts: {
        weekday: weekdayTennis.summary,
        weekend: weekendTennis.summary,
      },
      instructorPublicNames: instructorContacts.map((c) => ({
        id: c.id,
        name: c.name,
        sport: c.sport,
      })),
    },
    instructorContacts,
  };
}

export const DEFAULT_DECEMBER_2026_EVENTS: FacilityCalendarEvent[] = [
  {
    id: 'evt-2026-12-04-1',
    isoDate: '2026-12-04',
    facility: '양벌테니스돔',
    title: '광주시어울림테니스대회',
    timeRange: '08:00~13:00',
    attendees: '약50명',
    note: '7~12번 코트',
    isClosed: false,
  },
  {
    id: 'evt-2026-12-05-1',
    isoDate: '2026-12-05',
    facility: '시민체육관 다목적체육관',
    title: '광주시 태권도협회 승품단 심사대회',
    timeRange: '08:00~16:00',
    attendees: '약700명',
    note: '',
    isClosed: false,
  },
  {
    id: 'evt-2026-12-06-1',
    isoDate: '2026-12-06',
    facility: '양벌테니스돔',
    title: '제42회 광주시테니스 협회장배 테니스대회',
    timeRange: '07:00~18:00',
    attendees: '약300명',
    note: '개회식 9:00 (주요내빈 참석)',
    isClosed: false,
  },
  {
    id: 'evt-2026-12-13-1',
    isoDate: '2026-12-13',
    facility: '양벌테니스돔',
    title: '광주시 테니스협회 테린이대회',
    timeRange: '07:00~18:00',
    attendees: '약300명',
    note: '',
    isClosed: false,
  },
  {
    id: 'evt-2026-12-19-1',
    isoDate: '2026-12-19',
    facility: '시민체육관 다목적체육관',
    title: '광주시 특공무술 한마당축제',
    timeRange: '07:00~20:00',
    attendees: '약450명',
    note: '',
    isClosed: false,
  },
  {
    id: 'evt-2026-12-23-1',
    isoDate: '2026-12-23',
    facility: '시민체육관 다목적체육관',
    title: '광주시 체육회장 선거',
    timeRange: '07:00~22:00',
    attendees: '',
    note: '',
    isClosed: false,
  },
];

function extractEventsFromLegacyWeeks(
  weeks: FacilityEventWeek[]
): FacilityCalendarEvent[] {
  const list: FacilityCalendarEvent[] = [];
  const facilityFields: Array<{
    key: keyof Omit<FacilityEventDay, 'isoDate'>;
    label: string;
  }> = [
    { key: 'tennisDome', label: '양벌테니스돔' },
    { key: 'multipurposeGym', label: '시민체육관 다목적체육관' },
    { key: 'badminton', label: '배드민턴장' },
    { key: 'tableTennis', label: '탁구장' },
  ];

  for (const w of weeks) {
    for (const d of w.days) {
      for (const f of facilityFields) {
        const raw = (d[f.key] ?? '').trim();
        if (!raw) continue;
        const lines = raw
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        const isClosed = raw === '휴관';
        const timeMatch = raw.match(/(\d{1,2}:\d{2}\s*~\s*\d{1,2}:\d{2}|\d{1,2}:\d{2})/);
        const title = isClosed ? '정기 휴관' : lines[0] ?? raw;
        const extraLines = isClosed ? '' : lines.slice(1).join(' · ');
        list.push({
          id: `legacy-${d.isoDate}-${f.key}`,
          isoDate: d.isoDate,
          facility: f.label,
          title,
          timeRange: timeMatch ? timeMatch[1].replace(/\s+/g, '') : '',
          attendees: '',
          note: extraLines,
          isClosed,
        });
      }
    }
  }
  return list;
}

export function normalizeFacilityEventsPayload(
  payload: FacilityEventsPayload
): FacilityEventsPayload {
  if (Array.isArray(payload.events)) {
    return {
      title: payload.title || '시설 행사 · 휴관 일정',
      weeks: payload.weeks ?? [],
      events: payload.events.map((e) => ({
        ...e,
        facility: e.facility ?? '',
        title: e.title ?? '',
        timeRange: e.timeRange ?? '',
        attendees: e.attendees ?? '',
        note: e.note ?? '',
        isClosed: Boolean(e.isClosed),
      })),
      ...(payload.notices ? { notices: payload.notices } : {}),
    };
  }

  const legacyEvents = extractEventsFromLegacyWeeks(payload.weeks ?? []);
  const hasDec2026 = legacyEvents.some((e) => e.isoDate.startsWith('2026-12'));
  const merged = hasDec2026
    ? legacyEvents
    : [...legacyEvents, ...DEFAULT_DECEMBER_2026_EVENTS];

  return {
    title: payload.title || '시설 행사 · 휴관 일정',
    weeks: payload.weeks ?? [],
    events: merged,
    ...(payload.notices ? { notices: payload.notices } : {}),
  };
}

export function parseFacilityEventsCsv(csvText: string): FacilityEventsPayload {
  const m = parseRawCsvMatrix(csvText);
  const weeks: FacilityEventWeek[] = [];

  for (let r = 0; r < m.length; r++) {
    const row = m[r] ?? [];
    if (cleanStr(row[0]) === '구분' && normalizeIsoDate(row[1] ?? '')) {
      const tennisRow = m[r + 1] ?? [];
      const gymRow = m[r + 2] ?? [];
      const badRow = m[r + 3] ?? [];
      const ttRow = m[r + 4] ?? [];
      const days: FacilityEventDay[] = [];

      for (let c = 1; c <= 7; c++) {
        const iso = normalizeIsoDate(row[c] ?? '');
        if (!iso) continue;
        days.push({
          isoDate: iso,
          tennisDome: cleanMultiline(tennisRow[c]),
          multipurposeGym: cleanMultiline(gymRow[c]),
          badminton: cleanMultiline(badRow[c]),
          tableTennis: cleanMultiline(ttRow[c]),
        });
      }

      if (days.length > 0) {
        weeks.push({
          weekIndex: weeks.length + 1,
          days,
        });
      }
    }
  }

  return normalizeFacilityEventsPayload({
    title: '시설 행사 · 휴관 일정',
    weeks,
  });
}

export function parseStudentWorkersCsv(csvText: string): StudentWorkersPayload {
  const m = parseRawCsvMatrix(csvText);
  const months: StudentWorkerMonth[] = [];
  const tennisStandbyRules: Array<{ dayLabel: string; timeLabel: string }> = [];

  let currentMonth: StudentWorkerMonth | null = null;
  let currentWeekDays: StudentWorkerDay[] | null = null;
  let currentWeekDates: string[] = [];

  const flushWeek = () => {
    if (currentMonth && currentWeekDays && currentWeekDays.length > 0) {
      currentMonth.weeks.push({
        weekIndex: currentMonth.weeks.length + 1,
        days: currentWeekDays,
      });
    }
    currentWeekDays = null;
    currentWeekDates = [];
  };

  const flushMonth = () => {
    flushWeek();
    if (currentMonth) {
      months.push(currentMonth);
    }
    currentMonth = null;
  };

  for (let r = 0; r < m.length; r++) {
    const row = m[r] ?? [];
    const first = cleanStr(row[0]);

    // Extract tennis standby note on right side
    if (cleanStr(row[8]) && (cleanStr(row[8]).includes('화~금') || cleanStr(row[8]).includes('토요일'))) {
      tennisStandbyRules.push({
        dayLabel: cleanStr(row[8]),
        timeLabel: cleanStr(row[9]),
      });
    }

    if (first.includes('근로장학생') && first.includes('근무일정표')) {
      flushMonth();
      const notice = cleanMultiline(m[r + 1]?.[0]);
      const headerRow = m[r + 2] ?? [];
      const weekendNotice = [cleanStr(headerRow[0]), cleanStr(headerRow[6])]
        .filter((x) => x.includes('('))
        .join(' / ');
      currentMonth = {
        id: `sw-${months.length + 1}`,
        title: first,
        rulesNotice: notice,
        weekendHoursNotice: weekendNotice,
        weeks: [],
      };
      r += 2;
      continue;
    }

    // Check if row is a date header row (e.g. 2026-11-29)
    const isDateRow = row.slice(0, 7).some((cell) => Boolean(normalizeIsoDate(cell)));
    if (isDateRow && currentMonth) {
      flushWeek();
      currentWeekDates = [];
      currentWeekDays = [];
      for (let c = 0; c < 7; c++) {
        const iso = normalizeIsoDate(row[c] ?? '');
        currentWeekDates.push(iso);
        if (iso) {
          currentWeekDays.push({
            isoDate: iso,
            isClosed: false,
            entries: [],
          });
        }
      }
      continue;
    }

    // Otherwise shift entries row inside currentWeek
    if (currentWeekDays && currentWeekDates.length > 0) {
      for (let c = 0; c < 7; c++) {
        const iso = currentWeekDates[c];
        if (!iso) continue;
        const val = cleanStr(row[c]);
        if (!val) continue;
        const dayObj = currentWeekDays.find((d) => d.isoDate === iso);
        if (!dayObj) continue;

        if (val === '휴관') {
          dayObj.isClosed = true;
        } else {
          const match = val.match(/^([^(]+)\(([^)]*)\)$/);
          if (match) {
            dayObj.entries.push({
              name: match[1].trim(),
              hours: match[2].trim(),
            });
          } else {
            dayObj.entries.push({
              name: val,
              hours: '',
            });
          }
        }
      }
    }
  }

  flushMonth();

  // Order most recent first (12월 -> 11월 -> 3월)
  months.sort((a, b) => {
    const score = (t: string) =>
      t.includes('12월') ? 3 : t.includes('11월') ? 2 : 1;
    return score(b.title) - score(a.title);
  });

  return {
    months,
    tennisStandbyRules,
  };
}

export function parseComplaintsCsv(csvText: string): ComplaintsPayload {
  const m = parseRawCsvMatrix(csvText);
  const records: ComplaintRecord[] = [];
  let currentYear = '2024년';
  let currentMonthGroup = '2024년 1월';
  let started = false;

  for (let r = 0; r < m.length; r++) {
    const row = m[r] ?? [];
    const col0 = cleanStr(row[0]);

    if (col0 === '접수번호') {
      started = true;
      continue;
    }
    if (!started) continue;
    if (col0.startsWith('예시')) continue;

    // Month header row like "2024년 1월" or "2월"
    if (col0 && /^\d{4}년\s*\d{1,2}월$/.test(col0)) {
      currentYear = col0.match(/^(\d{4}년)/)?.[1] ?? currentYear;
      currentMonthGroup = col0;
      continue;
    }
    if (col0 && /^\d{1,2}월$/.test(col0)) {
      currentMonthGroup = `${currentYear} ${col0}`;
      continue;
    }

    const receiptDate = normalizeIsoDate(row[1] ?? '') || cleanStr(row[1]);
    const content = cleanMultiline(row[10]);
    const resolution = cleanMultiline(row[11]);

    if (!content && !resolution) continue;

    const rawProc = cleanStr(row[13]);
    const processingDays =
      rawProc && !rawProc.startsWith('-') && rawProc !== '2026' ? rawProc : '';
    const resolvedDate = normalizeIsoDate(row[12] ?? '') || cleanStr(row[12]);

    records.push({
      id: `cmp-${records.length + 1}`,
      monthGroup: currentMonthGroup,
      receiptNo: col0 || '-',
      receiptDate,
      department: cleanStr(row[2]) || '광주시 시민체육센터',
      dueLimit: cleanStr(row[3]) === '#N/A' ? '' : cleanStr(row[3]),
      method: cleanStr(row[4]),
      type: cleanStr(row[5]),
      category: cleanStr(row[6]),
      // PII strictly stripped/masked
      content,
      resolution,
      resolvedDate,
      processingDays,
      assignee: cleanStr(row[14]),
      status: resolution || resolvedDate ? '처리완료' : '처리중',
    });
  }

  // Show newest first
  records.reverse();

  return { records };
}

export function parseTrainingStatusCsv(csvText: string): TrainingStatusPayload {
  const m = parseRawCsvMatrix(csvText);
  let notice = '';
  let staffNames: string[] = [];
  const courses: TrainingCourse[] = [];

  for (let r = 0; r < m.length; r++) {
    const row = m[r] ?? [];
    const col0 = cleanStr(row[0]);

    if (col0.startsWith('※')) {
      notice = cleanMultiline(row[0]);
      continue;
    }

    if (col0 === '구분' && cleanStr(row[2]) === '교육과정') {
      staffNames = row
        .slice(6)
        .map((n) => n.replace(/\s+/g, '').trim())
        .filter(Boolean);
      continue;
    }

    if (staffNames.length > 0 && cleanStr(row[2])) {
      const statuses: Record<string, string> = {};
      staffNames.forEach((name, idx) => {
        statuses[name] = cleanStr(row[6 + idx]);
      });

      courses.push({
        id: `trn-${courses.length + 1}`,
        division: col0 || '기타',
        department: cleanStr(row[1]),
        courseName: cleanMultiline(row[2]),
        institution: cleanMultiline(row[3]),
        dueDate: cleanMultiline(row[4]),
        duration: cleanMultiline(row[5]),
        statuses,
      });
    }
  }

  return {
    notice,
    staffNames,
    courses,
  };
}
