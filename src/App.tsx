import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Database, Download, KeyRound, Lock, Menu, RefreshCw, X } from 'lucide-react';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  CLIENT_BUILD_ID,
  fetchServerAppVersion,
  forceHardRefreshApp,
  hasAutoRefreshedForVersion,
  markAutoRefreshedForVersion,
  stripCacheBustParam,
} from './utils/appRefresh';
import {
  INITIAL_INSTRUCTOR_CONTACTS,
  INITIAL_PORTAL_DATA,
} from './data/initialPortalData';
import { useAuth } from './context/AuthContext';
import {
  saveInstructorContacts,
  savePortalModule,
  saveStaffContacts,
  subscribeInstructorContacts,
  subscribePortalModule,
  subscribeStaffContacts,
  type PortalModuleId,
  type PortalModuleMeta,
} from './services/portalSync';
import type {
  AlarmSettingsPayload,
  CommunityPostRecord,
  ComplaintsPayload,
  CourtDailyPayload,
  FacilityEventsPayload,
  InstructorContact,
  LostFoundSettingsPayload,
  LostItemRecord,
  PilotChecklistRecord,
  PilotFeedbackRecord,
  PilotSettingsPayload,
  PortalAlarmSoundRecord,
  PortalAlertItem,
  PortalNoticeConfig,
  PortalSection,
  StaffContactInfo,
  StudentWorkersPayload,
  TennisBroadcastPayload,
  TrainingStatusPayload,
  WarehouseCatalogPayload,
  WarehouseTxnRecord,
} from './types/portal';
import { INITIAL_WAREHOUSE_CATALOG } from './data/warehouseAndWorkLogData';
import { subscribeWarehouseTxns } from './services/opsSync';
import {
  DEFAULT_LOST_FOUND_SETTINGS,
  normalizeLostFoundSettings,
  subscribeCommunityPosts,
  subscribeLostItems,
} from './services/communityLostSync';
import {
  DEFAULT_PILOT_SETTINGS,
  normalizePilotSettings,
  subscribeAllPilotChecklists,
  subscribeMyPilotChecklist,
  subscribePilotFeedback,
} from './services/pilotFeedbackSync';
import {
  DEFAULT_ALARM_SETTINGS,
  normalizeAlarmSettings,
  subscribePortalAlarmSounds,
  wasLocallyCreatedAlertId,
} from './services/alarmSync';
import {
  isAlarmAudioUnlocked,
  isLikelyMobileDevice,
  playConfiguredAlarmSound,
  showBrowserSystemNotification,
  triggerMobileVibration,
  unlockAlarmAudio,
} from './utils/alarmSoundEngine';
import { toStaffId } from './services/staffPinAuth';
import type {
  CellData,
  ParsedScheduleData,
  ShiftTimeRule,
  StaffRank,
  StaffSummary,
} from './types/schedule';
import {
  buildMonthWeekSlices,
  buildStaffSummaries,
  exportScheduleToCsv,
  formatMonthLabel,
  getAvailableYearMonths,
  getMonthRange,
  normalizeScheduleToFullMonths,
  parseScheduleCsv,
  resolveDefaultYearMonth,
  serializeCellEntries,
} from './utils/csvParser';
import {
  normalizeFacilityEventsPayload,
  parseComplaintsCsv,
  parseCourtDailyCsv,
  parseFacilityEventsCsv,
  parseStudentWorkersCsv,
  parseTrainingStatusCsv,
  sanitizeCourtDailyPayload,
} from './utils/portalCsvParsers';
import { AdminRolesView } from './components/AdminRolesView';
import { CellEditModal, type EditCellTarget } from './components/CellEditModal';
import { ChangeStaffPinModal } from './components/ChangeStaffPinModal';
import { ComplaintsView } from './components/ComplaintsView';
import { CourtDailyView } from './components/CourtDailyView';
import { CsvManagerView, type CsvModuleTarget } from './components/CsvManagerView';
import { DailyWorkLogView } from './components/DailyWorkLogView';
import { FacilityEventsView } from './components/FacilityEventsView';
import { HelpManualView } from './components/HelpManualView';
import { LostAndFoundView } from './components/LostAndFoundView';
import { MonthlyScheduleView } from './components/MonthlyScheduleView';
import {
  PilotFeedbackWidget,
  PilotTopBanner,
  type PilotModalTab,
} from './components/PilotFeedbackWidget';
import {
  NotificationBellButton,
  NotificationCenterDrawer,
  NotificationToastStack,
} from './components/PortalNotificationCenter';
import { PublicLostFoundView } from './components/PublicLostFoundView';
import { Sidebar } from './components/Sidebar';
import { StaffCommunityView } from './components/StaffCommunityView';
import { StaffLoginGate } from './components/StaffLoginGate';
import { StaffRosterView } from './components/StaffRosterView';
import { StudentWorkersView } from './components/StudentWorkersView';
import { TennisBroadcastView } from './components/TennisBroadcastView';
import { TodayBriefingView } from './components/TodayBriefingView';
import { TrainingStatusView } from './components/TrainingStatusView';
import { WarehouseInventoryView } from './components/WarehouseInventoryView';

const SECTION_TITLES: Record<PortalSection, string> = {
  today: '일일 근무 현황',
  daily_work_log: '일일 업무일지',
  monthly: '월간 근무표',
  staff: '직원별 조회 · 통계',
  staff_community: '직원 커뮤니티',
  lost_found: '분실물 관리',
  warehouse_inventory: '창고 재고 관리',
  court_daily: '일일입장 코트 배정표',
  tennis_broadcast: '테니스장 안내방송 관리',
  facility_events: '시설 행사 · 휴관 일정',
  student_workers: '근로장학생 일정',
  complaints: '민원접수처리부',
  training_status: '필수 교육 이수 현황',
  csv: 'CSV 업로드 · 내보내기',
  admin_roles: '권한 · 부관리자 관리',
  manual: '사용 안내 매뉴얼',
};

const MODULE_TITLES: Record<PortalModuleId, string> = {
  work_schedule: '직원 근무표',
  shift_rules: '출퇴근 시간 기준',
  court_daily: '일일입장 코트 배정표',
  tennis_broadcast: '테니스장 안내방송 관리',
  facility_events: '시설 행사 · 휴관 일정',
  student_workers: '근로장학생 근무일정표',
  complaints: '민원접수처리부',
  training_status: '필수 교육 이수 현황',
  warehouse_catalog: '창고 재고 품목 (5개 창고)',
  lost_found_settings: '분실물 안내 · 보관기간 설정',
  pilot_settings: '시범운영 제보 · 체험 설정',
  alarm_settings: '통합 실시간 알림 · 알람소리 설정',
};

const VIEWER_NAME_STORAGE_KEY = 'civic_gym_viewer_name_v1';
const ACTIVE_TAB_STORAGE_KEY = 'civic_gym_active_tab_v1';
const PILOT_SETTINGS_STORAGE_KEY = 'civic_gym_pilot_settings_v1';
const LOCAL_ALARM_MUTE_STORAGE_KEY = 'civic_gym_local_alarm_mute_v1';
const VALID_PORTAL_TABS = new Set<PortalSection>(
  Object.keys(SECTION_TITLES) as PortalSection[]
);

function loadCachedPilotSettings(): PilotSettingsPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PILOT_SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    return normalizePilotSettings(JSON.parse(raw) as Partial<PilotSettingsPayload>);
  } catch {
    return null;
  }
}

function saveCachedPilotSettings(settings: PilotSettingsPayload): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PILOT_SETTINGS_STORAGE_KEY,
      JSON.stringify(settings)
    );
  } catch {
    // ignore storage errors
  }
}

function parseValidTab(raw: string | null | undefined): PortalSection | null {
  if (!raw) return null;
  const trimmed = raw.trim() as PortalSection;
  return VALID_PORTAL_TABS.has(trimmed) ? trimmed : null;
}

type PortalOverlayKind = 'sidebar' | 'pilot' | 'edit' | 'pin' | 'notifications';

interface PortalHistoryState {
  portalApp: true;
  kind: 'exit' | 'tab' | 'overlay';
  tab: PortalSection;
  overlay?: PortalOverlayKind;
  seq: number;
}

function buildTabUrl(tab: PortalSection): string {
  const url = new URL(window.location.href);
  if (tab === 'today') {
    url.searchParams.delete('tab');
  } else {
    url.searchParams.set('tab', tab);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

function isPortalHistoryState(state: unknown): state is PortalHistoryState {
  if (!state || typeof state !== 'object') return false;
  const s = state as Partial<PortalHistoryState>;
  return (
    s.portalApp === true &&
    (s.kind === 'exit' || s.kind === 'tab' || s.kind === 'overlay') &&
    typeof s.seq === 'number' &&
    typeof s.tab === 'string' &&
    VALID_PORTAL_TABS.has(s.tab as PortalSection)
  );
}

function hasUserActivation(): boolean {
  if (typeof navigator === 'undefined') return true;
  const nav = navigator as Navigator & {
    userActivation?: { isActive: boolean; hasBeenActive: boolean };
  };
  if (!nav.userActivation) return true;
  return nav.userActivation.isActive;
}

function loadInitialActiveTab(): PortalSection {
  if (typeof window === 'undefined') return 'today';
  try {
    const fromUrl = parseValidTab(
      new URLSearchParams(window.location.search).get('tab')
    );
    if (fromUrl) return fromUrl;
  } catch {
    // ignore URL parse error
  }
  try {
    const fromSession = parseValidTab(
      window.sessionStorage.getItem(ACTIVE_TAB_STORAGE_KEY)
    );
    if (fromSession) return fromSession;
  } catch {
    // ignore storage access error
  }
  return 'today';
}

function normalizeStaffKey(raw: string): string {
  return raw.replace(/\s+/g, '').trim();
}

function matchStaffNameFromList(candidate: string, names: string[]): string {
  const clean = normalizeStaffKey(candidate);
  if (!clean) return '';
  const exact = names.find((n) => normalizeStaffKey(n) === clean);
  if (exact) return exact;
  if (clean.length >= 2) {
    const contained = names.find((n) => {
      const nClean = normalizeStaffKey(n);
      return nClean.length >= 2 && clean.includes(nClean);
    });
    if (contained) return contained;
  }
  return '';
}

function getTodayIsoKst(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

function resolveDateForToday(
  allDays: ParsedScheduleData['allDays'],
  todayIso: string
): string {
  if (allDays.length === 0) return todayIso;
  if (allDays.some((d) => d.isoDate === todayIso)) return todayIso;
  const upcoming = allDays.find((d) => d.isoDate >= todayIso);
  if (upcoming) return upcoming.isoDate;
  return allDays[allDays.length - 1].isoDate;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

const SHIFT_CELL_KEYS = [
  'duty',
  'facilityRegular',
  'deskStaggeredAm',
  'deskStaggeredPm',
  'deskRegular',
  'cleaningStaggeredAm',
  'cleaningStaggeredPm',
  'cleaningRegular',
] as const;

function sanitizeScheduleData(data: ParsedScheduleData): ParsedScheduleData {
  return normalizeScheduleToFullMonths({
    ...data,
    roster: {
      facilityDuty: data.roster.facilityDuty ?? [],
      electricalDuty: data.roster.electricalDuty ?? [],
      desk: data.roster.desk ?? [],
      cleaning: data.roster.cleaning ?? [],
      generalAdmin: data.roster.generalAdmin ?? [],
      studentWorkers: data.roster.studentWorkers ?? [],
    },
    rosterRanks: data.rosterRanks,
  });
}

function rebuildParsedFromWeeks(
  base: ParsedScheduleData,
  nextWeeks: ParsedScheduleData['weeks'],
  overrideRoster?: ParsedScheduleData['roster'],
  overrideRosterRanks?: Record<string, StaffRank>
): ParsedScheduleData {
  const allDays = nextWeeks
    .flatMap((w) => w.days)
    .sort((a, b) => a.isoDate.localeCompare(b.isoDate));

  const sourceRoster = overrideRoster ?? base.roster;
  const facilityDutySet = new Set(sourceRoster.facilityDuty);
  const electricalDutySet = new Set(sourceRoster.electricalDuty ?? []);
  const deskSet = new Set(sourceRoster.desk);
  const cleaningSet = new Set(sourceRoster.cleaning);
  const generalAdminSet = new Set(sourceRoster.generalAdmin ?? []);
  const studentWorkersSet = new Set(sourceRoster.studentWorkers ?? []);
  const registeredElsewhere = (name: string, target: Set<string>) =>
    (facilityDutySet !== target && facilityDutySet.has(name)) ||
    (electricalDutySet !== target && electricalDutySet.has(name)) ||
    (deskSet !== target && deskSet.has(name)) ||
    (cleaningSet !== target && cleaningSet.has(name)) ||
    (generalAdminSet !== target && generalAdminSet.has(name)) ||
    (studentWorkersSet !== target && studentWorkersSet.has(name));

  for (const day of allDays) {
    day.duty.entries.forEach((e) => {
      if (!registeredElsewhere(e.name, facilityDutySet)) facilityDutySet.add(e.name);
    });
    day.facilityRegular.entries.forEach((e) => {
      if (!registeredElsewhere(e.name, facilityDutySet)) facilityDutySet.add(e.name);
    });
    day.deskStaggeredAm.entries.forEach((e) => {
      if (!registeredElsewhere(e.name, deskSet)) deskSet.add(e.name);
    });
    day.deskStaggeredPm.entries.forEach((e) => {
      if (!registeredElsewhere(e.name, deskSet)) deskSet.add(e.name);
    });
    day.deskRegular.entries.forEach((e) => {
      if (!registeredElsewhere(e.name, deskSet)) deskSet.add(e.name);
    });
    day.cleaningStaggeredAm.entries.forEach((e) => {
      if (!registeredElsewhere(e.name, cleaningSet)) cleaningSet.add(e.name);
    });
    day.cleaningStaggeredPm.entries.forEach((e) => {
      if (!registeredElsewhere(e.name, cleaningSet)) cleaningSet.add(e.name);
    });
    day.cleaningRegular.entries.forEach((e) => {
      if (!registeredElsewhere(e.name, cleaningSet)) cleaningSet.add(e.name);
    });
  }

  return normalizeScheduleToFullMonths({
    weeks: nextWeeks,
    allDays,
    roster: {
      facilityDuty: Array.from(facilityDutySet),
      electricalDuty: Array.from(electricalDutySet),
      desk: Array.from(deskSet),
      cleaning: Array.from(cleaningSet),
      generalAdmin: Array.from(generalAdminSet),
      studentWorkers: Array.from(studentWorkersSet),
    },
    rosterRanks: overrideRosterRanks ?? base.rosterRanks,
    dateRange: {
      start: allDays[0]?.isoDate ?? '',
      end: allDays[allDays.length - 1]?.isoDate ?? '',
    },
  });
}

function StaffPortalApp() {
  const {
    user,
    staffSession,
    isAuthenticated,
    role,
    authReady,
    roleReady,
    isEditor,
    isMainAdmin,
    canAccessBroadcast,
    hasPermission,
    adminDisplayName,
    authError,
    loginWithGoogle,
    loginAsStaff,
    updateMyStaffPin,
  } = useAuth();

  const [scheduleData, setScheduleData] = useState<ParsedScheduleData>(() =>
    normalizeScheduleToFullMonths(INITIAL_PORTAL_DATA.workSchedule)
  );
  const [timeRules, setTimeRules] = useState<ShiftTimeRule[]>(
    INITIAL_PORTAL_DATA.shiftRules
  );
  const [courtDaily, setCourtDaily] = useState<CourtDailyPayload>(() =>
    sanitizeCourtDailyPayload(INITIAL_PORTAL_DATA.courtDaily)
  );
  const [facilityEvents, setFacilityEvents] = useState<FacilityEventsPayload>(() =>
    normalizeFacilityEventsPayload(INITIAL_PORTAL_DATA.facilityEvents)
  );
  const [tennisBroadcast, setTennisBroadcast] = useState<TennisBroadcastPayload>(
    INITIAL_PORTAL_DATA.tennisBroadcast
  );
  const [studentWorkers, setStudentWorkers] = useState<StudentWorkersPayload>(
    INITIAL_PORTAL_DATA.studentWorkers
  );
  const [complaints, setComplaints] = useState<ComplaintsPayload>(
    INITIAL_PORTAL_DATA.complaints
  );
  const [trainingStatus, setTrainingStatus] = useState<TrainingStatusPayload>(
    INITIAL_PORTAL_DATA.trainingStatus
  );
  const [warehouseCatalog, setWarehouseCatalog] =
    useState<WarehouseCatalogPayload>(INITIAL_WAREHOUSE_CATALOG);
  const [warehouseTxns, setWarehouseTxns] = useState<WarehouseTxnRecord[]>([]);
  const [communityPosts, setCommunityPosts] = useState<CommunityPostRecord[]>(
    []
  );
  const [lostItems, setLostItems] = useState<LostItemRecord[]>([]);
  const [lostFoundSettings, setLostFoundSettings] =
    useState<LostFoundSettingsPayload>(DEFAULT_LOST_FOUND_SETTINGS);
  const [pilotSettings, setPilotSettings] = useState<PilotSettingsPayload>(
    () => loadCachedPilotSettings() ?? DEFAULT_PILOT_SETTINGS
  );
  const [pilotSettingsLoaded, setPilotSettingsLoaded] = useState<boolean>(
    () => loadCachedPilotSettings() !== null
  );
  const [togglingPilotMode, setTogglingPilotMode] = useState(false);
  const [pilotLaunchNotice, setPilotLaunchNotice] = useState<string | null>(null);
  const [pilotFeedbackItems, setPilotFeedbackItems] = useState<
    PilotFeedbackRecord[]
  >([]);
  const [myPilotChecklist, setMyPilotChecklist] =
    useState<PilotChecklistRecord | null>(null);
  const [myPilotChecklistExists, setMyPilotChecklistExists] = useState(false);
  const [allPilotChecklists, setAllPilotChecklists] = useState<
    PilotChecklistRecord[]
  >([]);
  const [pilotModalTab, setPilotModalTab] = useState<PilotModalTab | null>(
    null
  );

  const [instructorContacts, setInstructorContacts] = useState<
    InstructorContact[] | null
  >(null);
  const [contactsExistInDb, setContactsExistInDb] = useState(false);

  const [staffContacts, setStaffContacts] = useState<
    Record<string, StaffContactInfo> | null
  >(null);
  const [staffContactsExistInDb, setStaffContactsExistInDb] = useState(false);

  const [alarmSettings, setAlarmSettings] = useState<AlarmSettingsPayload>(
    DEFAULT_ALARM_SETTINGS
  );
  const [customAlarmSounds, setCustomAlarmSounds] = useState<
    PortalAlarmSoundRecord[]
  >([]);
  const [portalAlerts, setPortalAlerts] = useState<PortalAlertItem[]>([]);
  const [toastAlerts, setToastAlerts] = useState<PortalAlertItem[]>([]);
  const [notificationDrawerOpen, setNotificationDrawerOpen] = useState(false);
  const [localAlarmMuted, setLocalAlarmMuted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(LOCAL_ALARM_MUTE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [moduleMeta, setModuleMeta] = useState<
    Record<PortalModuleId, PortalModuleMeta>
  >({
    work_schedule: { existsInDb: false },
    shift_rules: { existsInDb: false },
    court_daily: { existsInDb: false },
    tennis_broadcast: { existsInDb: false },
    facility_events: { existsInDb: false },
    student_workers: { existsInDb: false },
    complaints: { existsInDb: false },
    training_status: { existsInDb: false },
    warehouse_catalog: { existsInDb: false },
    lost_found_settings: { existsInDb: false },
    pilot_settings: { existsInDb: false },
    alarm_settings: { existsInDb: false },
  });

  const [todayIso, setTodayIso] = useState<string>(() => getTodayIsoKst());
  const [activeTab, setActiveTab] = useState<PortalSection>(() =>
    loadInitialActiveTab()
  );
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateVersionLabel, setUpdateVersionLabel] = useState('');
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const initialServerVersionRef = useRef<string | null>(null);
  const pageMountedAtRef = useRef<number>(Date.now());
  const activeTabRef = useRef<PortalSection>(activeTab);
  activeTabRef.current = activeTab;
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    resolveDateForToday(INITIAL_PORTAL_DATA.workSchedule.allDays, getTodayIsoKst())
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    resolveDefaultYearMonth(
      INITIAL_PORTAL_DATA.workSchedule.allDays,
      getTodayIsoKst()
    )
  );
  const userPickedDateRef = useRef(false);
  const [selectedStaffName, setSelectedStaffName] = useState<string | null>(null);
  const [viewerStaffName, setViewerStaffName] = useState<string>(() => {
    try {
      return localStorage.getItem(VIEWER_NAME_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const lastAutoSyncedKeyRef = useRef<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<EditCellTarget | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [changePinOpen, setChangePinOpen] = useState(false);
  const [dismissDefaultPinBanner, setDismissDefaultPinBanner] = useState(false);
  const [exitBackToastMessage, setExitBackToastMessage] = useState<string | null>(
    null
  );

  const mobileMenuOpenRef = useRef(mobileMenuOpen);
  mobileMenuOpenRef.current = mobileMenuOpen;
  const pilotModalTabRef = useRef(pilotModalTab);
  pilotModalTabRef.current = pilotModalTab;
  const editTargetRef = useRef(editTarget);
  editTargetRef.current = editTarget;
  const changePinOpenRef = useRef(changePinOpen);
  changePinOpenRef.current = changePinOpen;
  const notificationDrawerOpenRef = useRef(notificationDrawerOpen);
  notificationDrawerOpenRef.current = notificationDrawerOpen;
  const alarmSettingsRef = useRef(alarmSettings);
  alarmSettingsRef.current = alarmSettings;
  const customAlarmSoundsRef = useRef(customAlarmSounds);
  customAlarmSoundsRef.current = customAlarmSounds;
  const localAlarmMutedRef = useRef(localAlarmMuted);
  localAlarmMutedRef.current = localAlarmMuted;
  const isMainAdminRef = useRef(isMainAdmin);
  isMainAdminRef.current = isMainAdmin;
  const isAuthenticatedRef = useRef(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;
  const currentPortalUserNameRef = useRef('');
  const lastLocalModuleSaveAtRef = useRef<Record<string, number>>({});
  const knownCommunityIdsRef = useRef<Set<string> | null>(null);
  const knownLostIdsRef = useRef<Set<string> | null>(null);
  const knownFeedbackIdsRef = useRef<Set<string> | null>(null);
  const knownComplaintIdsRef = useRef<Set<string> | null>(null);
  const knownFacilityEventIdsRef = useRef<Set<string> | null>(null);
  const knownUrgentBannerRef = useRef<string | null>(null);
  const exitToastTimerRef = useRef<number | null>(null);
  const ignoreNextPopRef = useRef<boolean>(false);

  const clearExitBackPrompt = () => {
    setExitBackToastMessage(null);
    if (exitToastTimerRef.current !== null) {
      window.clearTimeout(exitToastTimerRef.current);
      exitToastTimerRef.current = null;
    }
  };

  const showExitBackPrompt = (message: string) => {
    setExitBackToastMessage(message);
    if (exitToastTimerRef.current !== null) {
      window.clearTimeout(exitToastTimerRef.current);
    }
    exitToastTimerRef.current = window.setTimeout(() => {
      setExitBackToastMessage(null);
      exitToastTimerRef.current = null;
    }, 2600);
  };

  const pushOverlayHistory = (overlay: PortalOverlayKind) => {
    if (typeof window === 'undefined' || !isAuthenticated || !hasUserActivation()) {
      return;
    }
    try {
      const cur = window.history.state;
      const curState = isPortalHistoryState(cur) ? cur : null;
      if (curState?.kind === 'overlay') {
        if (curState.overlay === overlay) return;
        window.history.replaceState(
          {
            portalApp: true,
            kind: 'overlay',
            overlay,
            tab: activeTabRef.current,
            seq: curState.seq,
          } satisfies PortalHistoryState,
          '',
          buildTabUrl(activeTabRef.current)
        );
        return;
      }
      const baseSeq = curState ? curState.seq : 0;
      window.history.pushState(
        {
          portalApp: true,
          kind: 'overlay',
          overlay,
          tab: activeTabRef.current,
          seq: baseSeq + 1,
        } satisfies PortalHistoryState,
        '',
        buildTabUrl(activeTabRef.current)
      );
    } catch {
      // ignore history errors
    }
  };

  const dismissOverlayHistoryIfActive = (expectedOverlay?: PortalOverlayKind) => {
    if (typeof window === 'undefined' || !isAuthenticated) return;
    try {
      const cur = window.history.state;
      if (
        isPortalHistoryState(cur) &&
        cur.kind === 'overlay' &&
        (!expectedOverlay || cur.overlay === expectedOverlay)
      ) {
        ignoreNextPopRef.current = true;
        window.history.back();
        window.setTimeout(() => {
          ignoreNextPopRef.current = false;
        }, 300);
      }
    } catch {
      ignoreNextPopRef.current = false;
    }
  };

  const openMobileMenu = () => {
    setMobileMenuOpen(true);
    pushOverlayHistory('sidebar');
  };

  const closeMobileMenu = () => {
    setMobileMenuOpen(false);
    dismissOverlayHistoryIfActive('sidebar');
  };

  const handlePilotModalTabChange = (nextTab: PilotModalTab | null) => {
    const wasOpen = pilotModalTabRef.current !== null;
    setPilotModalTab(nextTab);
    if (!wasOpen && nextTab !== null) {
      pushOverlayHistory('pilot');
    } else if (wasOpen && nextTab === null) {
      dismissOverlayHistoryIfActive('pilot');
    }
  };

  const openEditTargetModal = (target: EditCellTarget) => {
    setEditTarget(target);
    pushOverlayHistory('edit');
  };

  const closeEditTargetModal = () => {
    setEditTarget(null);
    dismissOverlayHistoryIfActive('edit');
  };

  const openChangePinModal = () => {
    setChangePinOpen(true);
    pushOverlayHistory('pin');
  };

  const closeChangePinModal = () => {
    setChangePinOpen(false);
    dismissOverlayHistoryIfActive('pin');
  };

  const openNotificationDrawer = () => {
    void unlockAlarmAudio();
    setNotificationDrawerOpen(true);
    pushOverlayHistory('notifications');
  };

  const closeNotificationDrawer = () => {
    setNotificationDrawerOpen(false);
    dismissOverlayHistoryIfActive('notifications');
  };

  const handleToggleLocalAlarmMute = () => {
    void unlockAlarmAudio();
    setLocalAlarmMuted((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(LOCAL_ALARM_MUTE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const formatAlertNowText = (): string => {
    try {
      return new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date());
    } catch {
      const d = new Date();
      return `${String(d.getHours()).padStart(2, '0')}:${String(
        d.getMinutes()
      ).padStart(2, '0')}`;
    }
  };

  const dispatchPortalAlertRef = useRef<
    (input: Omit<PortalAlertItem, 'createdAtMs' | 'timeText' | 'read'>) => void
  >(() => {});

  // Keep Web Audio context unlocked across user interactions and mobile background/resume cycles
  useEffect(() => {
    const ensureUnlocked = () => {
      if (!isAlarmAudioUnlocked()) {
        void unlockAlarmAudio();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        ensureUnlocked();
      }
    };
    window.addEventListener('pointerdown', ensureUnlocked, { passive: true });
    window.addEventListener('touchstart', ensureUnlocked, { passive: true });
    window.addEventListener('keydown', ensureUnlocked, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pointerdown', ensureUnlocked);
      window.removeEventListener('touchstart', ensureUnlocked);
      window.removeEventListener('keydown', ensureUnlocked);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Keep todayIso synchronized with KST calendar date (handles midnight rollover & tab focus)
  useEffect(() => {
    const syncToday = () => {
      const nextToday = getTodayIsoKst();
      setTodayIso((prevToday) => {
        if (nextToday !== prevToday) {
          userPickedDateRef.current = false;
          setSelectedDate(resolveDateForToday(scheduleData.allDays, nextToday));
        }
        return nextToday;
      });
    };
    const timer = window.setInterval(syncToday, 60_000);
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, [scheduleData.allDays]);

  // Persist current menu tab in sessionStorage across reloads & cache-busting refreshes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(ACTIVE_TAB_STORAGE_KEY, activeTab);
    } catch {
      // ignore storage errors
    }
  }, [activeTab]);

  // Chromium / Android PWA-Compliant Mobile Back Button Navigation:
  // - NEVER calls pushState without real user activation (prevents Chromium History Manipulation Intervention from skipping entries and killing the app).
  // - NEVER calls pushState inside popstate.
  // - On first real user gesture (click / touchend / pointerup / keydown), arms a real user-activated tab entry above the exit base entry.
  // - Back button: 1) closes open modal/drawer, 2) steps back through visited tabs, 3) returns to Home, 4) shows 2-tap exit toast on Home.
  useEffect(() => {
    if (typeof window === 'undefined' || !isAuthenticated) return;

    const currentTab = activeTabRef.current;
    try {
      const existing = window.history.state;
      if (!isPortalHistoryState(existing)) {
        window.history.replaceState(
          {
            portalApp: true,
            kind: 'exit',
            tab: currentTab,
            seq: 0,
          } satisfies PortalHistoryState,
          '',
          buildTabUrl(currentTab)
        );
      }
    } catch {
      // ignore history errors in restricted environments
    }

    const armGuardOnUserGesture = () => {
      if (!hasUserActivation()) return;
      try {
        const cur = window.history.state;
        const curState = isPortalHistoryState(cur) ? cur : null;
        if (!curState || curState.kind === 'exit') {
          clearExitBackPrompt();
          const tabNow = activeTabRef.current;
          window.history.replaceState(
            {
              portalApp: true,
              kind: 'exit',
              tab: tabNow,
              seq: 0,
            } satisfies PortalHistoryState,
            '',
            buildTabUrl(tabNow)
          );
          window.history.pushState(
            {
              portalApp: true,
              kind: 'tab',
              tab: tabNow,
              seq: 1,
            } satisfies PortalHistoryState,
            '',
            buildTabUrl(tabNow)
          );
        }
      } catch {
        // ignore history errors
      }
    };

    const handlePopState = (event: PopStateEvent) => {
      if (ignoreNextPopRef.current) {
        ignoreNextPopRef.current = false;
        return;
      }

      const landed = isPortalHistoryState(event.state) ? event.state : null;

      // 1. Dismiss topmost open modal / mobile sidebar drawer (already stepped back to tab entry)
      if (notificationDrawerOpenRef.current) {
        setNotificationDrawerOpen(false);
        return;
      }
      if (editTargetRef.current) {
        setEditTarget(null);
        return;
      }
      if (changePinOpenRef.current) {
        setChangePinOpen(false);
        return;
      }
      if (pilotModalTabRef.current !== null) {
        setPilotModalTab(null);
        return;
      }
      if (mobileMenuOpenRef.current) {
        setMobileMenuOpen(false);
        return;
      }

      // 2. Step back/forward to a distinct portal tab in history
      if (landed && landed.kind === 'tab' && landed.tab !== activeTabRef.current) {
        clearExitBackPrompt();
        setActiveTab(landed.tab);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      // 3. Landed on base exit entry while on a sub-menu -> return to Home ('today') instead of exiting
      if (activeTabRef.current !== 'today') {
        setActiveTab('today');
        try {
          window.history.replaceState(
            {
              portalApp: true,
              kind: 'exit',
              tab: 'today',
              seq: 0,
            } satisfies PortalHistoryState,
            '',
            buildTabUrl('today')
          );
        } catch {
          // ignore history errors
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showExitBackPrompt('첫 화면입니다. 뒤로 가기를 한 번 더 누르면 앱이 종료됩니다');
        return;
      }

      // 4. On Home ('today') and just stepped down to exit base entry (seq 0):
      // Stay open and inform user; next immediate Back exits naturally, or any tap re-arms the guard.
      showExitBackPrompt('뒤로 가기를 한 번 더 누르면 앱이 종료됩니다');
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('click', armGuardOnUserGesture, {
      capture: true,
      passive: true,
    });
    window.addEventListener('touchend', armGuardOnUserGesture, {
      capture: true,
      passive: true,
    });
    window.addEventListener('pointerup', armGuardOnUserGesture, {
      capture: true,
      passive: true,
    });
    window.addEventListener('keydown', armGuardOnUserGesture, {
      capture: true,
      passive: true,
    });

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('click', armGuardOnUserGesture, {
        capture: true,
      });
      window.removeEventListener('touchend', armGuardOnUserGesture, {
        capture: true,
      });
      window.removeEventListener('pointerup', armGuardOnUserGesture, {
        capture: true,
      });
      window.removeEventListener('keydown', armGuardOnUserGesture, {
        capture: true,
      });
      clearExitBackPrompt();
    };
  }, [isAuthenticated]);

  // Strip cache-busting query param (?_v=...) cleanly from address bar after hard refresh
  useEffect(() => {
    stripCacheBustParam();
  }, []);

  // Watch server build version against this bundle's compiled CLIENT_BUILD_ID.
  // - If a stale cached bundle just opened (<4s), auto-apply the latest version once while keeping login & tab.
  // - If a new build deploys while the user is actively working, show the instant one-click update banner.
  useEffect(() => {
    let cancelled = false;
    let lastCheckedAt = 0;

    const checkVersion = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastCheckedAt < 20_000) return;
      lastCheckedAt = now;
      const serverInfo = await fetchServerAppVersion();
      if (cancelled || !serverInfo) return;

      const isProdBuild =
        serverInfo.mode === 'production' && CLIENT_BUILD_ID !== 'dev';

      if (isProdBuild) {
        if (serverInfo.version !== CLIENT_BUILD_ID) {
          setUpdateVersionLabel(serverInfo.label);
          const isColdOpen = Date.now() - pageMountedAtRef.current < 4_000;
          if (isColdOpen && !hasAutoRefreshedForVersion(serverInfo.version)) {
            markAutoRefreshedForVersion(serverInfo.version);
            await forceHardRefreshApp(activeTabRef.current);
            return;
          }
          setUpdateAvailable(true);
        }
        return;
      }

      // Dev server mode: detect server restart/rebuild
      if (initialServerVersionRef.current === null) {
        initialServerVersionRef.current = serverInfo.version;
      } else if (initialServerVersionRef.current !== serverInfo.version) {
        setUpdateVersionLabel(serverInfo.label);
        setUpdateAvailable(true);
      }
    };

    void checkVersion(true);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkVersion();
      }
    };
    const handleFocus = () => {
      void checkVersion();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    const interval = window.setInterval(() => {
      void checkVersion();
    }, 2 * 60 * 1000);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(interval);
    };
  }, []);

  // Subscribe to all 7 public operational modules in real-time
  useEffect(() => {
    const updateMeta = (id: PortalModuleId, meta: PortalModuleMeta) => {
      setModuleMeta((prev) => ({ ...prev, [id]: meta }));
    };

    const unsubs = [
      subscribePortalModule<ParsedScheduleData>('work_schedule', (payload, meta) => {
        updateMeta('work_schedule', meta);
        if (payload?.weeks?.length && payload?.allDays?.length) {
          const sanitized = sanitizeScheduleData(payload);
          setScheduleData(sanitized);
          if (!userPickedDateRef.current) {
            const kstToday = getTodayIsoKst();
            const resolvedDate = resolveDateForToday(sanitized.allDays, kstToday);
            setSelectedDate(resolvedDate);
            setSelectedMonth(resolveDefaultYearMonth(sanitized.allDays, kstToday));
          }
        }
      }),
      subscribePortalModule<{ rules?: ShiftTimeRule[] } | ShiftTimeRule[]>(
        'shift_rules',
        (payload, meta) => {
          updateMeta('shift_rules', meta);
          const normalizeRules = (rules: ShiftTimeRule[]) =>
            rules.map((r) => ({
              ...r,
              department: r.department.replace(/시민\s*미화/g, '환경관리'),
            }));
          if (Array.isArray(payload) && payload.length > 0) {
            setTimeRules(normalizeRules(payload));
          } else if (
            payload &&
            'rules' in payload &&
            Array.isArray(payload.rules) &&
            payload.rules.length > 0
          ) {
            setTimeRules(normalizeRules(payload.rules));
          }
        }
      ),
      subscribePortalModule<CourtDailyPayload>('court_daily', (payload, meta) => {
        updateMeta('court_daily', meta);
        if (payload?.tennisWeekday) {
          setCourtDaily(sanitizeCourtDailyPayload(payload));
        }
      }),
      subscribePortalModule<FacilityEventsPayload>(
        'facility_events',
        (payload, meta) => {
          updateMeta('facility_events', meta);
          if (payload?.weeks || payload?.events) {
            const normalized = normalizeFacilityEventsPayload(payload);
            setFacilityEvents(normalized);
            const currentEventIds = new Set(
              (normalized.events ?? []).map((ev) => ev.id)
            );
            const pinnedNoticeText = (normalized.notices?.pinned?.text ?? '').trim();
            const savedRecently =
              Date.now() - (lastLocalModuleSaveAtRef.current.facility_events ?? 0) <
              4500;
            if (knownFacilityEventIdsRef.current === null) {
              knownFacilityEventIdsRef.current = currentEventIds;
              knownUrgentBannerRef.current = pinnedNoticeText;
            } else {
              if (!savedRecently) {
                const addedEvents = (normalized.events ?? []).filter(
                  (ev) => !knownFacilityEventIdsRef.current?.has(ev.id)
                );
                if (addedEvents.length > 0) {
                  const latestEv = addedEvents[addedEvents.length - 1];
                  dispatchPortalAlertRef.current({
                    id: `ev_${latestEv.id}_${Date.now()}`,
                    channel: 'facility_events',
                    targetTab: 'facility_events',
                    badge: latestEv.isClosed ? '휴관 일정' : '시설 행사',
                    title: latestEv.title,
                    body: `${latestEv.isoDate}${
                      latestEv.timeRange ? ` (${latestEv.timeRange})` : ''
                    } · ${latestEv.facility || '시민체육센터'}`,
                    urgent: Boolean(latestEv.isClosed),
                  });
                } else if (
                  pinnedNoticeText &&
                  pinnedNoticeText !== (knownUrgentBannerRef.current ?? '')
                ) {
                  dispatchPortalAlertRef.current({
                    id: `urgent_notice_${Date.now()}`,
                    channel: 'facility_events',
                    targetTab: 'today',
                    badge: '긴급 공지',
                    title: '상단 고정 안내 공지가 등록되었습니다',
                    body: pinnedNoticeText,
                    urgent: true,
                  });
                }
              }
              knownFacilityEventIdsRef.current = currentEventIds;
              knownUrgentBannerRef.current = pinnedNoticeText;
            }
          }
        }
      ),
      subscribePortalModule<StudentWorkersPayload>(
        'student_workers',
        (payload, meta) => {
          updateMeta('student_workers', meta);
          if (payload?.months) {
            setStudentWorkers(payload);
          }
        }
      ),
      subscribePortalModule<ComplaintsPayload>('complaints', (payload, meta) => {
        updateMeta('complaints', meta);
        if (payload?.records) {
          setComplaints(payload);
          const currentIds = new Set(payload.records.map((r) => r.id));
          const savedRecently =
            Date.now() - (lastLocalModuleSaveAtRef.current.complaints ?? 0) < 4500;
          if (knownComplaintIdsRef.current === null) {
            knownComplaintIdsRef.current = currentIds;
          } else {
            if (!savedRecently) {
              const added = payload.records.filter(
                (r) => !knownComplaintIdsRef.current?.has(r.id)
              );
              if (added.length > 0) {
                const latest = added[added.length - 1];
                dispatchPortalAlertRef.current({
                  id: `cmp_${latest.id}_${Date.now()}`,
                  channel: 'complaints',
                  targetTab: 'complaints',
                  badge: '민원 접수',
                  title:
                    (latest.content || '').trim().slice(0, 60) ||
                    '새 민원이 접수되었습니다',
                  body: `${latest.receiptDate} · ${
                    latest.category || latest.type || '민원'
                  } · ${latest.status || '처리중'}`,
                  authorName: latest.assignee || undefined,
                  urgent: latest.status === '처리중',
                });
              }
            }
            knownComplaintIdsRef.current = currentIds;
          }
        }
      }),
      subscribePortalModule<TrainingStatusPayload>(
        'training_status',
        (payload, meta) => {
          updateMeta('training_status', meta);
          if (payload?.courses) {
            setTrainingStatus(payload);
          }
        }
      ),
      subscribePortalModule<WarehouseCatalogPayload>(
        'warehouse_catalog',
        (payload, meta) => {
          updateMeta('warehouse_catalog', meta);
          if (payload?.warehouses?.length && Array.isArray(payload.items)) {
            setWarehouseCatalog(payload);
          }
        }
      ),
      subscribePortalModule<LostFoundSettingsPayload>(
        'lost_found_settings',
        (payload, meta) => {
          updateMeta('lost_found_settings', meta);
          if (payload) {
            setLostFoundSettings(normalizeLostFoundSettings(payload));
          }
        }
      ),
      subscribePortalModule<PilotSettingsPayload>(
        'pilot_settings',
        (payload, meta) => {
          updateMeta('pilot_settings', meta);
          const resolved = payload
            ? normalizePilotSettings(payload)
            : DEFAULT_PILOT_SETTINGS;
          setPilotSettings(resolved);
          saveCachedPilotSettings(resolved);
          setPilotSettingsLoaded(true);
        }
      ),
      subscribePortalModule<AlarmSettingsPayload>(
        'alarm_settings',
        (payload, meta) => {
          updateMeta('alarm_settings', meta);
          setAlarmSettings(
            payload ? normalizeAlarmSettings(payload) : DEFAULT_ALARM_SETTINGS
          );
        }
      ),
      subscribePortalAlarmSounds((sounds) => {
        setCustomAlarmSounds(sounds);
      }),
      subscribePilotFeedback((items) => {
        setPilotFeedbackItems(items);
        const currentIds = new Set(items.map((it) => it.feedbackId));
        if (knownFeedbackIdsRef.current === null) {
          knownFeedbackIdsRef.current = currentIds;
        } else {
          const added = items.filter(
            (it) => !knownFeedbackIdsRef.current?.has(it.feedbackId)
          );
          knownFeedbackIdsRef.current = currentIds;
          if (added.length > 0 && added.length <= 5 && isMainAdminRef.current) {
            const latest = added[0];
            if (!wasLocallyCreatedAlertId(latest.feedbackId)) {
              dispatchPortalAlertRef.current({
                id: `fb_${latest.feedbackId}`,
                channel: 'pilot_feedback',
                targetTab: 'admin_roles',
                badge: latest.category === 'bug' ? '오류 제보' : '의견 제보',
                title: `[${latest.menuLabel}] 새 의견이 등록되었습니다`,
                body: latest.content,
                authorName: latest.authorName,
                urgent: latest.category === 'bug',
              });
            }
          }
        }
      }),
      subscribeWarehouseTxns((txns) => {
        setWarehouseTxns(txns);
      }),
      subscribeCommunityPosts((posts) => {
        setCommunityPosts(posts);
        const currentIds = new Set(posts.map((p) => p.postId));
        if (knownCommunityIdsRef.current === null) {
          knownCommunityIdsRef.current = currentIds;
        } else {
          const added = posts.filter(
            (p) => !knownCommunityIdsRef.current?.has(p.postId)
          );
          knownCommunityIdsRef.current = currentIds;
          if (added.length > 0 && added.length <= 5) {
            const latest = added[0];
            const submittedHere = wasLocallyCreatedAlertId(latest.postId);
            const cfg = alarmSettingsRef.current;
            const isNoticeOrUrgent =
              latest.category === 'notice' || latest.priority === 'urgent';
            if (!submittedHere && (!cfg.communityUrgentOnly || isNoticeOrUrgent)) {
              const catBadge =
                latest.priority === 'urgent'
                  ? '긴급 알림'
                  : latest.category === 'notice'
                  ? '공지사항'
                  : latest.category === 'handover'
                  ? '인수인계'
                  : latest.category === 'facility_report'
                  ? '시설 제보'
                  : '직원 건의';
              dispatchPortalAlertRef.current({
                id: `post_${latest.postId}`,
                channel: 'staff_community',
                targetTab: 'staff_community',
                badge: catBadge,
                title: latest.title,
                body: latest.content,
                authorName: latest.authorName,
                urgent: isNoticeOrUrgent,
              });
            }
          }
        }
      }),
      subscribeLostItems((items) => {
        setLostItems(items);
        const currentIds = new Set(items.map((it) => it.itemId));
        if (knownLostIdsRef.current === null) {
          knownLostIdsRef.current = currentIds;
        } else {
          const added = items.filter(
            (it) => !knownLostIdsRef.current?.has(it.itemId)
          );
          knownLostIdsRef.current = currentIds;
          if (added.length > 0 && added.length <= 5) {
            const latest = added[0];
            if (!wasLocallyCreatedAlertId(latest.itemId)) {
              const locText = [latest.location, latest.locationDetail]
                .filter(Boolean)
                .join(' ');
              dispatchPortalAlertRef.current({
                id: `lost_${latest.itemId}`,
                channel: 'lost_found',
                targetTab: 'lost_found',
                badge: '분실물 등록',
                title: locText ? `${latest.title} (${locText})` : latest.title,
                body: `${latest.foundDate} 습득 · 보관: ${
                  latest.storagePlace || '안내데스크'
                }`,
                urgent: false,
              });
            }
          }
        }
      }),
    ];

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, []);

  // Subscribe to Tennis Broadcast module ONLY for administrator-approved broadcast users
  useEffect(() => {
    if (!authReady || !canAccessBroadcast) {
      setTennisBroadcast(INITIAL_PORTAL_DATA.tennisBroadcast);
      setModuleMeta((prev) => ({
        ...prev,
        tennis_broadcast: { existsInDb: false },
      }));
      return;
    }

    const unsub = subscribePortalModule<TennisBroadcastPayload>(
      'tennis_broadcast',
      (payload, meta) => {
        setModuleMeta((prev) => ({ ...prev, tennis_broadcast: meta }));
        if (payload?.preEndConfig && payload?.onEndConfig) {
          setTennisBroadcast({
            ...INITIAL_PORTAL_DATA.tennisBroadcast,
            ...payload,
            preEndConfig: {
              ...INITIAL_PORTAL_DATA.tennisBroadcast.preEndConfig,
              ...payload.preEndConfig,
            },
            onEndConfig: {
              ...INITIAL_PORTAL_DATA.tennisBroadcast.onEndConfig,
              ...payload.onEndConfig,
            },
          });
        }
      }
    );
    return () => unsub();
  }, [authReady, canAccessBroadcast]);

  // Subscribe to restricted instructor contacts only when user has court_daily permission
  const canManageCourtDaily = hasPermission('court_daily');
  useEffect(() => {
    const unsub = subscribeInstructorContacts(
      canManageCourtDaily,
      (contacts, exists) => {
        setContactsExistInDb(exists);
        if (canManageCourtDaily) {
          setInstructorContacts(
            contacts && contacts.length > 0 ? contacts : INITIAL_INSTRUCTOR_CONTACTS
          );
        } else {
          setInstructorContacts(null);
        }
      }
    );
    return () => unsub();
  }, [canManageCourtDaily]);

  // ① 안전형: 관리자·구글 로그인 사용자 또는 초기 비밀번호(0000)를 변경한 직원만 직원 연락처 열람
  const canViewStaffContacts =
    isEditor || Boolean(user) || Boolean(staffSession && !staffSession.isDefaultPin);

  useEffect(() => {
    const unsub = subscribeStaffContacts(canViewStaffContacts, (contacts, exists) => {
      setStaffContactsExistInDb(exists);
      if (canViewStaffContacts && contacts) {
        const map: Record<string, StaffContactInfo> = {};
        for (const item of contacts) {
          if (item?.name) {
            map[item.name] = {
              name: item.name,
              phone: item.phone ?? '',
              email: item.email ?? '',
            };
          }
        }
        setStaffContacts(map);
      } else {
        setStaffContacts(null);
      }
    });
    return () => unsub();
  }, [canViewStaffContacts]);

  const availableMonths = useMemo(
    () => getAvailableYearMonths(scheduleData.allDays),
    [scheduleData.allDays]
  );

  const effectiveSelectedMonth = useMemo(
    () =>
      /^\d{4}-\d{2}$/.test(selectedMonth)
        ? selectedMonth
        : resolveDefaultYearMonth(scheduleData.allDays, todayIso),
    [selectedMonth, scheduleData.allDays, todayIso]
  );

  const activeMonthRange = useMemo(
    () => getMonthRange(effectiveSelectedMonth),
    [effectiveSelectedMonth]
  );

  const staffSummaries = useMemo(
    () => buildStaffSummaries(scheduleData, effectiveSelectedMonth, studentWorkers),
    [scheduleData, effectiveSelectedMonth, studentWorkers]
  );

  const allKnownStaffNames = useMemo(() => {
    const seen = new Map<string, string>();
    const push = (n: string) => {
      const k = normalizeStaffKey(n);
      if (k && !seen.has(k)) seen.set(k, n);
    };
    scheduleData.roster.facilityDuty.forEach(push);
    (scheduleData.roster.electricalDuty ?? []).forEach(push);
    scheduleData.roster.desk.forEach(push);
    scheduleData.roster.cleaning.forEach(push);
    (scheduleData.roster.generalAdmin ?? []).forEach(push);
    (scheduleData.roster.studentWorkers ?? []).forEach(push);
    staffSummaries.forEach((s) => push(s.name));
    trainingStatus.staffNames.forEach(push);
    return Array.from(seen.values());
  }, [scheduleData.roster, staffSummaries, trainingStatus.staffNames]);

  const loggedInStaffName = useMemo(() => {
    if (user) {
      return (
        matchStaffNameFromList(adminDisplayName, allKnownStaffNames) ||
        matchStaffNameFromList(user.displayName ?? '', allKnownStaffNames)
      );
    }
    if (staffSession) {
      return (
        matchStaffNameFromList(staffSession.staffName, allKnownStaffNames) ||
        staffSession.staffName
      );
    }
    return '';
  }, [user, staffSession, adminDisplayName, allKnownStaffNames]);

  const currentPortalUserName =
    loggedInStaffName || staffSession?.staffName || adminDisplayName || '';
  const myPilotStaffId = useMemo(
    () => (currentPortalUserName ? toStaffId(currentPortalUserName) : null),
    [currentPortalUserName]
  );

  useEffect(() => {
    const unsub = subscribeMyPilotChecklist(myPilotStaffId, (rec, exists) => {
      setMyPilotChecklist(rec);
      setMyPilotChecklistExists(exists);
    });
    return () => unsub();
  }, [myPilotStaffId]);

  useEffect(() => {
    const unsub = subscribeAllPilotChecklists(isMainAdmin, (list) => {
      setAllPilotChecklists(list);
    });
    return () => unsub();
  }, [isMainAdmin]);

  const pilotOpenCount = useMemo(
    () =>
      pilotFeedbackItems.filter(
        (item) => item.status === 'open' || item.status === 'reviewing'
      ).length,
    [pilotFeedbackItems]
  );

  const pilotParticipantCount = useMemo(
    () => allPilotChecklists.filter((c) => c.completedCount > 0).length,
    [allPilotChecklists]
  );

  const handleChangeViewerName = (nextName: string) => {
    const clean = nextName.trim();
    setViewerStaffName(clean);
    try {
      if (clean) {
        localStorage.setItem(VIEWER_NAME_STORAGE_KEY, clean);
      } else {
        localStorage.removeItem(VIEWER_NAME_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  // Auto-sync viewerStaffName when logged-in user (Google or Staff PIN) matches a staff member
  useEffect(() => {
    if (!isAuthenticated) {
      lastAutoSyncedKeyRef.current = '';
      setViewerStaffName('');
      setSelectedStaffName(null);
      setChangePinOpen(false);
      setDismissDefaultPinBanner(false);
      try {
        localStorage.removeItem(VIEWER_NAME_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
      return;
    }
    if (!loggedInStaffName) return;
    const identityKey = user ? user.uid : staffSession?.staffId ?? 'staff';
    const syncKey = `${identityKey}:${loggedInStaffName}`;
    if (lastAutoSyncedKeyRef.current === syncKey) return;
    lastAutoSyncedKeyRef.current = syncKey;
    setViewerStaffName(loggedInStaffName);
    setDismissDefaultPinBanner(false);
    try {
      localStorage.setItem(VIEWER_NAME_STORAGE_KEY, loggedInStaffName);
    } catch {
      // ignore storage errors
    }
  }, [isAuthenticated, user, staffSession, loggedInStaffName]);

  const userEmail = user?.email ?? '';

  const canWriteModule = (moduleId: PortalModuleId): boolean => {
    if (isMainAdmin) return true;
    switch (moduleId) {
      case 'work_schedule':
        return (
          hasPermission('work_schedule') ||
          hasPermission('staff_roster') ||
          hasPermission('csv_manager')
        );
      case 'shift_rules':
        return hasPermission('work_schedule') || hasPermission('csv_manager');
      case 'court_daily':
        return hasPermission('court_daily') || hasPermission('csv_manager');
      case 'tennis_broadcast':
        return hasPermission('tennis_broadcast');
      case 'facility_events':
        return (
          hasPermission('facility_events') ||
          hasPermission('work_schedule') ||
          hasPermission('csv_manager')
        );
      case 'student_workers':
        return hasPermission('student_workers') || hasPermission('csv_manager');
      case 'complaints':
        return hasPermission('complaints') || hasPermission('csv_manager');
      case 'training_status':
        return hasPermission('training_status') || hasPermission('csv_manager');
      case 'warehouse_catalog':
        return (
          hasPermission('warehouse_inventory') || hasPermission('csv_manager')
        );
      case 'lost_found_settings':
        return hasPermission('lost_found') || hasPermission('csv_manager');
      default:
        return false;
    }
  };

  const persistModule = async <T extends object>(
    moduleId: PortalModuleId,
    payload: T
  ) => {
    if (!canWriteModule(moduleId) || !userEmail) return;
    lastLocalModuleSaveAtRef.current[moduleId] = Date.now();
    await savePortalModule(
      moduleId,
      MODULE_TITLES[moduleId],
      stripUndefined(payload),
      userEmail,
      role,
      moduleMeta[moduleId]?.existsInDb ?? false
    );
    setSaveFeedback(`${MODULE_TITLES[moduleId]} 변경사항이 저장되었습니다.`);
    window.setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleSaveAlarmSettings = async (next: AlarmSettingsPayload) => {
    if (!isMainAdmin || !userEmail) return;
    const normalized = normalizeAlarmSettings(next);
    setAlarmSettings(normalized);
    await savePortalModule(
      'alarm_settings',
      MODULE_TITLES.alarm_settings,
      stripUndefined(normalized),
      userEmail,
      role,
      moduleMeta.alarm_settings?.existsInDb ?? false
    );
  };

  const handleSavePilotSettings = async (
    next: PilotSettingsPayload,
    options?: { closeModal?: boolean }
  ) => {
    if (!isMainAdmin || !userEmail) return;
    const prev = pilotSettings;
    const normalized = normalizePilotSettings(next);
    setTogglingPilotMode(true);
    setPilotSettings(normalized);
    saveCachedPilotSettings(normalized);
    setPilotSettingsLoaded(true);
    try {
      await savePortalModule(
        'pilot_settings',
        MODULE_TITLES.pilot_settings,
        stripUndefined(normalized),
        userEmail,
        role,
        moduleMeta.pilot_settings?.existsInDb ?? false
      );
      if (options?.closeModal) {
        handlePilotModalTabChange(null);
      }
      if (prev.enabled && !normalized.enabled) {
        setPilotLaunchNotice(
          '정식 오픈으로 전환되었습니다. 전 직원 화면에서 시범운영 배너와 제보 버튼이 깔끔하게 숨겨졌습니다.'
        );
      } else if (!prev.enabled && normalized.enabled) {
        setPilotLaunchNotice(null);
        setSaveFeedback(
          '시범운영 모드를 다시 켰습니다. 전 직원 화면에 시범운영 배너와 제보 버튼이 표시됩니다.'
        );
        window.setTimeout(() => setSaveFeedback(null), 3500);
      } else {
        setSaveFeedback('시범운영 상단 안내 문구가 저장되었습니다.');
        window.setTimeout(() => setSaveFeedback(null), 3000);
      }
    } catch (err) {
      setPilotSettings(prev);
      saveCachedPilotSettings(prev);
      setSaveFeedback(
        err instanceof Error
          ? `시범운영 설정 저장 실패: ${err.message}`
          : '시범운영 설정 저장 중 오류가 발생했습니다.'
      );
      window.setTimeout(() => setSaveFeedback(null), 4500);
    } finally {
      setTogglingPilotMode(false);
    }
  };

  const handleTogglePilotModeQuick = async (nextEnabled: boolean) => {
    await handleSavePilotSettings(
      {
        ...pilotSettings,
        enabled: nextEnabled,
      },
      { closeModal: !nextEnabled }
    );
  };

  const handleSaveTimeRules = async (nextRules: ShiftTimeRule[]) => {
    if (!hasPermission('work_schedule')) return;
    setTimeRules(nextRules);
    await persistModule('shift_rules', { rules: nextRules });
  };

  const handleSaveCell = async (
    isoDate: string,
    fieldKey: EditCellTarget['fieldKey'],
    nextCell: CellData
  ) => {
    if (!hasPermission('work_schedule')) return;
    const yearMonth = isoDate.slice(0, 7);
    const hasMonth = scheduleData.allDays.some((d) =>
      d.isoDate.startsWith(yearMonth)
    );
    const baseWeeks = hasMonth
      ? scheduleData.weeks
      : [
          ...scheduleData.weeks,
          ...buildMonthWeekSlices([], yearMonth, scheduleData.weeks.length + 1),
        ];

    const nextWeeks = baseWeeks.map((week) => ({
      ...week,
      days: week.days.map((day) =>
        day.isoDate === isoDate ? { ...day, [fieldKey]: nextCell } : day
      ),
    }));
    const nextParsed = rebuildParsedFromWeeks(scheduleData, nextWeeks);
    setScheduleData(nextParsed);
    closeEditTargetModal();
    await persistModule('work_schedule', nextParsed);
  };

  const handleResetToOriginal = async () => {
    if (!hasPermission('work_schedule') && !hasPermission('csv_manager')) return;
    const normalizedOriginal = normalizeScheduleToFullMonths(
      INITIAL_PORTAL_DATA.workSchedule
    );
    setScheduleData(normalizedOriginal);
    await persistModule('work_schedule', normalizedOriginal);
  };

  const persistStaffContactsMap = async (
    nextMap: Record<string, StaffContactInfo>
  ) => {
    if (!hasPermission('staff_roster') || !userEmail) return;
    setStaffContacts(nextMap);
    const items = Object.values(nextMap).filter(
      (c) => c.phone.trim() !== '' || c.email.trim() !== ''
    );
    await saveStaffContacts(
      stripUndefined(items),
      userEmail,
      staffContactsExistInDb
    );
    setStaffContactsExistInDb(true);
  };

  const handleAddStaff = async (
    name: string,
    department: StaffSummary['department'],
    rank?: StaffRank,
    contact?: { phone?: string; email?: string }
  ) => {
    if (!hasPermission('staff_roster')) return;
    const cleanName = name.trim();
    if (!cleanName) return;

    const nextRoster: ParsedScheduleData['roster'] = {
      facilityDuty: scheduleData.roster.facilityDuty.filter((n) => n !== cleanName),
      electricalDuty: (scheduleData.roster.electricalDuty ?? []).filter(
        (n) => n !== cleanName
      ),
      desk: scheduleData.roster.desk.filter((n) => n !== cleanName),
      cleaning: scheduleData.roster.cleaning.filter((n) => n !== cleanName),
      generalAdmin: (scheduleData.roster.generalAdmin ?? []).filter(
        (n) => n !== cleanName
      ),
      studentWorkers: (scheduleData.roster.studentWorkers ?? []).filter(
        (n) => n !== cleanName
      ),
    };

    if (department === '시설·당직') {
      nextRoster.facilityDuty.push(cleanName);
    } else if (department === '전기·당직') {
      nextRoster.electricalDuty!.push(cleanName);
    } else if (department === '안내데스크') {
      nextRoster.desk.push(cleanName);
    } else if (department === '환경관리') {
      nextRoster.cleaning.push(cleanName);
    } else if (department === '일반사무관리') {
      nextRoster.generalAdmin!.push(cleanName);
    } else {
      nextRoster.studentWorkers!.push(cleanName);
    }

    const nextRosterRanks: Record<string, StaffRank> = {
      ...(scheduleData.rosterRanks ?? {}),
    };
    if (rank) {
      nextRosterRanks[cleanName] = rank;
    } else {
      delete nextRosterRanks[cleanName];
    }

    const nextParsed = rebuildParsedFromWeeks(
      scheduleData,
      scheduleData.weeks,
      nextRoster,
      nextRosterRanks
    );
    setScheduleData(nextParsed);
    await persistModule('work_schedule', nextParsed);

    const cleanPhone = (contact?.phone ?? '').trim();
    const cleanEmail = (contact?.email ?? '').trim();
    if (cleanPhone || cleanEmail) {
      const nextMap: Record<string, StaffContactInfo> = {
        ...(staffContacts ?? {}),
        [cleanName]: {
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
        },
      };
      await persistStaffContactsMap(nextMap);
    }

    setSaveFeedback(
      `${cleanName} (${department}${rank ? ` · ${rank}` : ''}) 직원이 등록되었습니다.`
    );
    window.setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleUpdateStaff = async (
    oldName: string,
    newName: string,
    newDepartment: StaffSummary['department'],
    rank?: StaffRank,
    contact?: { phone?: string; email?: string }
  ) => {
    if (!hasPermission('staff_roster')) return;
    const cleanNew = newName.trim();
    if (!cleanNew) return;

    const replaceInList = (list: string[], targetDept: boolean) => {
      const idx = list.indexOf(oldName);
      const filtered = list.filter((n) => n !== oldName && n !== cleanNew);
      if (targetDept) {
        if (idx >= 0) {
          filtered.splice(Math.min(idx, filtered.length), 0, cleanNew);
        } else {
          filtered.push(cleanNew);
        }
      }
      return filtered;
    };

    const nextRoster: ParsedScheduleData['roster'] = {
      facilityDuty: replaceInList(
        scheduleData.roster.facilityDuty,
        newDepartment === '시설·당직'
      ),
      electricalDuty: replaceInList(
        scheduleData.roster.electricalDuty ?? [],
        newDepartment === '전기·당직'
      ),
      desk: replaceInList(scheduleData.roster.desk, newDepartment === '안내데스크'),
      cleaning: replaceInList(
        scheduleData.roster.cleaning,
        newDepartment === '환경관리'
      ),
      generalAdmin: replaceInList(
        scheduleData.roster.generalAdmin ?? [],
        newDepartment === '일반사무관리'
      ),
      studentWorkers: replaceInList(
        scheduleData.roster.studentWorkers ?? [],
        newDepartment === '근로장학생'
      ),
    };

    const nextRosterRanks: Record<string, StaffRank> = {
      ...(scheduleData.rosterRanks ?? {}),
    };
    delete nextRosterRanks[oldName];
    if (rank) {
      nextRosterRanks[cleanNew] = rank;
    } else {
      delete nextRosterRanks[cleanNew];
    }

    const nextWeeks =
      oldName === cleanNew
        ? scheduleData.weeks
        : scheduleData.weeks.map((week) => ({
            ...week,
            days: week.days.map((day) => {
              const updatedDay = { ...day };
              for (const key of SHIFT_CELL_KEYS) {
                const cell = day[key];
                if (cell.entries.some((e) => e.name === oldName)) {
                  const nextEntries = cell.entries.map((e) =>
                    e.name === oldName ? { ...e, name: cleanNew } : e
                  );
                  const rebuiltCell: CellData = {
                    ...cell,
                    entries: nextEntries,
                  };
                  rebuiltCell.raw = serializeCellEntries(rebuiltCell);
                  updatedDay[key] = rebuiltCell;
                }
              }
              return updatedDay;
            }),
          }));

    const nextParsed = rebuildParsedFromWeeks(
      scheduleData,
      nextWeeks,
      nextRoster,
      nextRosterRanks
    );
    setScheduleData(nextParsed);
    if (selectedStaffName === oldName) {
      setSelectedStaffName(cleanNew);
    }
    await persistModule('work_schedule', nextParsed);

    if (contact !== undefined || oldName !== cleanNew) {
      const nextMap: Record<string, StaffContactInfo> = {
        ...(staffContacts ?? {}),
      };
      const prevEntry = nextMap[oldName];
      delete nextMap[oldName];
      const cleanPhone = (contact?.phone ?? prevEntry?.phone ?? '').trim();
      const cleanEmail = (contact?.email ?? prevEntry?.email ?? '').trim();
      if (cleanPhone || cleanEmail) {
        nextMap[cleanNew] = {
          name: cleanNew,
          phone: cleanPhone,
          email: cleanEmail,
        };
      } else {
        delete nextMap[cleanNew];
      }
      await persistStaffContactsMap(nextMap);
    }

    setSaveFeedback(`${cleanNew} 직원 정보가 수정되었습니다.`);
    window.setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleUpdateStaffRank = async (name: string, rank?: StaffRank) => {
    if (!hasPermission('staff_roster')) return;
    const nextRosterRanks: Record<string, StaffRank> = {
      ...(scheduleData.rosterRanks ?? {}),
    };
    if (rank) {
      nextRosterRanks[name] = rank;
    } else {
      delete nextRosterRanks[name];
    }
    const nextParsed = rebuildParsedFromWeeks(
      scheduleData,
      scheduleData.weeks,
      undefined,
      nextRosterRanks
    );
    setScheduleData(nextParsed);
    await persistModule('work_schedule', nextParsed);
    setSaveFeedback(
      `${name} 직원의 직급이 ${rank ?? '미지정'}(으)로 저장되었습니다.`
    );
    window.setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleUpdateStaffContact = async (
    name: string,
    contact: { phone: string; email: string }
  ) => {
    if (!hasPermission('staff_roster')) return;
    const cleanPhone = contact.phone.trim();
    const cleanEmail = contact.email.trim();
    const nextMap: Record<string, StaffContactInfo> = {
      ...(staffContacts ?? {}),
    };
    if (cleanPhone || cleanEmail) {
      nextMap[name] = {
        name,
        phone: cleanPhone,
        email: cleanEmail,
      };
    } else {
      delete nextMap[name];
    }
    await persistStaffContactsMap(nextMap);
    setSaveFeedback(`${name} 직원의 연락처가 보안 DB에 저장되었습니다.`);
    window.setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleDeleteStaff = async (name: string) => {
    if (!hasPermission('staff_roster')) return;

    const nextRoster: ParsedScheduleData['roster'] = {
      facilityDuty: scheduleData.roster.facilityDuty.filter((n) => n !== name),
      electricalDuty: (scheduleData.roster.electricalDuty ?? []).filter(
        (n) => n !== name
      ),
      desk: scheduleData.roster.desk.filter((n) => n !== name),
      cleaning: scheduleData.roster.cleaning.filter((n) => n !== name),
      generalAdmin: (scheduleData.roster.generalAdmin ?? []).filter(
        (n) => n !== name
      ),
      studentWorkers: (scheduleData.roster.studentWorkers ?? []).filter(
        (n) => n !== name
      ),
    };

    const nextRosterRanks: Record<string, StaffRank> = {
      ...(scheduleData.rosterRanks ?? {}),
    };
    delete nextRosterRanks[name];

    const nextWeeks = scheduleData.weeks.map((week) => ({
      ...week,
      days: week.days.map((day) => {
        const updatedDay = { ...day };
        for (const key of SHIFT_CELL_KEYS) {
          const cell = day[key];
          if (cell.entries.some((e) => e.name === name)) {
            const nextEntries = cell.entries.filter((e) => e.name !== name);
            const rebuiltCell: CellData = {
              ...cell,
              entries: nextEntries,
            };
            rebuiltCell.raw = serializeCellEntries(rebuiltCell);
            updatedDay[key] = rebuiltCell;
          }
        }
        return updatedDay;
      }),
    }));

    const nextParsed = rebuildParsedFromWeeks(
      scheduleData,
      nextWeeks,
      nextRoster,
      nextRosterRanks
    );
    setScheduleData(nextParsed);
    if (selectedStaffName === name) {
      setSelectedStaffName(null);
    }
    await persistModule('work_schedule', nextParsed);

    if (staffContacts && staffContacts[name]) {
      const nextMap = { ...staffContacts };
      delete nextMap[name];
      await persistStaffContactsMap(nextMap);
    }

    setSaveFeedback(`${name} 직원이 명부 및 근무표에서 삭제되었습니다.`);
    window.setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleAddMonth = async (yearMonth: string) => {
    if (!hasPermission('work_schedule') || !/^\d{4}-\d{2}$/.test(yearMonth)) return;
    if (availableMonths.includes(yearMonth)) {
      setSelectedMonth(yearMonth);
      setSaveFeedback(`${formatMonthLabel(yearMonth)} 근무표가 이미 등록되어 있습니다.`);
      window.setTimeout(() => setSaveFeedback(null), 3000);
      return;
    }

    const newSlices = buildMonthWeekSlices(
      [],
      yearMonth,
      scheduleData.weeks.length + 1
    );
    const nextWeeks = [...scheduleData.weeks, ...newSlices];
    const nextParsed = rebuildParsedFromWeeks(scheduleData, nextWeeks);
    setScheduleData(nextParsed);
    setSelectedMonth(yearMonth);
    await persistModule('work_schedule', nextParsed);
    const r = getMonthRange(yearMonth);
    setSaveFeedback(
      `${r.label} (${r.start} ~ ${r.end}) 근무표가 추가되었습니다.`
    );
    window.setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleDeleteMonth = async (yearMonth: string) => {
    if (!hasPermission('work_schedule') || availableMonths.length <= 1) return;
    const filtered = scheduleData.weeks.filter(
      (w) => !w.startDate.startsWith(yearMonth)
    );
    const nextParsed = rebuildParsedFromWeeks(scheduleData, filtered);
    setScheduleData(nextParsed);
    const nextMonths = getAvailableYearMonths(nextParsed.allDays);
    const fallbackMonth =
      nextMonths.find((m) => m >= yearMonth) ??
      nextMonths[nextMonths.length - 1] ??
      todayIso.slice(0, 7);
    setSelectedMonth(fallbackMonth);
    await persistModule('work_schedule', nextParsed);
    setSaveFeedback(`${formatMonthLabel(yearMonth)} 근무표가 삭제되었습니다.`);
    window.setTimeout(() => setSaveFeedback(null), 3000);
  };

  const handleImportModuleCsv = async (
    target: CsvModuleTarget,
    csvText: string
  ) => {
    if (!hasPermission('csv_manager')) return;
    if (target === 'work_schedule') {
      const parsed = parseScheduleCsv(csvText);
      if (scheduleData.rosterRanks) {
        parsed.rosterRanks = scheduleData.rosterRanks;
      }
      const preservedElectrical = scheduleData.roster.electricalDuty ?? [];
      const preservedGeneralAdmin = scheduleData.roster.generalAdmin ?? [];
      const preservedStudentWorkers = scheduleData.roster.studentWorkers ?? [];
      const preservedSet = new Set([
        ...preservedElectrical,
        ...preservedGeneralAdmin,
        ...preservedStudentWorkers,
      ]);
      parsed.roster.electricalDuty = preservedElectrical;
      parsed.roster.generalAdmin = preservedGeneralAdmin;
      parsed.roster.studentWorkers = preservedStudentWorkers;
      parsed.roster.facilityDuty = parsed.roster.facilityDuty.filter(
        (n) => !preservedSet.has(n)
      );
      setScheduleData(parsed);
      await persistModule('work_schedule', parsed);
      if (parsed.allDays.length > 0) {
        const kstToday = getTodayIsoKst();
        userPickedDateRef.current = false;
        setSelectedDate(resolveDateForToday(parsed.allDays, kstToday));
        setSelectedMonth(resolveDefaultYearMonth(parsed.allDays, kstToday));
      }
      return;
    }
    if (target === 'court_daily') {
      const parsed = parseCourtDailyCsv(csvText);
      const nextPayload = {
        ...parsed.payload,
        ...(courtDaily.dailyRecords ? { dailyRecords: courtDaily.dailyRecords } : {}),
        ...(courtDaily.sheetSync ? { sheetSync: courtDaily.sheetSync } : {}),
      };
      setCourtDaily(nextPayload);
      await persistModule('court_daily', nextPayload);
      if (parsed.instructorContacts.length > 0 && userEmail) {
        setInstructorContacts(parsed.instructorContacts);
        await saveInstructorContacts(
          stripUndefined(parsed.instructorContacts),
          userEmail,
          contactsExistInDb
        );
      }
      return;
    }
    if (target === 'facility_events') {
      const parsed = parseFacilityEventsCsv(csvText);
      const merged = facilityEvents.notices
        ? { ...parsed, notices: facilityEvents.notices }
        : parsed;
      setFacilityEvents(merged);
      await persistModule('facility_events', merged);
      return;
    }
    if (target === 'student_workers') {
      const parsed = parseStudentWorkersCsv(csvText);
      setStudentWorkers(parsed);
      await persistModule('student_workers', parsed);
      return;
    }
    if (target === 'complaints') {
      const parsed = parseComplaintsCsv(csvText);
      setComplaints(parsed);
      await persistModule('complaints', parsed);
      return;
    }
    if (target === 'training_status') {
      const parsed = parseTrainingStatusCsv(csvText);
      setTrainingStatus(parsed);
      await persistModule('training_status', parsed);
    }
  };

  const handleSeedAllModules = async () => {
    if (!isMainAdmin || !userEmail) return;
    setSyncingAll(true);
    try {
      await savePortalModule(
        'work_schedule',
        MODULE_TITLES.work_schedule,
        stripUndefined(scheduleData),
        userEmail,
        role,
        moduleMeta.work_schedule.existsInDb
      );
      await savePortalModule(
        'shift_rules',
        MODULE_TITLES.shift_rules,
        stripUndefined({ rules: timeRules }),
        userEmail,
        role,
        moduleMeta.shift_rules.existsInDb
      );
      await savePortalModule(
        'court_daily',
        MODULE_TITLES.court_daily,
        stripUndefined(courtDaily),
        userEmail,
        role,
        moduleMeta.court_daily.existsInDb
      );
      await savePortalModule(
        'facility_events',
        MODULE_TITLES.facility_events,
        stripUndefined(facilityEvents),
        userEmail,
        role,
        moduleMeta.facility_events.existsInDb
      );
      await savePortalModule(
        'tennis_broadcast',
        MODULE_TITLES.tennis_broadcast,
        stripUndefined(tennisBroadcast),
        userEmail,
        role,
        moduleMeta.tennis_broadcast.existsInDb
      );
      await savePortalModule(
        'student_workers',
        MODULE_TITLES.student_workers,
        stripUndefined(studentWorkers),
        userEmail,
        role,
        moduleMeta.student_workers.existsInDb
      );
      await savePortalModule(
        'complaints',
        MODULE_TITLES.complaints,
        stripUndefined(complaints),
        userEmail,
        role,
        moduleMeta.complaints.existsInDb
      );
      await savePortalModule(
        'training_status',
        MODULE_TITLES.training_status,
        stripUndefined(trainingStatus),
        userEmail,
        role,
        moduleMeta.training_status.existsInDb
      );
      await savePortalModule(
        'warehouse_catalog',
        MODULE_TITLES.warehouse_catalog,
        stripUndefined(warehouseCatalog),
        userEmail,
        role,
        moduleMeta.warehouse_catalog.existsInDb
      );
      await savePortalModule(
        'lost_found_settings',
        MODULE_TITLES.lost_found_settings,
        stripUndefined(lostFoundSettings),
        userEmail,
        role,
        moduleMeta.lost_found_settings.existsInDb
      );
      await savePortalModule(
        'pilot_settings',
        MODULE_TITLES.pilot_settings,
        stripUndefined(pilotSettings),
        userEmail,
        role,
        moduleMeta.pilot_settings.existsInDb
      );
      await saveInstructorContacts(
        stripUndefined(instructorContacts ?? INITIAL_INSTRUCTOR_CONTACTS),
        userEmail,
        contactsExistInDb
      );
      setSaveFeedback('모든 시트가 실시간 클라우드 DB에 동기화되었습니다.');
      window.setTimeout(() => setSaveFeedback(null), 3500);
    } finally {
      setSyncingAll(false);
    }
  };

  const handleExportCsv = (targetMonth: string | 'all' = effectiveSelectedMonth) => {
    const isAll = targetMonth === 'all';
    const filteredWeeks = isAll
      ? scheduleData.weeks
      : scheduleData.weeks.filter((w) => w.startDate.startsWith(targetMonth));
    const targetWeeks =
      !isAll && filteredWeeks.length === 0
        ? buildMonthWeekSlices([], targetMonth, 1)
        : filteredWeeks;
    const csvContent = exportScheduleToCsv(targetWeeks);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    if (isAll) {
      a.download = `광주시_시민체육센터_근무표_전체_${scheduleData.dateRange.start}_${scheduleData.dateRange.end}.csv`;
    } else {
      const r = getMonthRange(targetMonth);
      a.download = `광주시_시민체육센터_근무표_${r.yearMonth}_${r.start}_${r.end}.csv`;
    }
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectDateManual = (isoDate: string) => {
    userPickedDateRef.current = isoDate !== todayIso;
    setSelectedDate(isoDate);
    if (isoDate.length >= 7) {
      setSelectedMonth(isoDate.slice(0, 7));
    }
  };

  const navigateToTab = (
    tab: PortalSection,
    options?: { scrollTop?: boolean }
  ) => {
    clearExitBackPrompt();
    const prevTab = activeTabRef.current;
    if (tab !== prevTab) {
      setActiveTab(tab);
      if (typeof window !== 'undefined' && isAuthenticated) {
        try {
          const cur = window.history.state;
          const curState = isPortalHistoryState(cur) ? cur : null;

          if (curState?.kind === 'overlay') {
            // Replace the overlay entry (e.g. mobile sidebar or checklist modal) with the destination tab
            window.history.replaceState(
              {
                portalApp: true,
                kind: 'tab',
                tab,
                seq: curState.seq,
              } satisfies PortalHistoryState,
              '',
              buildTabUrl(tab)
            );
          } else if (!curState || curState.kind === 'exit') {
            window.history.replaceState(
              {
                portalApp: true,
                kind: 'exit',
                tab: prevTab,
                seq: 0,
              } satisfies PortalHistoryState,
              '',
              buildTabUrl(prevTab)
            );
            if (hasUserActivation()) {
              window.history.pushState(
                {
                  portalApp: true,
                  kind: 'tab',
                  tab,
                  seq: 1,
                } satisfies PortalHistoryState,
                '',
                buildTabUrl(tab)
              );
            }
          } else if (hasUserActivation()) {
            window.history.pushState(
              {
                portalApp: true,
                kind: 'tab',
                tab,
                seq: curState.seq + 1,
              } satisfies PortalHistoryState,
              '',
              buildTabUrl(tab)
            );
          } else {
            window.history.replaceState(
              {
                portalApp: true,
                kind: 'tab',
                tab,
                seq: curState.seq,
              } satisfies PortalHistoryState,
              '',
              buildTabUrl(tab)
            );
          }
        } catch {
          // ignore history errors
        }
      }
    }
    if (options?.scrollTop) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleHeaderBack = () => {
    if (typeof window !== 'undefined') {
      const cur = window.history.state;
      if (isPortalHistoryState(cur) && cur.kind === 'tab' && cur.seq > 1) {
        window.history.back();
        return;
      }
    }
    navigateToTab('today', { scrollTop: true });
  };

  const handleJumpToday = () => {
    const currentToday = getTodayIsoKst();
    setTodayIso(currentToday);
    userPickedDateRef.current = false;
    setSelectedDate(resolveDateForToday(scheduleData.allDays, currentToday));
    setSelectedMonth(resolveDefaultYearMonth(scheduleData.allDays, currentToday));
    navigateToTab('today', { scrollTop: true });
  };

  const handleSaveNotices = async (nextNotices: PortalNoticeConfig) => {
    const nextPayload: FacilityEventsPayload = {
      ...facilityEvents,
      notices: nextNotices,
    };
    setFacilityEvents(nextPayload);
    await persistModule('facility_events', nextPayload);
  };

  const handleSelectTab = (tab: PortalSection) => {
    if (tab === 'today') {
      const currentToday = getTodayIsoKst();
      setTodayIso(currentToday);
      userPickedDateRef.current = false;
      setSelectedDate(resolveDateForToday(scheduleData.allDays, currentToday));
      setSelectedMonth(resolveDefaultYearMonth(scheduleData.allDays, currentToday));
    }
    navigateToTab(tab);
  };

  const anyUnsynced = Object.entries(moduleMeta).some(
    ([id, m]) =>
      id !== 'pilot_settings' && id !== 'alarm_settings' && !m.existsInDb
  );

  currentPortalUserNameRef.current = currentPortalUserName;

  const handleOpenPortalAlert = (alert: PortalAlertItem) => {
    setPortalAlerts((prev) =>
      prev.map((a) => (a.id === alert.id ? { ...a, read: true } : a))
    );
    setToastAlerts((prev) => prev.filter((a) => a.id !== alert.id));
    if (notificationDrawerOpen) {
      closeNotificationDrawer();
    }
    if (alert.channel === 'pilot_feedback' && isMainAdmin) {
      handlePilotModalTabChange('admin');
      return;
    }
    handleSelectTab(alert.targetTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  dispatchPortalAlertRef.current = (input) => {
    if (!isAuthenticatedRef.current) return;
    const cfg = alarmSettingsRef.current;
    if (!cfg.enabled || !cfg.channels[input.channel]) return;

    const item: PortalAlertItem = {
      ...input,
      createdAtMs: Date.now(),
      timeText: formatAlertNowText(),
      read: false,
    };

    setPortalAlerts((prev) => {
      if (prev.some((p) => p.id === item.id)) return prev;
      return [item, ...prev].slice(0, 40);
    });

    const isMobile = isLikelyMobileDevice();
    const showToast = isMobile ? cfg.mobileBannerEnabled : cfg.pcPopupEnabled;
    if (showToast) {
      setToastAlerts((prev) => {
        if (prev.some((p) => p.id === item.id)) return prev;
        return [item, ...prev].slice(0, 4);
      });
      window.setTimeout(() => {
        setToastAlerts((prev) => prev.filter((t) => t.id !== item.id));
      }, 8500);
    }

    const shouldPlaySound =
      cfg.soundEnabled &&
      !localAlarmMutedRef.current &&
      (isMobile ? cfg.mobileSoundEnabled : cfg.pcSoundEnabled);

    if (shouldPlaySound) {
      const activeCustom =
        cfg.selectedSoundType === 'custom'
          ? customAlarmSoundsRef.current.find(
              (s) => s.soundId === cfg.customSoundId
            )
          : undefined;
      void playConfiguredAlarmSound({
        soundType: activeCustom ? 'custom' : 'builtin',
        builtinSoundId: cfg.builtinSoundId,
        customAudioDataUrl: activeCustom?.audioDataUrl,
        volume: cfg.volume,
      });
    }

    if (isMobile && cfg.vibrateEnabled && !localAlarmMutedRef.current) {
      triggerMobileVibration(Boolean(item.urgent));
    }

    if ((!isMobile && cfg.pcPopupEnabled) || (isMobile && document.hidden)) {
      showBrowserSystemNotification({
        title: `[${item.badge}] ${item.title}`,
        body: item.authorName ? `${item.authorName}: ${item.body}` : item.body,
        tag: item.id,
        onClick: () => handleOpenPortalAlert(item),
      });
    }
  };

  const unreadAlertCount = useMemo(
    () => portalAlerts.filter((a) => !a.read).length,
    [portalAlerts]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="text-xs font-semibold text-slate-500">
          광주시 시민체육센터 포털 연결 중...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <StaffLoginGate
          roster={scheduleData.roster}
          extraStaffNames={allKnownStaffNames}
          authError={authError}
          onLoginStaff={loginAsStaff}
          onLoginGoogle={loginWithGoogle}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        activeMonthLabel={activeMonthRange.label}
        activeMonthRange={{
          start: activeMonthRange.start,
          end: activeMonthRange.end,
        }}
        totalMonths={availableMonths.length}
        totalStaff={staffSummaries.length}
        todayIso={todayIso}
        isOpenMobile={mobileMenuOpen}
        onCloseMobile={closeMobileMenu}
        onJumpToday={handleJumpToday}
        onOpenChangePin={staffSession ? openChangePinModal : undefined}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb / Mobile Logo on left, 1 primary CTA on right */}
        <header className="print:hidden sticky top-0 z-30 h-14 sm:min-h-16 bg-white border-b border-slate-200 px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={openMobileMenu}
              className="md:hidden min-h-[40px] min-w-[40px] -ml-1.5 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg shrink-0"
              aria-label="메뉴 열기"
            >
              <Menu className="w-5 h-5" />
            </button>
            <a
              href="#main"
              onClick={(e) => {
                e.preventDefault();
                handleJumpToday();
              }}
              title="메인 페이지로 이동"
              className="md:hidden flex items-center shrink-0 group"
            >
              <img
                src="/assets/aistudio/image_6c46b955.png"
                alt="광주도시관리공사 로고"
                className="h-6 w-auto object-contain object-left"
              />
            </a>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <a
                href="#main"
                onClick={(e) => {
                  e.preventDefault();
                  handleJumpToday();
                }}
                className="text-slate-400 hover:text-blue-700 font-medium whitespace-nowrap hidden xl:inline transition-colors"
              >
                광주시 시민체육센터
              </a>
              <span className="text-slate-300 hidden xl:inline">/</span>
              <h1 className="font-bold text-slate-900 truncate whitespace-nowrap text-sm sm:text-base">
                {SECTION_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <NotificationBellButton
              unreadCount={unreadAlertCount}
              globallyEnabled={alarmSettings.enabled}
              localMuted={localAlarmMuted}
              onClick={openNotificationDrawer}
            />
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => handleExportCsv(effectiveSelectedMonth)}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {activeMonthRange.month}월 CSV 내보내기
            </button>
          </div>
        </header>

        <main
          className={`flex-1 p-3.5 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-4 sm:space-y-5 ${
            activeTab !== 'today' ? 'pb-20 md:pb-8' : ''
          }`}
        >
          <PilotTopBanner
            settings={pilotSettings}
            visible={pilotSettingsLoaded}
            isMainAdmin={isMainAdmin}
            myCompletedCount={myPilotChecklist?.completedCount ?? 0}
            openFeedbackCount={pilotOpenCount}
            participantCount={pilotParticipantCount}
            switchingLaunch={togglingPilotMode}
            onOpenModal={(tab) => handlePilotModalTabChange(tab)}
            onSwitchToOfficialLaunch={() => handleTogglePilotModeQuick(false)}
          />

          {isMainAdmin && pilotLaunchNotice && !pilotSettings.enabled && (
            <div className="print:hidden bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-emerald-950">
              <div className="font-semibold leading-snug">
                {pilotLaunchNotice}
                <span className="font-normal text-emerald-800 ml-1">
                  (언제든 [권한 · 부관리자 관리]에서 다시 켤 수 있습니다.)
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={togglingPilotMode}
                  onClick={() => void handleTogglePilotModeQuick(true)}
                  className="px-3 py-1 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  되돌리기
                </button>
                <button
                  type="button"
                  onClick={() => setPilotLaunchNotice(null)}
                  className="p-1 text-emerald-700 hover:text-emerald-950 rounded cursor-pointer"
                  aria-label="알림 닫기"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {updateAvailable && (
            <div className="bg-blue-600 text-white rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs shadow-sm">
              <div className="flex items-center gap-2 min-w-0">
                <RefreshCw className={`w-4 h-4 shrink-0 ${applyingUpdate ? 'animate-spin' : ''}`} />
                <span className="font-semibold">
                  새로운 기능{updateVersionLabel ? ` (${updateVersionLabel})` : ''}이 업데이트되었습니다. 로그인과 현재 화면을 유지한 채 바로 적용할 수 있습니다.
                </span>
              </div>
              <button
                type="button"
                disabled={applyingUpdate}
                onClick={async () => {
                  if (applyingUpdate) return;
                  setApplyingUpdate(true);
                  await forceHardRefreshApp(activeTab);
                }}
                className="px-3 py-1.5 text-xs font-bold text-blue-700 bg-white hover:bg-blue-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {applyingUpdate ? '적용 중...' : '지금 최신 화면 적용'}
              </button>
            </div>
          )}

          {saveFeedback && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 text-xs font-semibold text-emerald-800">
              {saveFeedback}
            </div>
          )}

          {staffSession?.isDefaultPin && !dismissDefaultPinBanner && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-950">
              <div className="flex items-center gap-2 min-w-0">
                <KeyRound className="w-4 h-4 text-amber-700 shrink-0" />
                <span className="font-medium">
                  <strong>{staffSession.staffName}</strong>님, 초기 비밀번호(0000)로 로그인되어 있습니다. 안전한 이용을 위해 비밀번호를 변경해 보세요.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={openChangePinModal}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 transition-colors"
                >
                  비밀번호 변경
                </button>
                <button
                  type="button"
                  onClick={() => setDismissDefaultPinBanner(true)}
                  className="p-1 text-amber-700 hover:text-amber-950 rounded"
                  aria-label="알림 닫기"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {isMainAdmin && anyUnsynced && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
              <div className="text-blue-900 font-medium">
                아직 실시간 클라우드 DB에 저장되지 않은 초기 시트가 있습니다. 1회 동기화를 실행하면 모든 직원이 동일한 최신 화면을 볼 수 있습니다.
              </div>
              <button
                type="button"
                disabled={syncingAll}
                onClick={() => void handleSeedAllModules()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Database className="w-3.5 h-3.5" />
                {syncingAll ? '동기화 중...' : 'DB 초기 동기화'}
              </button>
            </div>
          )}

          {activeTab === 'today' && (
            <TodayBriefingView
              scheduleData={scheduleData}
              allDays={scheduleData.allDays}
              selectedDate={selectedDate}
              todayIso={todayIso}
              onSelectDate={handleSelectDateManual}
              onJumpToday={handleJumpToday}
              roster={scheduleData.roster}
              timeRules={timeRules}
              facilityEvents={facilityEvents}
              studentWorkers={studentWorkers}
              complaints={complaints}
              trainingStatus={trainingStatus}
              isEditor={hasPermission('work_schedule')}
              adminDisplayName={adminDisplayName}
              viewerStaffName={viewerStaffName}
              loggedInStaffName={loggedInStaffName}
              onChangeViewerName={handleChangeViewerName}
              onSaveTimeRules={(rules) => void handleSaveTimeRules(rules)}
              onSaveNotices={handleSaveNotices}
              onSelectStaff={(name) => {
                setSelectedStaffName(name);
                navigateToTab('staff', { scrollTop: true });
              }}
              onEditCell={(target) =>
                hasPermission('work_schedule') && openEditTargetModal(target)
              }
              onNavigateTab={(tab) => {
                navigateToTab(tab, { scrollTop: true });
              }}
            />
          )}

          {activeTab === 'daily_work_log' && (
            <DailyWorkLogView
              scheduleData={scheduleData}
              todayIso={todayIso}
              selectedDate={selectedDate}
              onSelectDate={handleSelectDateManual}
              warehouseCatalog={warehouseCatalog}
              warehouseTxns={warehouseTxns}
              isEditor={hasPermission('daily_work_log')}
              currentUserName={
                loggedInStaffName || adminDisplayName || viewerStaffName || '직원'
              }
              allStaffNames={allKnownStaffNames}
              onNavigateWarehouse={() => {
                navigateToTab('warehouse_inventory', { scrollTop: true });
              }}
            />
          )}

          {activeTab === 'staff_community' && (
            <StaffCommunityView
              posts={communityPosts}
              todayIso={todayIso}
              isEditor={hasPermission('staff_community')}
              currentUserName={
                loggedInStaffName || adminDisplayName || viewerStaffName || '직원'
              }
              allStaffNames={allKnownStaffNames}
            />
          )}

          {activeTab === 'lost_found' && (
            <LostAndFoundView
              items={lostItems}
              settings={lostFoundSettings}
              todayIso={todayIso}
              isEditor={hasPermission('lost_found')}
              currentUserName={
                loggedInStaffName || adminDisplayName || viewerStaffName || '직원'
              }
              onSaveSettings={async (next) => {
                setLostFoundSettings(next);
                await persistModule('lost_found_settings', next);
              }}
            />
          )}

          {activeTab === 'warehouse_inventory' && (
            <WarehouseInventoryView
              catalog={warehouseCatalog}
              txns={warehouseTxns}
              todayIso={todayIso}
              isEditor={hasPermission('warehouse_inventory')}
              currentUserName={
                loggedInStaffName || adminDisplayName || viewerStaffName || '직원'
              }
              onSaveCatalog={async (next) => {
                setWarehouseCatalog(next);
                await persistModule('warehouse_catalog', next);
              }}
            />
          )}

          {activeTab === 'monthly' && (
            <MonthlyScheduleView
              weeks={scheduleData.weeks}
              allDays={scheduleData.allDays}
              availableMonths={availableMonths}
              selectedMonth={effectiveSelectedMonth}
              onSelectMonth={setSelectedMonth}
              roster={scheduleData.roster}
              todayIso={todayIso}
              isEditor={hasPermission('work_schedule')}
              hasCustomEdits={moduleMeta.work_schedule.existsInDb}
              viewerStaffName={viewerStaffName}
              onInspectDay={(isoDate) => {
                handleSelectDateManual(isoDate);
                navigateToTab('today', { scrollTop: true });
              }}
              onEditCell={(target) =>
                hasPermission('work_schedule') && openEditTargetModal(target)
              }
              onResetToOriginal={() => void handleResetToOriginal()}
              onAddMonth={handleAddMonth}
              onDeleteMonth={handleDeleteMonth}
            />
          )}

          {activeTab === 'staff' && (
            <StaffRosterView
              key={selectedStaffName ?? (viewerStaffName || 'staff-all')}
              scheduleData={scheduleData}
              studentWorkers={studentWorkers}
              availableMonths={availableMonths}
              selectedMonth={effectiveSelectedMonth}
              onSelectMonth={setSelectedMonth}
              initialSelectedStaff={selectedStaffName ?? (viewerStaffName || null)}
              isEditor={hasPermission('staff_roster')}
              canViewStaffContacts={canViewStaffContacts}
              loggedInStaffName={loggedInStaffName}
              isDefaultPin={Boolean(staffSession?.isDefaultPin)}
              onOpenChangePin={
                staffSession ? openChangePinModal : undefined
              }
              staffContacts={staffContacts}
              onJumpToDate={(isoDate) => {
                handleSelectDateManual(isoDate);
                navigateToTab('today', { scrollTop: true });
              }}
              onNavigateStudentWorkers={() => {
                navigateToTab('student_workers', { scrollTop: true });
              }}
              onAddStaff={handleAddStaff}
              onUpdateStaff={handleUpdateStaff}
              onUpdateStaffRank={handleUpdateStaffRank}
              onUpdateStaffContact={handleUpdateStaffContact}
              onDeleteStaff={handleDeleteStaff}
            />
          )}

          {activeTab === 'court_daily' && (
            <CourtDailyView
              data={courtDaily}
              todayIso={todayIso}
              facilityEvents={facilityEvents}
              isEditor={hasPermission('court_daily')}
              instructorContacts={instructorContacts}
              onSave={async (next) => {
                setCourtDaily(next);
                await persistModule('court_daily', next);
              }}
              onSaveContacts={async (nextContacts) => {
                if (!hasPermission('court_daily') || !userEmail) return;
                setInstructorContacts(nextContacts);
                await saveInstructorContacts(
                  stripUndefined(nextContacts),
                  userEmail,
                  contactsExistInDb
                );
                setSaveFeedback('강사 연락처가 보안 DB에 저장되었습니다.');
                window.setTimeout(() => setSaveFeedback(null), 3000);
              }}
            />
          )}

          {activeTab === 'facility_events' && (
            <FacilityEventsView
              data={facilityEvents}
              todayIso={todayIso}
              isEditor={hasPermission('facility_events')}
              onSave={async (next) => {
                setFacilityEvents(next);
                await persistModule('facility_events', next);
              }}
            />
          )}

          {activeTab === 'tennis_broadcast' && (
            !roleReady ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-lg mx-auto text-center text-xs font-semibold text-slate-500">
                권한 정보를 확인하는 중입니다...
              </div>
            ) : canAccessBroadcast ? (
              <TennisBroadcastView
                data={tennisBroadcast}
                todayIso={todayIso}
                facilityEvents={facilityEvents}
                isEditor={canAccessBroadcast}
                adminDisplayName={adminDisplayName}
                onSave={async (next) => {
                  setTennisBroadcast(next);
                  await persistModule('tennis_broadcast', next);
                }}
              />
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-lg mx-auto text-center space-y-4">
                <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-bold text-slate-900">
                    승인된 직원 전용 메뉴입니다
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    테니스장 안내방송 관리는 관리자가 승인한 직원만 접근할 수 있습니다.
                    <br />
                    좌측 하단의 <span className="font-semibold text-slate-900">Google 계정 로그인</span> 버튼으로 로그인해 주세요.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  일일 근무 현황으로 이동
                </button>
              </div>
            )
          )}

          {activeTab === 'student_workers' && (
            <StudentWorkersView
              data={studentWorkers}
              todayIso={todayIso}
              isEditor={hasPermission('student_workers')}
              registeredStudentWorkers={scheduleData.roster.studentWorkers ?? []}
              onSave={async (next) => {
                setStudentWorkers(next);
                await persistModule('student_workers', next);
              }}
            />
          )}

          {activeTab === 'complaints' && (
            <ComplaintsView
              data={complaints}
              isEditor={hasPermission('complaints')}
              onSave={async (next) => {
                setComplaints(next);
                await persistModule('complaints', next);
              }}
            />
          )}

          {activeTab === 'training_status' && (
            <TrainingStatusView
              data={trainingStatus}
              isEditor={hasPermission('training_status')}
              adminDisplayName={adminDisplayName}
              todayIso={todayIso}
              viewerStaffName={viewerStaffName}
              loggedInStaffName={loggedInStaffName}
              onChangeViewerName={handleChangeViewerName}
              onSave={async (next) => {
                setTrainingStatus(next);
                await persistModule('training_status', next);
              }}
            />
          )}

          {activeTab === 'csv' && (
            <CsvManagerView
              currentData={scheduleData}
              availableMonths={availableMonths}
              selectedMonth={effectiveSelectedMonth}
              onSelectMonth={setSelectedMonth}
              isEditor={hasPermission('csv_manager')}
              hasCustomEdits={moduleMeta.work_schedule.existsInDb}
              onImportModuleCsv={handleImportModuleCsv}
              onExportCsv={handleExportCsv}
              onResetOriginal={handleResetToOriginal}
            />
          )}

          {activeTab === 'admin_roles' && (
            !roleReady ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-lg mx-auto text-center text-xs font-semibold text-slate-500">
                관리자 권한을 확인하는 중입니다...
              </div>
            ) : isMainAdmin ? (
              <AdminRolesView
                syncStatusMap={moduleMeta}
                allStaffNames={allKnownStaffNames}
                onSeedAllModules={handleSeedAllModules}
                onOpenStaffPermissions={(staffName) => {
                  setSelectedStaffName(staffName);
                  navigateToTab('staff', { scrollTop: true });
                }}
                pilotEnabled={pilotSettings.enabled}
                pilotOpenCount={pilotOpenCount}
                pilotParticipantCount={pilotParticipantCount}
                togglingPilotMode={togglingPilotMode}
                onTogglePilotMode={(nextEnabled) =>
                  handleTogglePilotModeQuick(nextEnabled)
                }
                onOpenPilotAdmin={() => handlePilotModalTabChange('admin')}
                todayIso={todayIso}
                alarmSettings={alarmSettings}
                customAlarmSounds={customAlarmSounds}
                onSaveAlarmSettings={handleSaveAlarmSettings}
              />
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-lg mx-auto text-center space-y-4">
                <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-bold text-slate-900">
                    메인 관리자 전용 메뉴입니다
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    권한 · 부관리자 관리는 메인 관리자 및 공동 메인 관리자만 접근할 수 있습니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  일일 근무 현황으로 이동
                </button>
              </div>
            )
          )}

          {activeTab === 'manual' && (
            <HelpManualView
              isEditor={isEditor}
              isMainAdmin={isMainAdmin}
              canAccessBroadcast={canAccessBroadcast}
              onNavigateTab={(tab) => {
                handleSelectTab(tab);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}
        </main>
      </div>

      {editTarget && hasPermission('work_schedule') && (
        <CellEditModal
          target={editTarget}
          roster={scheduleData.roster}
          onClose={closeEditTargetModal}
          onSave={(isoDate, fieldKey, nextCell) =>
            void handleSaveCell(isoDate, fieldKey, nextCell)
          }
        />
      )}

      {changePinOpen && staffSession && (
        <ChangeStaffPinModal
          staffName={staffSession.staffName}
          isDefaultPin={staffSession.isDefaultPin}
          onClose={closeChangePinModal}
          onSubmit={updateMyStaffPin}
        />
      )}

      <PilotFeedbackWidget
        settings={pilotSettings}
        visible={pilotSettingsLoaded}
        openTab={pilotModalTab}
        onChangeOpenTab={handlePilotModalTabChange}
        activeTab={activeTab}
        sectionTitles={SECTION_TITLES}
        isMainAdmin={isMainAdmin}
        currentUserName={currentPortalUserName}
        myStaffId={myPilotStaffId}
        hasCustomPinOrGoogle={Boolean(
          user || (staffSession && !staffSession.isDefaultPin)
        )}
        allStaffNames={allKnownStaffNames}
        feedbackItems={pilotFeedbackItems}
        myChecklist={myPilotChecklist}
        myChecklistExistsInDb={myPilotChecklistExists}
        allChecklists={allPilotChecklists}
        onNavigateTab={(tab) => {
          handleSelectTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenChangePin={
          staffSession ? openChangePinModal : undefined
        }
        onSaveSettings={handleSavePilotSettings}
      />

      <NotificationToastStack
        toasts={toastAlerts}
        onDismiss={(id) =>
          setToastAlerts((prev) => prev.filter((t) => t.id !== id))
        }
        onOpenAlert={handleOpenPortalAlert}
      />

      <NotificationCenterDrawer
        open={notificationDrawerOpen}
        onClose={closeNotificationDrawer}
        alerts={portalAlerts}
        settings={alarmSettings}
        customSounds={customAlarmSounds}
        localMuted={localAlarmMuted}
        onToggleLocalMute={handleToggleLocalAlarmMute}
        onOpenAlert={handleOpenPortalAlert}
        onMarkAllRead={() =>
          setPortalAlerts((prev) => prev.map((a) => ({ ...a, read: true })))
        }
        onClearAll={() => {
          setPortalAlerts([]);
          setToastAlerts([]);
        }}
        isMainAdmin={isMainAdmin}
        todayIso={todayIso}
        adminDisplayName={currentPortalUserName}
        onSaveSettings={handleSaveAlarmSettings}
        onNavigateTab={(tab) => {
          handleSelectTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onTestFullAlert={() => {
          dispatchPortalAlertRef.current({
            id: `test_${Date.now()}`,
            channel: 'staff_community',
            targetTab: 'staff_community',
            badge: '테스트 알림',
            title: '실시간 알림 배너 · 알람 소리 동작 테스트',
            body: 'PC 알림 배너와 모바일 알람 소리·진동이 정상적으로 연결되어 있습니다.',
            authorName: currentPortalUserName || '시스템',
            urgent: false,
          });
        }}
      />

      {activeTab !== 'today' &&
        !mobileMenuOpen &&
        !pilotModalTab &&
        !editTarget &&
        !changePinOpen &&
        !notificationDrawerOpen && (
          <button
            type="button"
            onClick={handleHeaderBack}
            aria-label="이전 화면으로 이동"
            className="md:hidden print:hidden fixed bottom-5 right-4 z-40 inline-flex items-center gap-1.5 px-4 py-3 rounded-xl bg-slate-900/92 hover:bg-slate-900 active:scale-95 text-white text-xs font-bold shadow-lg shadow-slate-900/25 border border-slate-700/80 backdrop-blur-sm transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>이전</span>
          </button>
        )}

      {exitBackToastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="print:hidden pointer-events-none fixed bottom-20 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-xl bg-slate-900/95 text-white text-xs font-semibold shadow-xl border border-slate-700/80 whitespace-nowrap"
        >
          {exitBackToastMessage}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  const isPublicLostFound = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('view') === 'lost' || window.location.hash === '#lost';
  }, []);

  if (isPublicLostFound) {
    return <PublicLostFoundView />;
  }

  return <StaffPortalApp />;
}
