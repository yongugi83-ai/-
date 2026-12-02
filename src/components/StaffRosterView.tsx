import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  Download,
  KeyRound,
  Lock,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MAIN_ADMIN_EMAIL } from '../firebase';
import {
  ALL_MENU_PERMISSION_KEYS,
  MENU_PERMISSION_DEFS,
  type MenuPermissionKey,
  type StaffContactInfo,
  type StudentWorkersPayload,
  type SubAdminRecord,
} from '../types/portal';
import {
  STAFF_DEPARTMENTS,
  STAFF_RANKS,
  type ParsedScheduleData,
  type StaffDepartment,
  type StaffRank,
  type StaffSummary,
} from '../types/schedule';
import {
  buildStaffSummaries,
  formatKoreanDate,
  formatMonthLabel,
  getMonthRange,
} from '../utils/csvParser';

export type { StaffDepartment };

interface StaffRosterViewProps {
  scheduleData: ParsedScheduleData;
  studentWorkers?: StudentWorkersPayload;
  availableMonths: string[];
  selectedMonth: string;
  onSelectMonth: (yearMonth: string) => void;
  initialSelectedStaff?: string | null;
  isEditor: boolean;
  canViewStaffContacts: boolean;
  loggedInStaffName?: string;
  isDefaultPin?: boolean;
  onOpenChangePin?: () => void;
  staffContacts: Record<string, StaffContactInfo> | null;
  onJumpToDate: (isoDate: string) => void;
  onNavigateStudentWorkers?: () => void;
  onAddStaff: (
    name: string,
    department: StaffDepartment,
    rank?: StaffRank,
    contact?: { phone?: string; email?: string }
  ) => Promise<void>;
  onUpdateStaff: (
    oldName: string,
    newName: string,
    newDepartment: StaffDepartment,
    rank?: StaffRank,
    contact?: { phone?: string; email?: string }
  ) => Promise<void>;
  onUpdateStaffRank: (name: string, rank?: StaffRank) => Promise<void>;
  onUpdateStaffContact: (
    name: string,
    contact: { phone: string; email: string }
  ) => Promise<void>;
  onDeleteStaff: (name: string) => Promise<void>;
}

function validatePhoneInput(phone: string): boolean {
  if (!phone) return true;
  return /^[0-9+\-\s()]{7,20}$/.test(phone);
}

function validateEmailInput(email: string): boolean {
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function buildSafeTelHref(phone: string): string | null {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned.length >= 7 ? `tel:${cleaned}` : null;
}

function buildSafeMailtoHref(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return null;
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed)) {
    return null;
  }
  return `mailto:${trimmed}`;
}

function normalizeNameKey(name: string): string {
  return name.replace(/\s+/g, '');
}

const PERMISSION_GROUPS: ReadonlyArray<'근무 일정 관리' | '센터 운영 현황' | '데이터 관리'> = [
  '근무 일정 관리',
  '센터 운영 현황',
  '데이터 관리',
];

function createPermissionMap(defaultValue: boolean): Record<MenuPermissionKey, boolean> {
  const map = {} as Record<MenuPermissionKey, boolean>;
  for (const key of ALL_MENU_PERMISSION_KEYS) {
    map[key] = defaultValue;
  }
  return map;
}

function resolveEffectiveSubAdminPermissions(
  record: SubAdminRecord | undefined
): Record<MenuPermissionKey, boolean> {
  if (!record || !record.active) {
    return createPermissionMap(false);
  }
  if (record.roleLevel === 'main_admin') {
    return createPermissionMap(true);
  }
  if (record.permissions) {
    const map = createPermissionMap(false);
    for (const key of ALL_MENU_PERMISSION_KEYS) {
      map[key] = Boolean(record.permissions[key]);
    }
    return map;
  }
  const legacy = createPermissionMap(true);
  legacy.tennis_broadcast = record.broadcastAllowed !== false;
  return legacy;
}

function countGrantedPermissions(perms: Record<MenuPermissionKey, boolean>): number {
  return ALL_MENU_PERMISSION_KEYS.filter((k) => perms[k]).length;
}

const DEPARTMENTS: readonly StaffDepartment[] = STAFF_DEPARTMENTS;

const DEPT_FILTERS: Array<'전체' | StaffDepartment> = ['전체', ...DEPARTMENTS];

type AdminColumnMode = 'all' | 'contact' | 'stats';

export const StaffRosterView: React.FC<StaffRosterViewProps> = ({
  scheduleData,
  studentWorkers,
  availableMonths,
  selectedMonth,
  onSelectMonth,
  initialSelectedStaff,
  isEditor,
  canViewStaffContacts,
  loggedInStaffName,
  isDefaultPin,
  onOpenChangePin,
  staffContacts,
  onJumpToDate,
  onNavigateStudentWorkers,
  onAddStaff,
  onUpdateStaff,
  onUpdateStaffRank,
  onUpdateStaffContact,
  onDeleteStaff,
}) => {
  const { isMainAdmin, subAdmins, saveStaffMenuPermissions } = useAuth();

  const [periodMode, setPeriodMode] = useState<'month' | 'all'>('month');
  const [deptFilter, setDeptFilter] = useState<'전체' | StaffDepartment>('전체');
  const [rankFilter, setRankFilter] = useState<'전체' | '미지정' | StaffRank>('전체');
  const [sortByRank, setSortByRank] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [adminColumnMode, setAdminColumnMode] = useState<AdminColumnMode>('all');

  const staffSummaries = useMemo(
    () =>
      buildStaffSummaries(
        scheduleData,
        periodMode === 'all' ? 'all' : selectedMonth,
        studentWorkers
      ),
    [scheduleData, periodMode, selectedMonth, studentWorkers]
  );

  const monthRange = useMemo(
    () => getMonthRange(selectedMonth),
    [selectedMonth]
  );

  const [selectedName, setSelectedName] = useState<string>(
    () => initialSelectedStaff || staffSummaries[0]?.name || ''
  );

  // Add / Edit modal state
  const [editorModal, setEditorModal] = useState<
    | { mode: 'add' }
    | { mode: 'edit'; oldName: string; oldDepartment: StaffDepartment }
    | null
  >(null);
  const [formName, setFormName] = useState('');
  const [formDept, setFormDept] = useState<StaffDepartment>('시설·당직');
  const [formRank, setFormRank] = useState<StaffRank | ''>('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [updatingRankName, setUpdatingRankName] = useState<string | null>(null);

  // Inline contact editor state in Personal Schedule panel
  const [editingContactFor, setEditingContactFor] = useState<string | null>(null);
  const [inlinePhone, setInlinePhone] = useState('');
  const [inlineEmail, setInlineEmail] = useState('');
  const [inlineContactError, setInlineContactError] = useState<string | null>(null);
  const [savingInlineContact, setSavingInlineContact] = useState(false);

  // Main Admin granular menu permission editor state
  const [permPanelExpanded, setPermPanelExpanded] = useState(true);
  const [draftPerms, setDraftPerms] = useState<Record<MenuPermissionKey, boolean>>(() =>
    createPermissionMap(false)
  );
  const [quickLinkEmail, setQuickLinkEmail] = useState('');
  const [linkingEmail, setLinkingEmail] = useState(false);
  const [savingPerms, setSavingPerms] = useState(false);
  const [permFeedback, setPermFeedback] = useState<string | null>(null);
  const [permError, setPermError] = useState<string | null>(null);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<StaffSummary | null>(null);

  const subAdminLookup = useMemo(() => {
    const byEmail = new Map<string, SubAdminRecord>();
    const byName = new Map<string, SubAdminRecord>();
    for (const sa of subAdmins) {
      const em = sa.email.trim().toLowerCase();
      if (em) byEmail.set(em, sa);
      const nk = normalizeNameKey(sa.name);
      if (nk && !byName.has(nk)) byName.set(nk, sa);
    }
    return { byEmail, byName };
  }, [subAdmins]);

  const getStaffPermissionInfo = (staffName: string) => {
    const contactEmail = (staffContacts?.[staffName]?.email ?? '').trim().toLowerCase();
    const matchedRecord =
      (contactEmail ? subAdminLookup.byEmail.get(contactEmail) : undefined) ??
      subAdminLookup.byName.get(normalizeNameKey(staffName));
    const linkedEmail = contactEmail || (matchedRecord?.email ?? '').trim().toLowerCase();
    const isPrimaryMain = linkedEmail === MAIN_ADMIN_EMAIL.toLowerCase();
    const isCoMain =
      !isPrimaryMain &&
      Boolean(matchedRecord?.active && matchedRecord.roleLevel === 'main_admin');
    const effectivePerms = isPrimaryMain
      ? createPermissionMap(true)
      : resolveEffectiveSubAdminPermissions(matchedRecord);
    const grantedCount = countGrantedPermissions(effectivePerms);
    return {
      linkedEmail,
      matchedRecord,
      isPrimaryMain,
      isCoMain,
      effectivePerms,
      grantedCount,
    };
  };

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = staffSummaries.filter((s) => {
      const matchDept = deptFilter === '전체' || s.department === deptFilter;
      const matchRank =
        rankFilter === '전체'
          ? true
          : rankFilter === '미지정'
          ? !s.rank
          : s.rank === rankFilter;
      const contact = canViewStaffContacts ? staffContacts?.[s.name] : undefined;
      const matchQuery =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (contact?.phone && contact.phone.toLowerCase().includes(q)) ||
        (contact?.email && contact.email.toLowerCase().includes(q));
      return matchDept && matchRank && matchQuery;
    });

    if (!sortByRank) return list;

    return [...list].sort((a, b) => {
      const idxA = a.rank ? STAFF_RANKS.indexOf(a.rank) : Number.MAX_SAFE_INTEGER;
      const idxB = b.rank ? STAFF_RANKS.indexOf(b.rank) : Number.MAX_SAFE_INTEGER;
      if (idxA !== idxB) return idxA - idxB;
      return a.name.localeCompare(b.name, 'ko');
    });
  }, [
    staffSummaries,
    deptFilter,
    rankFilter,
    sortByRank,
    searchQuery,
    canViewStaffContacts,
    staffContacts,
  ]);

  const activeStaff = useMemo(
    () =>
      staffSummaries.find((s) => s.name === selectedName) ??
      filteredStaff[0] ??
      null,
    [staffSummaries, filteredStaff, selectedName]
  );

  const activeContact =
    canViewStaffContacts && activeStaff
      ? staffContacts?.[activeStaff.name]
      : undefined;

  const activePermInfo = useMemo(() => {
    if (!activeStaff) return null;
    return getStaffPermissionInfo(activeStaff.name);
  }, [activeStaff, staffContacts, subAdminLookup]);

  const activePermSyncKey = useMemo(() => {
    if (!activeStaff || !activePermInfo) return '';
    return JSON.stringify({
      name: activeStaff.name,
      email: activePermInfo.linkedEmail,
      isPrimaryMain: activePermInfo.isPrimaryMain,
      isCoMain: activePermInfo.isCoMain,
      perms: activePermInfo.effectivePerms,
    });
  }, [activeStaff, activePermInfo]);

  useEffect(() => {
    if (!activePermInfo) {
      setDraftPerms(createPermissionMap(false));
      setQuickLinkEmail('');
      setPermFeedback(null);
      setPermError(null);
      return;
    }
    setDraftPerms({ ...activePermInfo.effectivePerms });
    setQuickLinkEmail('');
    setPermFeedback(null);
    setPermError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePermSyncKey]);

  const draftGrantedCount = useMemo(
    () => countGrantedPermissions(draftPerms),
    [draftPerms]
  );

  const hasUnsavedPermChanges = useMemo(() => {
    if (!activePermInfo) return false;
    return ALL_MENU_PERMISSION_KEYS.some(
      (key) => Boolean(draftPerms[key]) !== Boolean(activePermInfo.effectivePerms[key])
    );
  }, [draftPerms, activePermInfo]);

  const handleQuickLinkEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStaff || !isMainAdmin || linkingEmail) return;
    const cleanEmail = quickLinkEmail.trim().toLowerCase();
    if (!cleanEmail || !validateEmailInput(cleanEmail)) {
      setPermError('올바른 Google 이메일 주소를 입력해 주세요. (예: name@gmail.com)');
      return;
    }
    setLinkingEmail(true);
    setPermError(null);
    setPermFeedback(null);
    try {
      await onUpdateStaffContact(activeStaff.name, {
        phone: activeContact?.phone ?? '',
        email: cleanEmail,
      });
      setQuickLinkEmail('');
      setPermFeedback(
        `${activeStaff.name} 직원의 Google 이메일(${cleanEmail})이 연결되었습니다. 아래에서 부여할 메뉴 권한을 체크해 주세요.`
      );
    } catch {
      setPermError('이메일 저장 중 오류가 발생했습니다.');
    } finally {
      setLinkingEmail(false);
    }
  };

  const handleSaveStaffPermissions = async () => {
    if (!activeStaff || !activePermInfo || !isMainAdmin || savingPerms) return;
    const targetEmail = activePermInfo.linkedEmail;
    if (!targetEmail || !validateEmailInput(targetEmail)) {
      setPermError('권한을 부여하려면 먼저 해당 직원의 Google 이메일을 연결해 주세요.');
      return;
    }
    setSavingPerms(true);
    setPermError(null);
    setPermFeedback(null);
    try {
      const checkedCount = countGrantedPermissions(draftPerms);
      await saveStaffMenuPermissions({
        email: targetEmail,
        name: activeStaff.name,
        note: `${activeStaff.department}${activeStaff.rank ? ` · ${activeStaff.rank}` : ''}`,
        permissions: draftPerms,
      });
      setPermFeedback(
        checkedCount === 0
          ? `${activeStaff.name} 직원의 추가 관리자 권한을 모두 해제했습니다. (일반 직원 기본 권한 적용)`
          : `${activeStaff.name} 직원의 메뉴 권한 ${checkedCount}/${ALL_MENU_PERMISSION_KEYS.length}개가 저장되었습니다. Google 로그인 시 즉시 반영됩니다.`
      );
    } catch (err) {
      setPermError(
        err instanceof Error ? err.message : '권한 저장 중 오류가 발생했습니다.'
      );
    } finally {
      setSavingPerms(false);
    }
  };

  const normalizedLoggedInName = loggedInStaffName
    ? normalizeNameKey(loggedInStaffName)
    : '';

  const isViewingOwnProfile = Boolean(
    normalizedLoggedInName &&
      activeStaff &&
      normalizeNameKey(activeStaff.name) === normalizedLoggedInName
  );

  const showContactCols = !isEditor || adminColumnMode !== 'stats';
  const showStatsCols = isEditor && adminColumnMode !== 'contact';
  const emptyColSpan =
    3 + (showContactCols ? 2 : 0) + (showStatsCols ? 4 : 0) + (isEditor ? 1 : 0);

  const handleDownloadPersonalCsv = (staff: StaffSummary) => {
    const contact = canViewStaffContacts ? staffContacts?.[staff.name] : undefined;
    const header = canViewStaffContacts
      ? '일자,요일,성명,직급,휴대폰,이메일,근무파트,구분,특이사항'
      : '일자,요일,성명,직급,근무파트,구분,특이사항';
    const rows = staff.records.map((r) =>
      (canViewStaffContacts
        ? [
            r.isoDate,
            r.dayLabel,
            staff.name,
            staff.rank ?? '미지정',
            contact?.phone ?? '',
            contact?.email ?? '',
            r.roleLabel,
            r.slotLabel,
            r.note ? r.note : '',
          ]
        : [
            r.isoDate,
            r.dayLabel,
            staff.name,
            staff.rank ?? '미지정',
            r.roleLabel,
            r.slotLabel,
            r.note ? r.note : '',
          ]
      ).join(',')
    );
    const csv = '\uFEFF' + [header, ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const periodSuffix = periodMode === 'all' ? '전체' : monthRange.yearMonth;
    a.download = `${staff.name}_근무일정_${periodSuffix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openAddModal = () => {
    setFormName('');
    setFormDept(deptFilter !== '전체' ? deptFilter : '시설·당직');
    setFormRank(
      rankFilter !== '전체' && rankFilter !== '미지정' ? rankFilter : ''
    );
    setFormPhone('');
    setFormEmail('');
    setFormError(null);
    setEditorModal({ mode: 'add' });
  };

  const openEditModal = (staff: StaffSummary) => {
    const contact = staffContacts?.[staff.name];
    setFormName(staff.name);
    setFormDept(staff.department);
    setFormRank(staff.rank ?? '');
    setFormPhone(contact?.phone ?? '');
    setFormEmail(contact?.email ?? '');
    setFormError(null);
    setEditorModal({
      mode: 'edit',
      oldName: staff.name,
      oldDepartment: staff.department,
    });
  };

  const handleQuickRankChange = async (name: string, nextValue: string) => {
    if (!isEditor || updatingRankName) return;
    setUpdatingRankName(name);
    try {
      await onUpdateStaffRank(name, nextValue ? (nextValue as StaffRank) : undefined);
    } finally {
      setUpdatingRankName(null);
    }
  };

  const startInlineContactEdit = (staff: StaffSummary) => {
    const contact = staffContacts?.[staff.name];
    setInlinePhone(contact?.phone ?? '');
    setInlineEmail(contact?.email ?? '');
    setInlineContactError(null);
    setEditingContactFor(staff.name);
  };

  const handleSaveInlineContact = async (e: React.FormEvent, name: string) => {
    e.preventDefault();
    if (!isEditor || savingInlineContact) return;
    const cleanPhone = inlinePhone.trim();
    const cleanEmail = inlineEmail.trim();
    if (!validatePhoneInput(cleanPhone)) {
      setInlineContactError('올바른 핸드폰 번호 형식을 입력해 주세요. (예: 010-1234-5678)');
      return;
    }
    if (!validateEmailInput(cleanEmail)) {
      setInlineContactError('올바른 이메일 주소를 입력해 주세요.');
      return;
    }
    setSavingInlineContact(true);
    setInlineContactError(null);
    try {
      await onUpdateStaffContact(name, { phone: cleanPhone, email: cleanEmail });
      setEditingContactFor(null);
    } catch {
      setInlineContactError('연락처 저장 중 오류가 발생했습니다.');
    } finally {
      setSavingInlineContact(false);
    }
  };

  const handleSubmitEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editorModal || submitting) return;

    const cleanName = formName.trim();
    if (!cleanName) {
      setFormError('직원 성명을 입력해 주세요.');
      return;
    }

    const cleanPhone = formPhone.trim();
    const cleanEmail = formEmail.trim();
    if (!validatePhoneInput(cleanPhone)) {
      setFormError('올바른 핸드폰 번호 형식을 입력해 주세요. (예: 010-1234-5678)');
      return;
    }
    if (!validateEmailInput(cleanEmail)) {
      setFormError('올바른 이메일 주소를 입력해 주세요.');
      return;
    }

    const duplicate = staffSummaries.some((s) => {
      if (editorModal.mode === 'edit' && s.name === editorModal.oldName) {
        return false;
      }
      return s.name === cleanName;
    });
    if (duplicate) {
      setFormError(`"${cleanName}" 직원이 이미 등록되어 있습니다.`);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    const nextRank = formRank ? formRank : undefined;
    const nextContact = { phone: cleanPhone, email: cleanEmail };
    try {
      if (editorModal.mode === 'add') {
        await onAddStaff(cleanName, formDept, nextRank, nextContact);
      } else {
        await onUpdateStaff(
          editorModal.oldName,
          cleanName,
          formDept,
          nextRank,
          nextContact
        );
      }
      setSelectedName(cleanName);
      setEditorModal(null);
    } catch {
      setFormError('저장 중 오류가 발생했습니다. 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || submitting) return;
    setSubmitting(true);
    try {
      const deletingName = deleteTarget.name;
      await onDeleteStaff(deletingName);
      if (selectedName === deletingName) {
        setSelectedName('');
      }
      setDeleteTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Staff Directory Table */}
      <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isEditor ? '직원별 근무 집계 · 연락처' : '직원 명단 · 연락처'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {isEditor
                  ? periodMode === 'all'
                    ? `전체 등록 기간(${scheduleData.dateRange.start} ~ ${scheduleData.dateRange.end}) 누적 통계입니다`
                    : `${monthRange.label} (${monthRange.start} ~ ${monthRange.end}) 1일~말일 기준 통계입니다`
                  : periodMode === 'all'
                  ? `전체 등록 기간(${scheduleData.dateRange.start} ~ ${scheduleData.dateRange.end}) 기준 · 직원을 선택해 개인 일정을 확인하세요`
                  : `${monthRange.label} (${monthRange.start} ~ ${monthRange.end}) 기준 · 직원을 선택해 개인 일정을 확인하세요`}
              </p>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    canViewStaffContacts
                      ? '이름 · 휴대폰 · 이메일 검색'
                      : '직원 이름 검색'
                  }
                  aria-label="직원 검색"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              {isEditor && (
                <button
                  type="button"
                  onClick={openAddModal}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  직원 등록
                </button>
              )}
            </div>
          </div>

          {/* Month Period Filter (Default: 월 단위 1일~말일) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {availableMonths.map((ym) => {
              const active = periodMode === 'month' && selectedMonth === ym;
              return (
                <button
                  key={ym}
                  type="button"
                  onClick={() => {
                    setPeriodMode('month');
                    onSelectMonth(ym);
                  }}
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
            <button
              type="button"
              onClick={() => setPeriodMode('all')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                periodMode === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              전체 누적
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                {DEPT_FILTERS.map((dept) => {
                  const active = deptFilter === dept;
                  return (
                    <button
                      key={dept}
                      type="button"
                      onClick={() => setDeptFilter(dept)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {dept}
                    </button>
                  );
                })}
              </div>

              <select
                value={rankFilter}
                onChange={(e) =>
                  setRankFilter(e.target.value as '전체' | '미지정' | StaffRank)
                }
                aria-label="직급 필터"
                className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="전체">전체 직급</option>
                {STAFF_RANKS.map((rank) => (
                  <option key={rank} value={rank}>
                    {rank}
                  </option>
                ))}
                <option value="미지정">직급 미지정</option>
              </select>

              <button
                type="button"
                onClick={() => setSortByRank((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  sortByRank
                    ? 'bg-blue-50 text-blue-700 border-blue-300'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                직급순 정렬
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isEditor && (
                <div
                  className="inline-flex p-0.5 bg-slate-100 rounded-lg border border-slate-200"
                  role="group"
                  aria-label="표시 컬럼 전환"
                >
                  {(
                    [
                      { id: 'all', label: '전체 보기' },
                      { id: 'contact', label: '연락처만' },
                      { id: 'stats', label: '근무통계만' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAdminColumnMode(opt.id)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                        adminColumnMode === opt.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
              <span className="text-xs font-mono tabular-nums text-slate-500">
                총 {filteredStaff.length}명
              </span>
            </div>
          </div>
        </div>

        {/* Safe-mode banner for default 0000 PIN regular staff */}
        {!isEditor && !canViewStaffContacts && (
          <div className="px-5 py-3 bg-amber-50/90 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2 text-xs text-amber-900">
              <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                {isDefaultPin
                  ? '개인정보 보호를 위해 초기 비밀번호(0000)를 변경한 직원만 휴대폰·이메일을 열람할 수 있습니다.'
                  : '직원 휴대폰·이메일은 비밀번호를 설정한 직원 또는 로그인한 관리자에게만 표시됩니다.'}
              </span>
            </div>
            {onOpenChangePin && (
              <button
                type="button"
                onClick={onOpenChangePin}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                비밀번호 변경
              </button>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">성명</th>
                <th className="py-2.5 px-3 whitespace-nowrap">직급</th>
                <th className="py-2.5 px-3 whitespace-nowrap">소속 파트</th>
                {showContactCols && (
                  <>
                    <th className="py-2.5 px-3 whitespace-nowrap">휴대폰</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">이메일</th>
                  </>
                )}
                {showStatsCols && (
                  <>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">총 근무일</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">당직</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      시차(오전/오후)
                    </th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">주말</th>
                  </>
                )}
                {isEditor && (
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">관리</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredStaff.map((staff) => {
                const isSelected = activeStaff?.name === staff.name;
                const isOwnRow = Boolean(
                  normalizedLoggedInName &&
                    normalizeNameKey(staff.name) === normalizedLoggedInName
                );
                const contact = canViewStaffContacts
                  ? staffContacts?.[staff.name]
                  : undefined;
                const telHref = contact?.phone
                  ? buildSafeTelHref(contact.phone)
                  : null;
                const mailtoHref = contact?.email
                  ? buildSafeMailtoHref(contact.email)
                  : null;

                const staffPermInfo = isMainAdmin
                  ? getStaffPermissionInfo(staff.name)
                  : null;

                return (
                  <tr
                    key={staff.name}
                    onClick={() => {
                      setSelectedName(staff.name);
                      setEditingContactFor(null);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                      <span>{staff.name}</span>
                      {isOwnRow && (
                        <span className="ml-1.5 text-[10px] font-semibold text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">
                          본인
                        </span>
                      )}
                      {staffPermInfo && staffPermInfo.isPrimaryMain && (
                        <span className="ml-1.5 text-[10px] font-bold text-blue-800 bg-blue-100 px-1.5 py-0.5 rounded">
                          대표 메인
                        </span>
                      )}
                      {staffPermInfo && staffPermInfo.isCoMain && (
                        <span className="ml-1.5 text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                          공동 메인
                        </span>
                      )}
                      {staffPermInfo &&
                        !staffPermInfo.isPrimaryMain &&
                        !staffPermInfo.isCoMain &&
                        staffPermInfo.grantedCount > 0 && (
                          <span className="ml-1.5 text-[10px] font-semibold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded tabular-nums">
                            {staffPermInfo.grantedCount === ALL_MENU_PERMISSION_KEYS.length
                              ? '전체 권한'
                              : `권한 ${staffPermInfo.grantedCount}/${ALL_MENU_PERMISSION_KEYS.length}`}
                          </span>
                        )}
                      {staffPermInfo &&
                        !staffPermInfo.isPrimaryMain &&
                        !staffPermInfo.isCoMain &&
                        staffPermInfo.matchedRecord &&
                        !staffPermInfo.matchedRecord.active && (
                          <span className="ml-1.5 text-[10px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            권한 해제
                          </span>
                        )}
                      {isEditor && staff.leaveCount > 0 && (
                        <span className="ml-1.5 text-[11px] font-semibold text-rose-600">
                          공가 {staff.leaveCount}
                        </span>
                      )}
                    </td>
                    <td
                      className="py-2.5 px-3 whitespace-nowrap"
                      onClick={(e) => {
                        if (isEditor) e.stopPropagation();
                      }}
                    >
                      {isEditor ? (
                        <select
                          value={staff.rank ?? ''}
                          disabled={updatingRankName === staff.name}
                          onChange={(e) =>
                            void handleQuickRankChange(staff.name, e.target.value)
                          }
                          aria-label={`${staff.name} 직급 설정`}
                          className={`px-2 py-1 text-xs rounded-md border bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                            staff.rank
                              ? 'border-slate-300 text-slate-800 font-semibold'
                              : 'border-slate-200 text-slate-400'
                          }`}
                        >
                          <option value="">미지정</option>
                          {STAFF_RANKS.map((rank) => (
                            <option key={rank} value={rank}>
                              {rank}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={
                            staff.rank
                              ? 'font-semibold text-slate-700'
                              : 'text-slate-400'
                          }
                        >
                          {staff.rank ?? '미지정'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                      {staff.department}
                    </td>

                    {showContactCols && (
                      <>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {canViewStaffContacts ? (
                            contact?.phone ? (
                              telHref ? (
                                <a
                                  href={telHref}
                                  onClick={(e) => e.stopPropagation()}
                                  className="font-mono tabular-nums text-blue-700 hover:underline"
                                >
                                  {contact.phone}
                                </a>
                              ) : (
                                <span className="font-mono tabular-nums text-slate-700">
                                  {contact.phone}
                                </span>
                              )
                            ) : (
                              <span className="text-[11px] text-slate-400">미등록</span>
                            )
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                              <Lock className="w-3 h-3 shrink-0" />
                              비번 변경 후 확인
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {canViewStaffContacts ? (
                            contact?.email ? (
                              mailtoHref ? (
                                <a
                                  href={mailtoHref}
                                  onClick={(e) => e.stopPropagation()}
                                  title={contact.email}
                                  className="block max-w-[180px] truncate text-slate-700 hover:text-blue-700 hover:underline"
                                >
                                  {contact.email}
                                </a>
                              ) : (
                                <span
                                  title={contact.email}
                                  className="block max-w-[180px] truncate text-slate-700"
                                >
                                  {contact.email}
                                </span>
                              )
                            ) : (
                              <span className="text-[11px] text-slate-400">미등록</span>
                            )
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              비번 변경 후 확인
                            </span>
                          )}
                        </td>
                      </>
                    )}

                    {showStatsCols && (
                      <>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                          {staff.totalDays}일
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {staff.dutyCount}회
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {staff.staggeredAmCount} / {staff.staggeredPmCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {staff.weekendCount}일
                        </td>
                      </>
                    )}

                    {isEditor && (
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(staff)}
                            aria-label={`${staff.name} 편집`}
                            title="직원 정보 편집"
                            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(staff)}
                            aria-label={`${staff.name} 삭제`}
                            title="직원 삭제"
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {filteredStaff.length === 0 && (
                <tr>
                  <td
                    colSpan={emptyColSpan}
                    className="py-8 text-center text-xs text-slate-500"
                  >
                    검색 조건에 일치하는 직원이 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Right Column: Personal Info, Main-Admin Menu Permissions, & Schedule Timeline */}
      <div className="xl:col-span-5 space-y-5 flex flex-col">
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col max-h-[640px]">
        {activeStaff ? (
          <>
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500">
                  {activeStaff.department} · {activeStaff.rank ?? '직급 미지정'}
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  {activeStaff.name} 개인 근무 일정
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {isEditor && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditModal(activeStaff)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      편집
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(activeStaff)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      삭제
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={activeStaff.records.length === 0}
                  onClick={() => handleDownloadPersonalCsv(activeStaff)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  개인 CSV 저장
                </button>
              </div>
            </div>

            {/* Staff Contact Info Strip (Safe Mode: Admins + PIN-changed staff) */}
            <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/80">
              {isEditor ? (
                editingContactFor === activeStaff.name ? (
                  <form
                    onSubmit={(e) => void handleSaveInlineContact(e, activeStaff.name)}
                    className="space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label
                          htmlFor="inline-staff-phone"
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          휴대폰 번호
                        </label>
                        <input
                          id="inline-staff-phone"
                          type="tel"
                          value={inlinePhone}
                          onChange={(e) => {
                            setInlinePhone(e.target.value);
                            if (inlineContactError) setInlineContactError(null);
                          }}
                          placeholder="예: 010-1234-5678"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="inline-staff-email"
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          이메일
                        </label>
                        <input
                          id="inline-staff-email"
                          type="email"
                          value={inlineEmail}
                          onChange={(e) => {
                            setInlineEmail(e.target.value);
                            if (inlineContactError) setInlineContactError(null);
                          }}
                          placeholder="예: staff@gwangju.or.kr"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>
                    {inlineContactError && (
                      <div className="text-[11px] text-rose-700 font-medium">
                        {inlineContactError}
                      </div>
                    )}
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={savingInlineContact}
                        onClick={() => setEditingContactFor(null)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        취소
                      </button>
                      <button
                        type="submit"
                        disabled={savingInlineContact}
                        className="px-3 py-1 text-[11px] font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
                      >
                        {savingInlineContact ? '저장 중...' : '연락처 저장'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700">
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        {activeContact?.phone ? (
                          buildSafeTelHref(activeContact.phone) ? (
                            <a
                              href={buildSafeTelHref(activeContact.phone) ?? undefined}
                              className="text-blue-700 hover:underline"
                            >
                              {activeContact.phone}
                            </a>
                          ) : (
                            activeContact.phone
                          )
                        ) : (
                          <span className="font-sans text-slate-400">
                            휴대폰 미등록
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        {activeContact?.email ? (
                          buildSafeMailtoHref(activeContact.email) ? (
                            <a
                              href={buildSafeMailtoHref(activeContact.email) ?? undefined}
                              className="text-slate-700 hover:text-blue-700 hover:underline"
                            >
                              {activeContact.email}
                            </a>
                          ) : (
                            activeContact.email
                          )
                        ) : (
                          <span className="text-slate-400">이메일 미등록</span>
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => startInlineContactEdit(activeStaff)}
                      className="text-[11px] font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
                    >
                      연락처 수정
                    </button>
                  </div>
                )
              ) : canViewStaffContacts ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700">
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {activeContact?.phone ? (
                      buildSafeTelHref(activeContact.phone) ? (
                        <a
                          href={buildSafeTelHref(activeContact.phone) ?? undefined}
                          className="text-blue-700 hover:underline"
                        >
                          {activeContact.phone}
                        </a>
                      ) : (
                        activeContact.phone
                      )
                    ) : (
                      <span className="font-sans text-slate-400">휴대폰 미등록</span>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {activeContact?.email ? (
                      buildSafeMailtoHref(activeContact.email) ? (
                        <a
                          href={buildSafeMailtoHref(activeContact.email) ?? undefined}
                          className="text-slate-700 hover:text-blue-700 hover:underline"
                        >
                          {activeContact.email}
                        </a>
                      ) : (
                        activeContact.email
                      )
                    ) : (
                      <span className="text-slate-400">이메일 미등록</span>
                    )}
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      초기 비밀번호(0000)를 변경하면 직원 휴대폰·이메일을 확인할 수 있습니다.
                    </span>
                  </div>
                  {onOpenChangePin && (
                    <button
                      type="button"
                      onClick={onOpenChangePin}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-800 bg-amber-100 border border-amber-300 rounded-md hover:bg-amber-200 whitespace-nowrap"
                    >
                      <KeyRound className="w-3 h-3" />
                      비밀번호 변경
                    </button>
                  )}
                </div>
              )}
            </div>

            {(isEditor || isViewingOwnProfile) && (
              <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/60 text-center">
                <div className="py-3 px-2">
                  <div className="text-[11px] text-slate-500">총 근무일</div>
                  <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {activeStaff.totalDays}일
                  </div>
                </div>
                <div className="py-3 px-2">
                  <div className="text-[11px] text-slate-500">당직</div>
                  <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {activeStaff.dutyCount}회
                  </div>
                </div>
                <div className="py-3 px-2">
                  <div className="text-[11px] text-slate-500">주말 근무</div>
                  <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {activeStaff.weekendCount}일
                  </div>
                </div>
              </div>
            )}

            <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
              {activeStaff.records.length > 0 ? (
                activeStaff.records.map((rec, idx) => (
                  <button
                    key={`${rec.isoDate}-${rec.roleLabel}-${idx}`}
                    type="button"
                    onClick={() => {
                      if (
                        rec.category === 'student_worker' &&
                        onNavigateStudentWorkers
                      ) {
                        onNavigateStudentWorkers();
                      } else {
                        onJumpToDate(rec.isoDate);
                      }
                    }}
                    className="w-full px-5 py-3 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900 tabular-nums">
                        {formatKoreanDate(rec.isoDate)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {rec.roleLabel} · {rec.slotLabel}
                      </div>
                    </div>
                    <div className="text-right">
                      {rec.note ? (
                        <span
                          className={`text-xs font-mono tabular-nums font-semibold ${
                            rec.isLeave ? 'text-rose-700' : 'text-blue-700'
                          }`}
                        >
                          {rec.note}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">정상 배정</span>
                      )}
                    </div>
                  </button>
                ))
              ) : (
                <div className="py-12 px-5 text-center text-xs text-slate-500">
                  {periodMode === 'all'
                    ? '현재 광주시 시민체육센터 근무표에 배정된 일정이 없습니다.'
                    : `${monthRange.label} (${monthRange.start} ~ ${monthRange.end}) 근무표에 배정된 일정이 없습니다.`}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="p-8 text-center text-xs text-slate-500">
            직원을 선택해 주세요.
          </div>
        )}
      </section>

      {/* Main Admin Only: Per-Staff Granular 13-Menu Permissions */}
      {isMainAdmin && activeStaff && activePermInfo && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  {activeStaff.name} 메뉴별 권한 설정
                </h3>
                <p className="text-[11px] text-slate-500">
                  메인 관리자 전용 · 체크된 메뉴만 관리자/편집 권한 부여
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {activePermInfo.isPrimaryMain || activePermInfo.isCoMain ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[11px] font-bold">
                  <Crown className="w-3 h-3" />
                  메인 전체 권한
                </span>
              ) : (
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-bold tabular-nums ${
                    draftGrantedCount > 0
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {draftGrantedCount}/{ALL_MENU_PERMISSION_KEYS.length} 선택
                </span>
              )}
              <button
                type="button"
                onClick={() => setPermPanelExpanded((prev) => !prev)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
                aria-label={permPanelExpanded ? '권한 패널 접기' : '권한 패널 펼치기'}
              >
                {permPanelExpanded ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {permPanelExpanded && (
            <div className="p-4 space-y-3.5 text-xs">
              {permFeedback && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-[11px] font-semibold text-emerald-800 flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{permFeedback}</span>
                </div>
              )}
              {permError && (
                <div className="bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 text-[11px] font-semibold text-rose-800">
                  {permError}
                </div>
              )}

              {activePermInfo.isPrimaryMain || activePermInfo.isCoMain ? (
                <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 text-blue-950 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-blue-700" />
                    {activePermInfo.isPrimaryMain
                      ? '최초 대표 메인 관리자 계정입니다.'
                      : '공동 메인 관리자 계정입니다.'}
                  </div>
                  <p className="text-[11px] text-blue-900/90 leading-relaxed">
                    메인 관리자는 포털의 모든 13개 메뉴와 권한·부관리자 관리, 직원 비밀번호 초기화 기능을 제한 없이 사용할 수 있습니다.
                    {activePermInfo.isCoMain &&
                      ' 등급 변경은 [권한·부관리자 관리] 메뉴에서 진행할 수 있습니다.'}
                  </p>
                  <div className="font-mono text-[11px] text-blue-800 pt-0.5">
                    연결 계정: {activePermInfo.linkedEmail}
                  </div>
                </div>
              ) : !activePermInfo.linkedEmail ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 space-y-2.5">
                  <div className="text-[11px] text-amber-950 leading-relaxed">
                    <strong>{activeStaff.name}</strong> 직원의 Google 이메일이 아직 등록되지 않았습니다.
                    메뉴별 관리자 권한은 Google 계정 로그인 기준으로 적용되므로 먼저 이메일을 연결해 주세요.
                  </div>
                  <form onSubmit={handleQuickLinkEmail} className="flex gap-2">
                    <input
                      type="email"
                      required
                      value={quickLinkEmail}
                      onChange={(e) => {
                        setQuickLinkEmail(e.target.value);
                        if (permError) setPermError(null);
                      }}
                      placeholder="예: staff@gmail.com"
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="submit"
                      disabled={linkingEmail}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {linkingEmail ? '연결 중...' : '이메일 연결'}
                    </button>
                  </form>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="text-[11px] text-slate-600 min-w-0">
                      <span>연결 계정: </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {activePermInfo.linkedEmail}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDraftPerms(createPermissionMap(true))}
                        className="px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
                      >
                        전체 선택
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftPerms(createPermissionMap(false))}
                        className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 rounded hover:bg-slate-200"
                      >
                        모두 해제
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {PERMISSION_GROUPS.map((group) => {
                      const groupDefs = MENU_PERMISSION_DEFS.filter(
                        (d) => d.group === group
                      );
                      return (
                        <div key={group} className="space-y-1.5">
                          <div className="text-[11px] font-bold text-slate-400">
                            {group}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {groupDefs.map((def) => {
                              const checked = Boolean(draftPerms[def.key]);
                              return (
                                <label
                                  key={def.key}
                                  title={def.description}
                                  className={`flex items-start gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${
                                    checked
                                      ? 'border-blue-300 bg-blue-50/70'
                                      : 'border-slate-200 bg-white hover:bg-slate-50'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) =>
                                      setDraftPerms((prev) => ({
                                        ...prev,
                                        [def.key]: e.target.checked,
                                      }))
                                    }
                                    className="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div
                                      className={`text-xs font-semibold leading-tight ${
                                        checked ? 'text-blue-950' : 'text-slate-800'
                                      }`}
                                    >
                                      {def.label}
                                    </div>
                                    <div className="text-[10px] text-slate-500 mt-0.5 leading-snug line-clamp-2">
                                      {def.description}
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      체크 해제된 메뉴는 일반 직원 기본 권한으로 유지됩니다.
                    </span>
                    <button
                      type="button"
                      disabled={savingPerms || !hasUnsavedPermChanges}
                      onClick={() => void handleSaveStaffPermissions()}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-40 whitespace-nowrap"
                    >
                      {savingPerms ? '저장 중...' : '권한 저장'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      )}
      </div>

      {/* Add / Edit Staff Modal */}
      {editorModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-editor-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3
                id="staff-editor-modal-title"
                className="text-sm font-bold text-slate-900"
              >
                {editorModal.mode === 'add' ? '직원 신규 등록' : '직원 정보 편집'}
              </h3>
              <button
                type="button"
                onClick={() => !submitting && setEditorModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                aria-label="닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitEditor} className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="staff-name-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  성명
                </label>
                <input
                  id="staff-name-input"
                  type="text"
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="예: 홍길동"
                  autoFocus
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {editorModal.mode === 'edit' && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    성명을 변경하면 월별·일일 근무표에 배정된 이름도 함께 일괄 반영됩니다.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="staff-dept-select"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    소속 파트
                  </label>
                  <select
                    id="staff-dept-select"
                    value={formDept}
                    onChange={(e) => setFormDept(e.target.value as StaffDepartment)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="staff-rank-select"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    직급
                  </label>
                  <select
                    id="staff-rank-select"
                    value={formRank}
                    onChange={(e) => setFormRank(e.target.value as StaffRank | '')}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="">미지정</option>
                    {STAFF_RANKS.map((rank) => (
                      <option key={rank} value={rank}>
                        {rank}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="staff-phone-input"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    핸드폰 번호
                  </label>
                  <input
                    id="staff-phone-input"
                    type="tel"
                    value={formPhone}
                    onChange={(e) => {
                      setFormPhone(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="예: 010-1234-5678"
                    maxLength={30}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="staff-email-input"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    이메일
                  </label>
                  <input
                    id="staff-email-input"
                    type="email"
                    value={formEmail}
                    onChange={(e) => {
                      setFormEmail(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="예: name@gwangju.or.kr"
                    maxLength={100}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {formError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium px-3 py-2 rounded-lg">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setEditorModal(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  {submitting
                    ? '저장 중...'
                    : editorModal.mode === 'add'
                    ? '등록하기'
                    : '수정 저장'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-delete-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3
                id="staff-delete-modal-title"
                className="text-sm font-bold text-slate-900"
              >
                직원 삭제 확인
              </h3>
              <button
                type="button"
                onClick={() => !submitting && setDeleteTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                aria-label="닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-600 leading-relaxed">
              <p className="text-sm font-bold text-slate-900">
                {deleteTarget.name} ({deleteTarget.department}) 직원을 삭제하시겠습니까?
              </p>
              <p>
                삭제하면 인명부에서 즉시 제외되며, 현재 근무표에 배정된 일정(
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {deleteTarget.records.length}건
                </span>
                )에서도 해당 이름이 함께 제거됩니다.
              </p>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                취소
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 disabled:opacity-50"
              >
                {submitting ? '삭제 중...' : '삭제 확인'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
