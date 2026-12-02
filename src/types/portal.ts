import type { ParsedScheduleData, ShiftTimeRule } from './schedule';

export type UserRole = 'main_admin' | 'sub_admin' | 'viewer';

export type PortalSection =
  | 'today'
  | 'monthly'
  | 'staff'
  | 'daily_work_log'
  | 'warehouse_inventory'
  | 'staff_community'
  | 'lost_found'
  | 'court_daily'
  | 'facility_events'
  | 'tennis_broadcast'
  | 'student_workers'
  | 'complaints'
  | 'training_status'
  | 'csv'
  | 'admin_roles'
  | 'manual';

export type TennisVoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type BroadcastStopMode = 'count' | 'duration' | 'both';

export type BroadcastEngineMode = 'ai_tts' | 'browser_speech';

export interface TennisBroadcastRuleConfig {
  enabled: boolean;
  text: string;
  voiceName: TennisVoiceName;
  voiceStyle: string;
  chimeEnabled: boolean;
  stopMode: BroadcastStopMode;
  repeatCount: number;
  maxDurationSec: number;
  intervalSec: number;
  audioHash?: string;
}

export interface TennisBroadcastSlot {
  id: string;
  label: string;
  startTime: string;
  endTime: string;
  enabled: boolean;
}

export interface TennisBroadcastRemoteTrigger {
  triggerId: string;
  action: 'play_pre_end' | 'play_on_end' | 'play_manual' | 'stop_now';
  text?: string;
  voiceName?: TennisVoiceName;
  voiceStyle?: string;
  chimeEnabled?: boolean;
  stopMode?: BroadcastStopMode;
  repeatCount?: number;
  maxDurationSec?: number;
  intervalSec?: number;
  audioHash?: string;
  issuedAt: string;
  issuedBy: string;
}

export interface TennisBroadcastPayload {
  masterEnabled: boolean;
  skipOnClosedDays: boolean;
  engineMode: BroadcastEngineMode;
  volume: number;
  preEndConfig: TennisBroadcastRuleConfig;
  onEndConfig: TennisBroadcastRuleConfig;
  weekdaySlots: TennisBroadcastSlot[];
  weekendSlots: TennisBroadcastSlot[];
  remoteCommand?: TennisBroadcastRemoteTrigger;
}

export type AdminRoleLevel = 'main_admin' | 'sub_admin';

export type MenuPermissionKey =
  | 'work_schedule'
  | 'daily_work_log'
  | 'staff_roster'
  | 'staff_community'
  | 'lost_found'
  | 'warehouse_inventory'
  | 'court_daily'
  | 'tennis_broadcast'
  | 'facility_events'
  | 'student_workers'
  | 'complaints'
  | 'training_status'
  | 'csv_manager';

export type MenuPermissionMap = Partial<Record<MenuPermissionKey, boolean>>;

export interface MenuPermissionDef {
  key: MenuPermissionKey;
  group: '근무 일정 관리' | '센터 운영 현황' | '데이터 관리';
  label: string;
  shortLabel: string;
  description: string;
}

export const MENU_PERMISSION_DEFS: readonly MenuPermissionDef[] = [
  {
    key: 'work_schedule',
    group: '근무 일정 관리',
    label: '근무표 · 출퇴근 관리',
    shortLabel: '근무표',
    description: '일일/월간 근무표 셀 수정, 출퇴근 기준 편집, 상단 공지 작성, 월 추가·삭제',
  },
  {
    key: 'daily_work_log',
    group: '근무 일정 관리',
    label: '일일 업무일지 결재·삭제',
    shortLabel: '업무일지 결재',
    description: '6개 팀 업무일지 확인 결재(승인), 전체 목록 조회 및 삭제',
  },
  {
    key: 'staff_roster',
    group: '근무 일정 관리',
    label: '직원 명단 · 통계 · 연락처',
    shortLabel: '직원·통계',
    description: '전체 근무·휴가 통계 열람, 직원 추가·수정·직급 변경·삭제 및 연락처 편집',
  },
  {
    key: 'staff_community',
    group: '센터 운영 현황',
    label: '직원 커뮤니티 관리',
    shortLabel: '커뮤니티',
    description: '공지사항 작성·상단 고정, 건의사항 처리 상태 변경, 게시글 삭제',
  },
  {
    key: 'lost_found',
    group: '센터 운영 현황',
    label: '분실물 관리(관리자)',
    shortLabel: '분실물',
    description: '폐기 완료 건 수정, 분실물 영구 삭제, 보관기간·안내 문구 설정',
  },
  {
    key: 'warehouse_inventory',
    group: '센터 운영 현황',
    label: '창고 재고 관리(입고·마스터)',
    shortLabel: '창고 재고',
    description: '입고·일괄 입고·재고 수량 조정, 5개 창고 품목 마스터 추가·수정·삭제',
  },
  {
    key: 'court_daily',
    group: '센터 운영 현황',
    label: '코트 배정표 · 강사 연락처',
    shortLabel: '코트·강사',
    description: '코트·강습·미납·메모 편집, Google Sheets 연동, 강사 연락처 열람·편집',
  },
  {
    key: 'tennis_broadcast',
    group: '센터 운영 현황',
    label: '테니스장 안내방송 관리',
    shortLabel: '안내방송',
    description: '안내방송 메뉴 표시, 방송 문구·스케줄 편집, AI 음성 생성 및 송출',
  },
  {
    key: 'facility_events',
    group: '센터 운영 현황',
    label: '시설 행사 · 휴관 일정',
    shortLabel: '시설 행사',
    description: '시설 행사·대관·휴관 일정 추가·수정·삭제',
  },
  {
    key: 'student_workers',
    group: '센터 운영 현황',
    label: '근로장학생 일정 관리',
    shortLabel: '근로장학생',
    description: '근로장학생 월별 근무 일정 추가·수정·삭제',
  },
  {
    key: 'complaints',
    group: '센터 운영 현황',
    label: '민원접수처리부 관리',
    shortLabel: '민원처리부',
    description: '민원 신규 접수 등록, 처리 결과 수정·삭제',
  },
  {
    key: 'training_status',
    group: '센터 운영 현황',
    label: '필수 교육 · 수료증 검수',
    shortLabel: '필수 교육',
    description: '전체 이수 매트릭스 편집, 수료증 확인 대기함 승인·반려·삭제, ZIP 취합',
  },
  {
    key: 'csv_manager',
    group: '데이터 관리',
    label: 'CSV 업로드 · 초기화',
    shortLabel: 'CSV 관리',
    description: '각 메뉴 CSV 일괄 업로드 및 초기 원본 데이터 복원',
  },
] as const;

export const ALL_MENU_PERMISSION_KEYS: readonly MenuPermissionKey[] =
  MENU_PERMISSION_DEFS.map((d) => d.key);

export interface SubAdminRecord {
  email: string;
  name: string;
  note: string;
  grantedBy: string;
  active: boolean;
  roleLevel?: AdminRoleLevel;
  broadcastAllowed?: boolean;
  permissions?: MenuPermissionMap;
}

export interface TennisSlotCourt {
  courtNo: number;
  renterName: string;
  headcount: string;
}

export interface TennisTimeBlock {
  id: string;
  timeLabel: string;
  isMaintenance?: boolean;
  courts: TennisSlotCourt[];
  entryCount?: string;
  emptyCourtCount?: string;
}

export interface CourtScheduleRow {
  id: string;
  sport: '배드민턴' | '탁구';
  period: '평일' | '주말';
  timeLabel: string;
  courtNo: string;
  userOrClass: string;
  rentalName: string;
}

export interface MultipurposeGymSlot {
  id: string;
  timeLabel: string;
  weekdayRental: string;
  weekdayClass: string;
  weekendRental: string;
}

export interface UnpaidCourtEntry {
  id: string;
  dateText: string;
  courtNo: string;
  renterName: string;
  headcount: string;
  note: string;
}

export interface InstructorContact {
  id: string;
  name: string;
  sport: string;
  phone: string;
}

export interface StaffContactInfo {
  name: string;
  phone: string;
  email: string;
}

export interface CourtDayRecord {
  isoDate: string;
  tennisBlocks?: TennisTimeBlock[];
  badmintonRows?: CourtScheduleRow[];
  tableTennisRows?: CourtScheduleRow[];
  multipurposeGym?: MultipurposeGymSlot[];
  unpaidList?: UnpaidCourtEntry[];
  facilityNotes?: string[];
  copiedFromDate?: string;
  updatedAtText?: string;
}

export interface CourtSheetSyncConfig {
  spreadsheetId: string;
  sheetName: string;
  gid?: number;
  lastSyncedAt?: string;
  lastSyncedBy?: string;
  lastPushedAt?: string;
  lastPushedBy?: string;
}

export interface CourtDailyPayload {
  dateLabel: string;
  tennisWeekday: TennisTimeBlock[];
  tennisWeekend: TennisTimeBlock[];
  badmintonRows: CourtScheduleRow[];
  tableTennisRows: CourtScheduleRow[];
  multipurposeGym: MultipurposeGymSlot[];
  unpaidList: UnpaidCourtEntry[];
  facilityNotes: string[];
  summaryCounts: {
    weekday: { badminton: number; tableTennis: number; tennis: number; gym: number };
    weekend: { badminton: number; tableTennis: number; tennis: number; gym: number };
  };
  instructorPublicNames: Array<{ id: string; name: string; sport: string }>;
  dailyRecords?: Record<string, CourtDayRecord>;
  sheetSync?: CourtSheetSyncConfig;
}

export interface FacilityEventDay {
  isoDate: string;
  tennisDome: string;
  multipurposeGym: string;
  badminton: string;
  tableTennis: string;
}

export interface FacilityEventWeek {
  weekIndex: number;
  days: FacilityEventDay[];
}

export interface FacilityCalendarEvent {
  id: string;
  isoDate: string;
  facility: string;
  title: string;
  timeRange: string;
  attendees: string;
  note: string;
  isClosed?: boolean;
}

export interface NoticeEntry {
  text: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface PortalNoticeConfig {
  pinned?: NoticeEntry;
  daily?: Record<string, NoticeEntry>;
}

export interface FacilityEventsPayload {
  title: string;
  weeks: FacilityEventWeek[];
  events?: FacilityCalendarEvent[];
  notices?: PortalNoticeConfig;
}

export interface StudentWorkerEntry {
  name: string;
  hours: string;
}

export interface StudentWorkerDay {
  isoDate: string;
  isClosed: boolean;
  entries: StudentWorkerEntry[];
}

export interface StudentWorkerMonth {
  id: string;
  title: string;
  rulesNotice: string;
  weekendHoursNotice: string;
  weeks: Array<{
    weekIndex: number;
    days: StudentWorkerDay[];
  }>;
}

export interface StudentWorkersPayload {
  months: StudentWorkerMonth[];
  tennisStandbyRules: Array<{ dayLabel: string; timeLabel: string }>;
}

export interface ComplaintRecord {
  id: string;
  monthGroup: string;
  receiptNo: string;
  receiptDate: string;
  department: string;
  dueLimit: string;
  method: string;
  type: string;
  category: string;
  content: string;
  resolution: string;
  resolvedDate: string;
  processingDays: string;
  assignee: string;
  status: '처리완료' | '처리중';
}

export interface ComplaintsPayload {
  records: ComplaintRecord[];
}

export interface TrainingCourse {
  id: string;
  division: string;
  department: string;
  courseName: string;
  institution: string;
  dueDate: string;
  duration: string;
  statuses: Record<string, string>;
}

export interface TrainingStatusPayload {
  notice: string;
  staffNames: string[];
  courses: TrainingCourse[];
}

export type TrainingCertificateStatus = 'pending' | 'approved' | 'rejected';
export type TrainingCertificateSourceType = 'image' | 'pdf';

export interface TrainingCertificateRecord {
  certId: string;
  courseId: string;
  courseName: string;
  staffId: string;
  staffName: string;
  completionDate: string;
  originalFileName: string;
  sourceType: TrainingCertificateSourceType;
  fileDataUrl: string;
  note: string;
  status: TrainingCertificateStatus;
  reviewedBy: string;
  reviewedAt: string;
  rejectReason: string;
  createdAtText?: string;
  updatedAtText?: string;
  updatedAtMs?: number;
}

export type WorkLogTeamId =
  | 'cleaning_m'
  | 'cleaning_f'
  | 'facility'
  | 'electric'
  | 'desk'
  | 'general';

export interface WorkLogRow {
  id: string;
  timeLabel: string;
  content: string;
  workers: string[];
  isMealRow?: boolean;
}

export interface DailyWorkLogRecord {
  logId: string;
  date: string;
  teamId: WorkLogTeamId;
  title: string;
  isFamilyDay: boolean;
  rows: WorkLogRow[];
  supplyNote: string;
  updatedByName: string;
  approvedBy?: string;
  approvedAt?: string;
  updatedAtText?: string;
}

export interface WorkLogPhrasesDoc {
  teamId: WorkLogTeamId;
  phrases: string[];
  updatedByName: string;
}

export interface WarehouseLocation {
  id: string;
  name: string;
  description: string;
  zones: string[];
  sortOrder: number;
}

export interface WarehouseItem {
  id: string;
  warehouseId: string;
  areaGroup: string;
  zone: string;
  name: string;
  unit: string;
  baseMonth: string;
  baseQty: number;
  minStock: number;
  note: string;
  sortOrder: number;
  active: boolean;
  hasPhoto?: boolean;
}

export interface WarehouseItemPhotoRecord {
  itemId: string;
  warehouseId: string;
  photoDataUrl: string;
  updatedDate: string;
  updatedByName: string;
}

export interface WarehouseCatalogPayload {
  warehouses: WarehouseLocation[];
  items: WarehouseItem[];
}

export type WarehouseTxnType = 'in' | 'out' | 'adjust';

export interface WarehouseTxnRecord {
  txnId: string;
  date: string;
  month: string;
  warehouseId: string;
  itemId: string;
  itemName: string;
  unit: string;
  zone: string;
  type: WarehouseTxnType;
  qty: number;
  usagePlace: string;
  teamId: string;
  staffName: string;
  note: string;
  cancelled: boolean;
  cancelledBy?: string;
  createdAtText?: string;
}

export type CommunityCategory =
  | 'notice'
  | 'handover'
  | 'facility_report'
  | 'suggestion';

export type CommunityPriority = 'normal' | 'urgent';

export type CommunityPostStatus =
  | 'open'
  | 'acknowledged'
  | 'in_progress'
  | 'planned'
  | 'resolved'
  | 'hold';

export interface CommunityComment {
  id: string;
  authorName: string;
  text: string;
  createdAtText: string;
}

export interface CommunityPostRecord {
  postId: string;
  category: CommunityCategory;
  title: string;
  content: string;
  authorName: string;
  targetTeam: string;
  location: string;
  priority: CommunityPriority;
  pinned: boolean;
  status: CommunityPostStatus;
  resolvedBy: string;
  resolvedNote: string;
  resolvedPhoto: string;
  photos: string[];
  readBy: string[];
  comments: CommunityComment[];
  date: string;
  createdAtText?: string;
  updatedAtText?: string;
}

export type LostItemStatus = 'stored' | 'returned' | 'disposed';

export interface LostItemRecord {
  itemId: string;
  title: string;
  location: string;
  locationDetail: string;
  foundDate: string;
  storagePlace: string;
  description: string;
  photoDataUrl: string;
  hidePhoto: boolean;
  isPublic: boolean;
  status: LostItemStatus;
  returnedDate: string;
  createdAtText?: string;
  updatedAtText?: string;
}

export interface LostItemPrivateRecord {
  itemId: string;
  finderName: string;
  internalMemo: string;
  privatePhotoDataUrl: string;
  claimerName: string;
  claimerContactHint: string;
  handedOverBy: string;
  updatedAtText?: string;
}

export interface LostFoundSettingsPayload {
  contactPhone: string;
  retentionDays: number;
  retentionLabel: string;
  pickupLocation: string;
  pickupGuide: string;
  disposalNotice: string;
  returnedVisibleDays: number;
}

export interface PilotSettingsPayload {
  enabled: boolean;
  periodLabel: string;
  bannerMessage: string;
}

export type PilotFeedbackCategory = 'bug' | 'ui' | 'feature' | 'ok';

export type PilotFeedbackStatus = 'open' | 'reviewing' | 'resolved' | 'wontfix';

export type PilotChecklistStepId =
  | 'pin_check'
  | 'today_schedule'
  | 'work_log'
  | 'training_view'
  | 'feedback_done';

export interface PilotFeedbackRecord {
  feedbackId: string;
  category: PilotFeedbackCategory;
  menuId: string;
  menuLabel: string;
  deviceType: 'mobile' | 'desktop';
  content: string;
  photoDataUrl: string;
  authorName: string;
  authorStaffId: string;
  date: string;
  status: PilotFeedbackStatus;
  adminReply: string;
  handledBy: string;
  createdAtText?: string;
  updatedAtText?: string;
}

export interface PilotChecklistRecord {
  staffId: string;
  staffName: string;
  completedSteps: PilotChecklistStepId[];
  completedCount: number;
  allCompleted: boolean;
  lastUpdatedDate: string;
  updatedAtText?: string;
}

export type BuiltinAlarmSoundId =
  | 'chime_soft'
  | 'bell_clear'
  | 'marimba_up'
  | 'pulse_urgent'
  | 'crystal_drop'
  | 'fanfare_notice';

export type AlarmChannelKey =
  | 'staff_community'
  | 'lost_found'
  | 'complaints'
  | 'facility_events'
  | 'pilot_feedback';

export interface AlarmSettingsPayload {
  enabled: boolean;
  soundEnabled: boolean;
  mobileSoundEnabled: boolean;
  pcSoundEnabled: boolean;
  pcPopupEnabled: boolean;
  mobileBannerEnabled: boolean;
  vibrateEnabled: boolean;
  volume: number;
  selectedSoundType: 'builtin' | 'custom';
  builtinSoundId: BuiltinAlarmSoundId;
  customSoundId: string;
  channels: Record<AlarmChannelKey, boolean>;
  communityUrgentOnly: boolean;
}

export interface PortalAlarmSoundRecord {
  soundId: string;
  name: string;
  mimeType: string;
  audioDataUrl: string;
  fileSizeBytes: number;
  uploadedDate: string;
  uploadedByName: string;
  createdAtText?: string;
}

export interface PortalAlertItem {
  id: string;
  channel: AlarmChannelKey;
  targetTab: PortalSection;
  badge: string;
  title: string;
  body: string;
  authorName?: string;
  urgent?: boolean;
  createdAtMs: number;
  timeText: string;
  read: boolean;
}

export interface PortalAllState {
  workSchedule: ParsedScheduleData;
  shiftRules: ShiftTimeRule[];
  courtDaily: CourtDailyPayload;
  facilityEvents: FacilityEventsPayload;
  tennisBroadcast: TennisBroadcastPayload;
  studentWorkers: StudentWorkersPayload;
  complaints: ComplaintsPayload;
  trainingStatus: TrainingStatusPayload;
}
