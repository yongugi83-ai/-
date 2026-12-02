export type ShiftRowKey =
  | 'duty'
  | 'facilityRegular'
  | 'deskStaggered'
  | 'deskRegular'
  | 'cleaningStaggered'
  | 'cleaningRegular';

export type ShiftSlot = 'am' | 'pm';

export type DepartmentFilter =
  | 'all'
  | 'duty'
  | 'facility'
  | 'desk'
  | 'cleaning';

export type ViewTab = 'today' | 'weekly' | 'monthly' | 'staff' | 'csv';

export interface StaffEntry {
  name: string;
  note?: string;
  isLeave?: boolean;
}

export interface CellData {
  raw: string;
  isClosed: boolean;
  entries: StaffEntry[];
}

export interface DaySchedule {
  rawDate: string;
  isoDate: string;
  dayOfWeekIndex: number; // 0 (Sun) - 6 (Sat)
  dayLabel: string;
  duty: CellData;
  facilityRegular: CellData;
  deskStaggeredAm: CellData;
  deskStaggeredPm: CellData;
  deskRegular: CellData;
  cleaningStaggeredAm: CellData;
  cleaningStaggeredPm: CellData;
  cleaningRegular: CellData;
}

export interface WeekSchedule {
  weekIndex: number;
  startDate: string;
  endDate: string;
  label: string;
  days: DaySchedule[];
}

export const STAFF_RANKS = [
  '사장',
  '본부장',
  '센터장',
  '국장',
  '팀장',
  '부장',
  '차장',
  '과장',
  '대리',
  '선임',
  '주임',
  '학생',
  '외부인사',
] as const;

export type StaffRank = (typeof STAFF_RANKS)[number];

export const STAFF_DEPARTMENTS = [
  '시설·당직',
  '전기·당직',
  '안내데스크',
  '환경관리',
  '일반사무관리',
  '근로장학생',
] as const;

export type StaffDepartment = (typeof STAFF_DEPARTMENTS)[number];

export interface RosterGroup {
  facilityDuty: string[];
  electricalDuty?: string[];
  desk: string[];
  cleaning: string[];
  generalAdmin?: string[];
  studentWorkers?: string[];
  publicStadium?: string[];
}

export interface ParsedScheduleData {
  weeks: WeekSchedule[];
  allDays: DaySchedule[];
  roster: RosterGroup;
  rosterRanks?: Record<string, StaffRank>;
  dateRange: {
    start: string;
    end: string;
  };
}

export interface ShiftTimeRule {
  id: string;
  label: string;
  department: string;
  startTime: string;
  endTime: string;
  note: string;
}

export interface StaffShiftRecord {
  isoDate: string;
  dayLabel: string;
  dayOfWeekIndex: number;
  roleLabel: string;
  slotLabel: string;
  category: 'duty' | 'facility' | 'desk' | 'cleaning' | 'general_admin' | 'student_worker';
  note?: string;
  isLeave?: boolean;
}

export interface StaffSummary {
  name: string;
  rank?: StaffRank;
  department: StaffDepartment;
  totalDays: number;
  dutyCount: number;
  regularCount: number;
  staggeredAmCount: number;
  staggeredPmCount: number;
  weekendCount: number;
  leaveCount: number;
  records: StaffShiftRecord[];
}
