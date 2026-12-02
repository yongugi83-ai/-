import type {
  CourtDailyPayload,
  CourtScheduleRow,
  CourtSheetSyncConfig,
  InstructorContact,
  MultipurposeGymSlot,
  TennisSlotCourt,
  TennisTimeBlock,
} from '../types/portal';
import { parseCourtDailyMatrix } from '../utils/portalCsvParsers';

export const DEFAULT_COURT_SHEET_ID =
  '1nYEbEdz_pUuTZE74v3408DTNThjCfG353wd1glF3bpk';
export const DEFAULT_COURT_SHEET_GID = 1481010393;
export const DEFAULT_COURT_SHEET_NAME = '일일입장 코트 배정표';

export const DEFAULT_COURT_SHEET_CONFIG: CourtSheetSyncConfig = {
  spreadsheetId: DEFAULT_COURT_SHEET_ID,
  sheetName: DEFAULT_COURT_SHEET_NAME,
  gid: DEFAULT_COURT_SHEET_GID,
};

export interface SpreadsheetTabInfo {
  sheetId: number;
  title: string;
}

export interface SheetCellPatch {
  range: string;
  value: string;
  prevValue: string;
  description: string;
}

export interface FetchedCourtSheetResult {
  spreadsheetId: string;
  spreadsheetTitle: string;
  resolvedSheetName: string;
  resolvedGid?: number;
  tabs: SpreadsheetTabInfo[];
  matrix: string[][];
  payload: CourtDailyPayload;
  instructorContacts: InstructorContact[];
}

export class SheetsApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
  }
}

export function extractSpreadsheetInfo(input: string): {
  spreadsheetId: string;
  gid?: number;
} {
  const trimmed = input.trim();
  const idMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  const gidMatch = trimmed.match(/[?#&]gid=(\d+)/);
  return {
    spreadsheetId: idMatch ? idMatch[1] : trimmed,
    gid: gidMatch ? Number(gidMatch[1]) : undefined,
  };
}

export function buildSpreadsheetUrl(
  spreadsheetId: string,
  gid?: number
): string {
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId
  )}/edit`;
  return gid !== undefined ? `${base}#gid=${gid}` : base;
}

export function columnIndexToA1(colIndex: number): string {
  let n = colIndex + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function escapeSheetTitle(sheetName: string): string {
  return `'${sheetName.replace(/'/g, "''")}'`;
}

function toCellRange(sheetName: string, rowIndex: number, colIndex: number): string {
  return `${escapeSheetTitle(sheetName)}!${columnIndexToA1(colIndex)}${rowIndex + 1}`;
}

function cleanStr(val: string | undefined): string {
  return (val ?? '').replace(/\s+/g, ' ').trim();
}

function compactStr(val: string | undefined): string {
  return (val ?? '').replace(/\s+/g, '').trim();
}

async function parseSheetsError(res: Response): Promise<never> {
  let detail = '';
  try {
    const json = (await res.json()) as {
      error?: { message?: string; status?: string };
    };
    detail = json?.error?.message ?? '';
  } catch {
    // ignore parse failure
  }
  if (res.status === 401) {
    throw new SheetsApiError(
      401,
      'Google Sheets 연결 세션이 만료되었습니다. 다시 연결해 주세요.'
    );
  }
  if (res.status === 403) {
    throw new SheetsApiError(
      403,
      detail ||
        '해당 구글 시트에 접근 또는 편집 권한이 없습니다. 시트 공유 권한을 확인해 주세요.'
    );
  }
  if (res.status === 404) {
    throw new SheetsApiError(
      404,
      '구글 시트 또는 지정한 시트 탭을 찾을 수 없습니다. 링크와 탭 이름을 확인해 주세요.'
    );
  }
  throw new SheetsApiError(
    res.status,
    detail || `Google Sheets 요청 실패 (HTTP ${res.status})`
  );
}

export async function fetchSpreadsheetTabs(
  accessToken: string,
  spreadsheetId: string
): Promise<{ title: string; tabs: SpreadsheetTabInfo[] }> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=properties.title,sheets.properties(sheetId,title)`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    await parseSheetsError(res);
  }

  const json = (await res.json()) as {
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  };

  const tabs: SpreadsheetTabInfo[] = (json.sheets ?? [])
    .map((s) => ({
      sheetId: Number(s.properties?.sheetId ?? 0),
      title: String(s.properties?.title ?? ''),
    }))
    .filter((t) => Boolean(t.title));

  return {
    title: json.properties?.title ?? '',
    tabs,
  };
}

export async function fetchCourtDailySheet(
  accessToken: string,
  config: CourtSheetSyncConfig
): Promise<FetchedCourtSheetResult> {
  const spreadsheetId = config.spreadsheetId.trim() || DEFAULT_COURT_SHEET_ID;
  const meta = await fetchSpreadsheetTabs(accessToken, spreadsheetId);

  const requestedName = config.sheetName.trim();
  const matchedTab =
    (requestedName &&
      meta.tabs.find((t) => t.title === requestedName)) ||
    (requestedName &&
      meta.tabs.find(
        (t) => compactStr(t.title) === compactStr(requestedName)
      )) ||
    (config.gid !== undefined &&
      meta.tabs.find((t) => t.sheetId === config.gid)) ||
    meta.tabs[0];

  if (!matchedTab) {
    throw new SheetsApiError(404, '스프레드시트에 읽을 수 있는 시트 탭이 없습니다.');
  }

  const range = `${escapeSheetTitle(matchedTab.title)}!A1:AZ80`;
  const valuesUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`;

  const res = await fetch(valuesUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    await parseSheetsError(res);
  }

  const json = (await res.json()) as { values?: unknown[][] };
  const matrix: string[][] = (json.values ?? []).map((row) =>
    row.map((cell) => (cell === null || cell === undefined ? '' : String(cell)))
  );

  const parsed = parseCourtDailyMatrix(matrix);

  return {
    spreadsheetId,
    spreadsheetTitle: meta.title,
    resolvedSheetName: matchedTab.title,
    resolvedGid: matchedTab.sheetId,
    tabs: meta.tabs,
    matrix,
    payload: parsed.payload,
    instructorContacts: parsed.instructorContacts,
  };
}

interface TennisCellCoord {
  row: number;
  renterCol: number;
  headcountCol: number;
}

function indexTennisSideCoords(
  matrix: string[][],
  timeColA: number,
  courtACol: number,
  timeColB: number,
  courtBCol: number
): Map<string, TennisCellCoord> {
  const coords = new Map<string, TennisCellCoord>();
  let curTimeA = '';
  let curTimeB = '';
  let stopA = false;
  let stopB = false;

  const isStopTitle = (label: string) =>
    label.includes('다목적') ||
    label.includes('체육관') ||
    label.includes('대관') ||
    label.includes('날짜') ||
    label.includes('미결제');

  for (let r = 2; r <= 26 && r < matrix.length; r++) {
    const row = matrix[r] ?? [];
    const tA = cleanStr(row[timeColA]);
    const tB = cleanStr(row[timeColB]);

    if (!stopA) {
      if (tA) {
        if (isStopTitle(tA)) stopA = true;
        else curTimeA = compactStr(tA);
      }
      if (!stopA && curTimeA) {
        const c1 = parseInt(cleanStr(row[courtACol]), 10);
        const c2 = parseInt(cleanStr(row[courtACol + 3]), 10);
        if (!Number.isNaN(c1)) {
          coords.set(`${curTimeA}#${c1}`, {
            row: r,
            renterCol: courtACol + 1,
            headcountCol: courtACol + 2,
          });
        }
        if (!Number.isNaN(c2)) {
          coords.set(`${curTimeA}#${c2}`, {
            row: r,
            renterCol: courtACol + 4,
            headcountCol: courtACol + 5,
          });
        }
      }
    }

    if (!stopB) {
      if (tB) {
        if (isStopTitle(tB)) stopB = true;
        else curTimeB = compactStr(tB);
      }
      if (!stopB && curTimeB && !cleanStr(row[courtBCol]).includes('코트번호')) {
        const c1 = parseInt(cleanStr(row[courtBCol]), 10);
        const c2 = parseInt(cleanStr(row[courtBCol + 3]), 10);
        if (!Number.isNaN(c1)) {
          coords.set(`${curTimeB}#${c1}`, {
            row: r,
            renterCol: courtBCol + 1,
            headcountCol: courtBCol + 2,
          });
        }
        if (!Number.isNaN(c2)) {
          coords.set(`${curTimeB}#${c2}`, {
            row: r,
            renterCol: courtBCol + 4,
            headcountCol: courtBCol + 5,
          });
        }
      }
    }
  }

  return coords;
}

function indexSportRowCoords(matrix: string[][]): Map<string, { row: number; col: number }> {
  const map = new Map<string, { row: number; col: number }>();
  let curWdTime = '';
  let curWeTime = '';

  for (let r = 2; r <= 32 && r < matrix.length; r++) {
    const row = matrix[r] ?? [];
    const wdTime = cleanStr(row[35]);
    if (wdTime) curWdTime = compactStr(wdTime);
    const wdBadCourt = compactStr(row[34]);
    const wdTtCourt = compactStr(row[36]);

    if (wdBadCourt && curWdTime) {
      map.set(`배드민턴|평일|${curWdTime}|${wdBadCourt}`, { row: r, col: 33 });
    }
    if (wdTtCourt && curWdTime) {
      map.set(`탁구|평일|${curWdTime}|${wdTtCourt}`, { row: r, col: 37 });
    }

    const weTime = cleanStr(row[41]);
    if (weTime) curWeTime = compactStr(weTime);
    const weBadCourt = compactStr(row[40]);
    const weTtCourt = compactStr(row[42]);

    if (weBadCourt && curWeTime) {
      map.set(`배드민턴|주말|${curWeTime}|${weBadCourt}`, { row: r, col: 39 });
    }
    if (weTtCourt && curWeTime) {
      map.set(`탁구|주말|${curWeTime}|${weTtCourt}`, { row: r, col: 43 });
    }
  }

  return map;
}

function indexGymRowCoords(matrix: string[][]): Map<string, number> {
  const map = new Map<string, number>();
  for (let r = 22; r <= 36 && r < matrix.length; r++) {
    const row = matrix[r] ?? [];
    const labelA = compactStr(row[0]);
    const labelB = compactStr(row[16]);
    if (labelA && labelA.includes('~')) map.set(labelA, r);
    if (labelB && labelB.includes('~') && !map.has(labelB)) map.set(labelB, r);
  }
  return map;
}

export function buildSingleTennisCourtPatches(
  matrix: string[][],
  sheetName: string,
  dayType: 'weekday' | 'weekend',
  timeLabel: string,
  court: TennisSlotCourt
): SheetCellPatch[] {
  const coords =
    dayType === 'weekday'
      ? indexTennisSideCoords(matrix, 0, 1, 7, 8)
      : indexTennisSideCoords(matrix, 16, 17, 23, 24);

  const key = `${compactStr(timeLabel)}#${court.courtNo}`;
  const loc = coords.get(key);
  if (!loc) return [];

  const patches: SheetCellPatch[] = [];
  const periodLabel = dayType === 'weekday' ? '평일' : '주말';
  const prevRenter = cleanStr(matrix[loc.row]?.[loc.renterCol]);
  const prevHead = cleanStr(matrix[loc.row]?.[loc.headcountCol]);
  const nextRenter = court.renterName.trim();
  const nextHead = court.headcount.trim();

  if (prevRenter !== nextRenter) {
    patches.push({
      range: toCellRange(sheetName, loc.row, loc.renterCol),
      value: nextRenter,
      prevValue: prevRenter,
      description: `테니스 ${periodLabel} ${timeLabel} · ${court.courtNo}번 코트 대관자`,
    });
  }
  if (prevHead !== nextHead) {
    patches.push({
      range: toCellRange(sheetName, loc.row, loc.headcountCol),
      value: nextHead,
      prevValue: prevHead,
      description: `테니스 ${periodLabel} ${timeLabel} · ${court.courtNo}번 코트 인원`,
    });
  }
  return patches;
}

export function buildSingleSportRowPatches(
  matrix: string[][],
  sheetName: string,
  rowItem: CourtScheduleRow
): SheetCellPatch[] {
  const coords = indexSportRowCoords(matrix);
  const key = `${rowItem.sport}|${rowItem.period}|${compactStr(rowItem.timeLabel)}|${compactStr(rowItem.courtNo)}`;
  const loc = coords.get(key);
  if (!loc) return [];

  const prev = cleanStr(matrix[loc.row]?.[loc.col]);
  const next =
    rowItem.userOrClass.trim() === '일일입장/대기'
      ? ''
      : rowItem.userOrClass.trim();
  if (prev === next) return [];

  return [
    {
      range: toCellRange(sheetName, loc.row, loc.col),
      value: next,
      prevValue: prev,
      description: `${rowItem.sport} ${rowItem.period} ${rowItem.timeLabel} · ${rowItem.courtNo}번 코트`,
    },
  ];
}

export function buildSingleGymSlotPatches(
  matrix: string[][],
  sheetName: string,
  slot: MultipurposeGymSlot
): SheetCellPatch[] {
  const gymRows = indexGymRowCoords(matrix);
  const rowIdx = gymRows.get(compactStr(slot.timeLabel));
  if (rowIdx === undefined) return [];

  const patches: SheetCellPatch[] = [];
  const checks: Array<{ col: number; label: string; nextVal: string }> = [
    { col: 2, label: '평일 대관', nextVal: slot.weekdayRental.trim() },
    { col: 4, label: '평일 강좌', nextVal: slot.weekdayClass.trim() },
    { col: 18, label: '주말 대관', nextVal: slot.weekendRental.trim() },
  ];

  for (const item of checks) {
    const prev = (matrix[rowIdx]?.[item.col] ?? '').replace(/\r/g, '').trim();
    if (prev !== item.nextVal) {
      patches.push({
        range: toCellRange(sheetName, rowIdx, item.col),
        value: item.nextVal,
        prevValue: prev,
        description: `다목적체육관 ${slot.timeLabel} · ${item.label}`,
      });
    }
  }
  return patches;
}

export function buildActiveDayPushPatches(
  matrix: string[][],
  sheetName: string,
  args: {
    selectedDateIso?: string;
    dayType: 'weekday' | 'weekend';
    tennisBlocks: TennisTimeBlock[];
    badmintonRows: CourtScheduleRow[];
    tableTennisRows: CourtScheduleRow[];
    multipurposeGym: MultipurposeGymSlot[];
  }
): SheetCellPatch[] {
  const patches: SheetCellPatch[] = [];
  const periodLabel = args.dayType === 'weekday' ? '평일' : '주말';

  // Optional date cell update (N1 for weekday, AD1 for weekend)
  if (args.selectedDateIso && /^\d{4}-\d{2}-\d{2}$/.test(args.selectedDateIso)) {
    const [y, m, d] = args.selectedDateIso.split('-');
    const formatted = `${y}. ${Number(m)}. ${Number(d)}`;
    const dateCol = args.dayType === 'weekday' ? 13 : 29;
    const prevDate = cleanStr(matrix[0]?.[dateCol]);
    if (prevDate !== formatted) {
      patches.push({
        range: toCellRange(sheetName, 0, dateCol),
        value: formatted,
        prevValue: prevDate,
        description: `테니스 ${periodLabel} 기준 날짜`,
      });
    }
  }

  for (const block of args.tennisBlocks) {
    if (block.isMaintenance) continue;
    for (const court of block.courts) {
      patches.push(
        ...buildSingleTennisCourtPatches(
          matrix,
          sheetName,
          args.dayType,
          block.timeLabel,
          court
        )
      );
    }
  }

  for (const row of [...args.badmintonRows, ...args.tableTennisRows]) {
    if (row.period !== periodLabel) continue;
    patches.push(...buildSingleSportRowPatches(matrix, sheetName, row));
  }

  for (const slot of args.multipurposeGym) {
    patches.push(...buildSingleGymSlotPatches(matrix, sheetName, slot));
  }

  return patches;
}

export async function executeCourtSheetWritePlan(
  accessToken: string,
  spreadsheetId: string,
  patches: SheetCellPatch[]
): Promise<{ totalUpdatedCells: number }> {
  if (patches.length === 0) {
    return { totalUpdatedCells: 0 };
  }

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values:batchUpdate`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: patches.map((p) => ({
        range: p.range,
        values: [[p.value]],
      })),
    }),
  });

  if (!res.ok) {
    await parseSheetsError(res);
  }

  const json = (await res.json()) as { totalUpdatedCells?: number };
  return {
    totalUpdatedCells: json.totalUpdatedCells ?? patches.length,
  };
}
