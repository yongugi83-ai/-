import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Database,
  KeyRound,
  MessageSquarePlus,
  Power,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MAIN_ADMIN_EMAIL } from '../firebase';
import {
  ALL_MENU_PERMISSION_KEYS,
  MENU_PERMISSION_DEFS,
  type AdminRoleLevel,
  type AlarmSettingsPayload,
  type MenuPermissionKey,
  type PortalAlarmSoundRecord,
  type SubAdminRecord,
} from '../types/portal';
import {
  resetStaffPinByAdmin,
  subscribeAllStaffPinStatuses,
  toStaffId,
  type StaffPinStatusRecord,
} from '../services/staffPinAuth';
import { AdminAlarmSettingsPanel } from './AdminAlarmSettingsPanel';

interface AdminRolesViewProps {
  syncStatusMap: Record<
    string,
    { existsInDb: boolean; updatedAtText?: string; updatedByEmail?: string }
  >;
  allStaffNames: string[];
  onSeedAllModules: () => Promise<void>;
  onOpenStaffPermissions?: (staffName: string) => void;
  pilotEnabled?: boolean;
  pilotOpenCount?: number;
  pilotParticipantCount?: number;
  togglingPilotMode?: boolean;
  onTogglePilotMode?: (nextEnabled: boolean) => Promise<void> | void;
  onOpenPilotAdmin?: () => void;
  todayIso?: string;
  alarmSettings?: AlarmSettingsPayload;
  customAlarmSounds?: PortalAlarmSoundRecord[];
  onSaveAlarmSettings?: (next: AlarmSettingsPayload) => Promise<void>;
}

function buildPermState(val: boolean): Record<MenuPermissionKey, boolean> {
  const map = {} as Record<MenuPermissionKey, boolean>;
  for (const key of ALL_MENU_PERMISSION_KEYS) {
    map[key] = val;
  }
  return map;
}

function getGrantedKeysForSubAdmin(sa: SubAdminRecord): MenuPermissionKey[] {
  if (sa.roleLevel === 'main_admin') {
    return [...ALL_MENU_PERMISSION_KEYS];
  }
  if (sa.permissions) {
    return ALL_MENU_PERMISSION_KEYS.filter((k) => Boolean(sa.permissions?.[k]));
  }
  return ALL_MENU_PERMISSION_KEYS.filter(
    (k) => k !== 'tennis_broadcast' || sa.broadcastAllowed !== false
  );
}

const MODULE_LABELS: Record<string, string> = {
  work_schedule: '직원 근무표 (주간·일일)',
  shift_rules: '출퇴근 시간 기준',
  court_daily: '일일입장 코트 배정표',
  tennis_broadcast: '테니스장 안내방송 관리',
  facility_events: '시설 행사 · 대관 · 휴관 일정',
  student_workers: '근로장학생 근무일정표',
  complaints: '민원접수처리부',
  training_status: '필수 교육 이수 현황',
  warehouse_catalog: '창고 재고 품목 (5개 창고)',
  lost_found_settings: '분실물 안내·보관기간 설정',
};

export const AdminRolesView: React.FC<AdminRolesViewProps> = ({
  syncStatusMap,
  allStaffNames,
  onSeedAllModules,
  onOpenStaffPermissions,
  pilotEnabled = true,
  pilotOpenCount = 0,
  pilotParticipantCount = 0,
  togglingPilotMode = false,
  onTogglePilotMode,
  onOpenPilotAdmin,
  todayIso = '',
  alarmSettings,
  customAlarmSounds = [],
  onSaveAlarmSettings,
}) => {
  const {
    user,
    isMainAdmin,
    isPrimaryMainAdmin,
    adminDisplayName,
    subAdmins,
    grantSubAdmin,
    updateSubAdminRoleLevel,
    toggleSubAdminActive,
    toggleSubAdminBroadcast,
    revokeSubAdmin,
  } = useAuth();

  const currentUserEmail = (user?.email ?? '').trim().toLowerCase();

  // Google Admin / Sub-Admin form
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [roleLevel, setRoleLevel] = useState<AdminRoleLevel>('sub_admin');
  const [selectedPerms, setSelectedPerms] = useState<
    Record<MenuPermissionKey, boolean>
  >(() => buildPermState(true));
  const [submitting, setSubmitting] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmRevokeEmail, setConfirmRevokeEmail] = useState<string | null>(null);
  const [pinStatuses, setPinStatuses] = useState<
    Record<string, StaffPinStatusRecord>
  >({});
  const [confirmResetStaff, setConfirmResetStaff] = useState<string | null>(null);
  const [resettingStaff, setResettingStaff] = useState<string | null>(null);

  const coMainCount = useMemo(
    () =>
      subAdmins.filter((sa) => sa.active && sa.roleLevel === 'main_admin').length,
    [subAdmins]
  );
  const activeSubAdminCount = useMemo(
    () =>
      subAdmins.filter((sa) => sa.active && sa.roleLevel !== 'main_admin').length,
    [subAdmins]
  );

  useEffect(() => {
    if (!isMainAdmin) {
      setPinStatuses({});
      return;
    }
    const unsub = subscribeAllStaffPinStatuses(setPinStatuses);
    return () => unsub();
  }, [isMainAdmin]);

  const sortedStaffList = useMemo(() => {
    const map = new Map<string, string>();
    allStaffNames.forEach((raw) => {
      const clean = raw.replace(/\s+/g, ' ').trim();
      const sid = toStaffId(clean);
      if (sid && !map.has(sid)) map.set(sid, clean);
    });
    Object.values(pinStatuses).forEach((rec) => {
      if (rec.staffId && rec.staffName && !map.has(rec.staffId)) {
        map.set(rec.staffId, rec.staffName);
      }
    });
    return Array.from(map.entries())
      .map(([staffId, staffName]) => ({
        staffId,
        staffName,
        status: pinStatuses[staffId],
      }))
      .sort((a, b) => a.staffName.localeCompare(b.staffName, 'ko'));
  }, [allStaffNames, pinStatuses]);

  const handleResetStaffPin = async (staffName: string) => {
    setResettingStaff(staffName);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await resetStaffPinByAdmin(staffName);
      setFeedback(
        `${staffName} 직원의 로그인 비밀번호를 초기값(0000)으로 초기화했습니다.`
      );
      setConfirmResetStaff(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '비밀번호 초기화 중 오류가 발생했습니다.'
      );
    } finally {
      setResettingStaff(null);
    }
  };

  if (!isMainAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        이 메뉴는 메인 관리자 계정으로 로그인한 경우에만 사용할 수 있습니다.
      </div>
    );
  }

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !name.trim()) return;
    const chosenCount = ALL_MENU_PERMISSION_KEYS.filter(
      (k) => selectedPerms[k]
    ).length;
    if (roleLevel === 'sub_admin' && chosenCount === 0) {
      setErrorMsg('부관리자에게 부여할 메뉴 권한을 최소 1개 이상 선택해 주세요.');
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const broadcastEnabled =
        roleLevel === 'main_admin' ? true : Boolean(selectedPerms.tennis_broadcast);
      await grantSubAdmin(
        email,
        name,
        note,
        broadcastEnabled,
        roleLevel,
        roleLevel === 'main_admin' ? undefined : selectedPerms
      );
      const levelText =
        roleLevel === 'main_admin'
          ? '공동 메인 관리자(전체 권한)'
          : `부관리자 (선택 메뉴 ${chosenCount}/${ALL_MENU_PERMISSION_KEYS.length}개)`;
      setFeedback(
        `${name.trim()} (${email.trim().toLowerCase()}) 계정에 ${levelText} 권한을 부여했습니다.`
      );
      setEmail('');
      setName('');
      setNote('');
      setRoleLevel('sub_admin');
      setSelectedPerms(buildPermState(true));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '관리자 등록에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleLevelToggle = async (
    targetEmail: string,
    targetName: string,
    nextLevel: AdminRoleLevel
  ) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      await updateSubAdminRoleLevel(targetEmail, nextLevel);
      setFeedback(
        nextLevel === 'main_admin'
          ? `${targetName} 계정을 공동 메인 관리자(포털 전체 권한)로 승격했습니다.`
          : `${targetName} 계정을 일반 부관리자 권한으로 변경했습니다.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '권한 등급 변경 중 오류가 발생했습니다.'
      );
    }
  };

  const handleSeedAll = async () => {
    setSeeding(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await onSeedAllModules();
      setFeedback('전체 운영 시트와 강사 연락처가 실시간 클라우드 DB에 동기화되었습니다.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'DB 동기화 중 오류가 발생했습니다.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-5 py-3 text-xs font-semibold text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* Main Admin Identity + DB Seed Card */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-blue-700">
                  최초 대표 메인 관리자 (영구 보호)
                </span>
                {!isPrimaryMainAdmin && (
                  <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[11px] font-bold">
                    현재 공동 메인 관리자 접속 중
                  </span>
                )}
              </div>
              <h2 className="text-base font-bold text-slate-900 mt-1 font-mono">
                {MAIN_ADMIN_EMAIL}
              </h2>
            </div>
            <ShieldCheck className="w-6 h-6 text-blue-700 shrink-0" />
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2.5">
              <div className="text-blue-700 font-semibold">메인 관리자 (전체 권한)</div>
              <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
                총 {1 + coMainCount}명
                <span className="text-[11px] font-normal text-slate-500 ml-1">
                  (대표 1 + 공동 {coMainCount})
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
              <div className="text-slate-600 font-semibold">부관리자 (운영 권한)</div>
              <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
                활성 {activeSubAdminCount}명
              </div>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-600 space-y-1">
            <div className="font-semibold text-slate-800">권한 등급 안내</div>
            <div>
              • <strong>메인 관리자 / 공동 메인 관리자</strong>: 포털의 <strong>모든 13개 메뉴 입력·수정·승인·삭제, 타인 권한 관리, 직원 비밀번호 초기화</strong>를 제한 없이 사용할 수 있습니다.
            </div>
            <div>
              • <strong>부관리자 / 부분 권한 직원</strong>: <strong>[직원별 조회·통계]</strong>에서 직원별로 체크한 담당 메뉴(최대 13개)만 관리자 기능이 열리며, 미체크 메뉴는 일반 직원 기본 권한으로 동작합니다.
            </div>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-500">
                실시간 클라우드 DB 동기화
              </div>
              <h2 className="text-base font-bold text-slate-900 mt-1">
                전 직원 실시간 공유 상태
              </h2>
            </div>
            <Database className="w-5 h-5 text-slate-600 shrink-0" />
          </div>

          <div className="space-y-1.5 text-xs">
            {Object.entries(MODULE_LABELS).map(([key, label]) => {
              const info = syncStatusMap[key];
              return (
                <div
                  key={key}
                  className="flex items-center justify-between py-1 border-b border-slate-100 last:border-b-0"
                >
                  <span className="text-slate-700 font-medium">{label}</span>
                  <span
                    className={`font-mono tabular-nums ${
                      info?.existsInDb ? 'text-emerald-700 font-semibold' : 'text-amber-700'
                    }`}
                  >
                    {info?.existsInDb
                      ? `DB 저장됨 (${info.updatedAtText ?? '완료'})`
                      : '초기 CSV 대기 중'}
                  </span>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedAll()}
            className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
          >
            {seeding ? '동기화 중...' : '초기 CSV 데이터 DB 일괄 저장 · 동기화'}
          </button>
        </section>
      </div>

      {/* Google Account Admin / Sub-Admin Delegation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-blue-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Google 계정 관리자 등록
            </h3>
          </div>
          <form onSubmit={handleGrant} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                권한 등급 선택
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRoleLevel('sub_admin')}
                  className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                    roleLevel === 'sub_admin'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-bold">부관리자</div>
                  <div
                    className={`text-[10px] mt-0.5 ${
                      roleLevel === 'sub_admin' ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    운영 시트 편집
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setRoleLevel('main_admin')}
                  className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                    roleLevel === 'main_admin'
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1">
                    <Crown className="w-3 h-3" />
                    공동 메인 관리자
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 ${
                      roleLevel === 'main_admin' ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    포털 전체 권한
                  </div>
                </button>
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Google 이메일 주소
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@gmail.com"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                담당자 성명
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="홍길동"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                비고 (담당 파트 · 직책)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="예: 센터 책임자 / 안내데스크 담당"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            {roleLevel === 'main_admin' ? (
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px] text-blue-800 font-medium">
                공동 메인 관리자는 모든 13개 메뉴와 권한·비밀번호 관리 권한이 자동 포함됩니다.
              </div>
            ) : (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">
                    부여할 메뉴 권한 (
                    {ALL_MENU_PERMISSION_KEYS.filter((k) => selectedPerms[k]).length}/
                    {ALL_MENU_PERMISSION_KEYS.length})
                  </span>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSelectedPerms(buildPermState(true))}
                      className="text-blue-700 font-semibold hover:underline"
                    >
                      전체
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPerms(buildPermState(false))}
                      className="text-slate-500 font-semibold hover:underline"
                    >
                      해제
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-lg">
                  {MENU_PERMISSION_DEFS.map((def) => (
                    <label
                      key={def.key}
                      title={def.description}
                      className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(selectedPerms[def.key])}
                        onChange={(e) =>
                          setSelectedPerms((prev) => ({
                            ...prev,
                            [def.key]: e.target.checked,
                          }))
                        }
                        className="w-3.5 h-3.5 rounded border-slate-300 text-blue-700 shrink-0"
                      />
                      <span className="truncate">{def.shortLabel}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting
                ? '등록 중...'
                : roleLevel === 'main_admin'
                ? '공동 메인 관리자 등록'
                : 'Google 부관리자 등록'}
            </button>
          </form>
        </section>

        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Google 계정 관리자 목록 ({subAdmins.length}명)
            </h3>
            <span className="text-xs text-slate-500">
              등급 변경·정지 시 대상 계정에 실시간 반영됩니다
            </span>
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            {subAdmins.length > 0 ? (
              subAdmins.map((sa) => {
                const isCoMain = sa.roleLevel === 'main_admin';
                const grantedKeys = getGrantedKeysForSubAdmin(sa);
                const canBroadcast =
                  isCoMain || grantedKeys.includes('tennis_broadcast');
                const isSelf = sa.email.toLowerCase() === currentUserEmail;

                return (
                  <div
                    key={sa.email}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900 text-sm">
                          {sa.name}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
                            isCoMain
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {isCoMain && <Crown className="w-3 h-3" />}
                          {isCoMain
                            ? '공동 메인 관리자'
                            : grantedKeys.length === ALL_MENU_PERMISSION_KEYS.length
                            ? '부관리자 (전체)'
                            : `부분 권한 (${grantedKeys.length}/${ALL_MENU_PERMISSION_KEYS.length})`}
                        </span>
                        <span
                          className={`font-semibold ${
                            sa.active ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {sa.active ? '활성' : '일시정지'}
                        </span>
                      </div>
                      <div className="font-mono text-slate-600 mt-0.5">
                        {sa.email}
                      </div>
                      <div className="text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                        {sa.note && <span>{sa.note}</span>}
                        {sa.grantedBy && (
                          <span className="text-[11px] text-slate-400">
                            · 지정: {sa.grantedBy}
                          </span>
                        )}
                      </div>
                      {!isCoMain && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {grantedKeys.length === ALL_MENU_PERMISSION_KEYS.length ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                              13개 전체 메뉴 권한 보유
                            </span>
                          ) : grantedKeys.length === 0 ? (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-medium">
                              추가 부여 메뉴 없음 (일반 직원 기본)
                            </span>
                          ) : (
                            grantedKeys.map((key) => {
                              const def = MENU_PERMISSION_DEFS.find(
                                (d) => d.key === key
                              );
                              return (
                                <span
                                  key={key}
                                  className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-100 text-[10px] font-semibold"
                                >
                                  {def?.shortLabel ?? key}
                                </span>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isSelf ? (
                        <span className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 font-semibold border border-blue-200">
                          현재 접속 계정
                        </span>
                      ) : (
                        <>
                          {!isCoMain && onOpenStaffPermissions && (
                            <button
                              type="button"
                              onClick={() => onOpenStaffPermissions(sa.name)}
                              className="px-3 py-1.5 font-semibold border border-blue-200 bg-blue-50 text-blue-800 rounded-lg hover:bg-blue-100"
                            >
                              메뉴 권한 편집
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              void handleRoleLevelToggle(
                                sa.email,
                                sa.name,
                                isCoMain ? 'sub_admin' : 'main_admin'
                              )
                            }
                            className={`px-3 py-1.5 font-semibold border rounded-lg ${
                              isCoMain
                                ? 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                                : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {isCoMain ? '부관리자로 전환' : '메인 관리자 승격'}
                          </button>

                          {!isCoMain && (
                            <button
                              type="button"
                              onClick={() =>
                                void toggleSubAdminBroadcast(sa.email, !canBroadcast)
                              }
                              className={`px-3 py-1.5 font-semibold border rounded-lg ${
                                canBroadcast
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                  : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {canBroadcast ? '방송 승인 해제' : '방송 접근 승인'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              void toggleSubAdminActive(sa.email, !sa.active)
                            }
                            className="px-3 py-1.5 font-semibold border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                          >
                            {sa.active ? '권한 정지' : '권한 복구'}
                          </button>

                          {confirmRevokeEmail === sa.email ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  void revokeSubAdmin(sa.email);
                                  setConfirmRevokeEmail(null);
                                }}
                                className="px-3 py-1.5 font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700"
                              >
                                삭제 확인
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeEmail(null)}
                                className="px-2 py-1.5 text-slate-500 hover:text-slate-800"
                              >
                                취소
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeEmail(sa.email)}
                              className="p-1.5 text-slate-400 hover:text-rose-600"
                              aria-label="관리자 해제"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="p-8 text-center text-slate-400">
                아직 지정된 공동 메인 관리자 또는 부관리자가 없습니다.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Staff Simple Login Password Management */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-700" />
            <h3 className="text-sm font-bold text-slate-900">
              일반 직원 간편 로그인 비밀번호 관리 ({sortedStaffList.length}명)
            </h3>
          </div>
          <span className="text-xs text-slate-500">
            최초 비밀번호는 0000이며, 분실 시 여기서 0000으로 초기화할 수 있습니다.
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:gap-px bg-slate-100 text-xs">
          {sortedStaffList.map(({ staffId, staffName, status }) => {
            const isCustom = status?.hasCustomPin === true;
            const isConfirming = confirmResetStaff === staffName;
            const isBusy = resettingStaff === staffName;
            return (
              <div
                key={staffId}
                className="bg-white px-4 py-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 truncate">
                    {staffName}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                    <span
                      className={
                        isCustom
                          ? 'font-semibold text-emerald-700'
                          : 'text-slate-500'
                      }
                    >
                      {isCustom ? '개인 비밀번호 설정됨' : '초기 비밀번호 (0000)'}
                    </span>
                    {isCustom && status?.updatedAtText && (
                      <span className="text-slate-400 font-mono text-[10px]">
                        · {status.updatedAtText.slice(2, 10)}
                      </span>
                    )}
                  </div>
                </div>

                {isCustom ? (
                  isConfirming ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResetStaffPin(staffName)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-600 rounded-md hover:bg-rose-700 disabled:opacity-50"
                      >
                        {isBusy ? '초기화...' : '0000 확인'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetStaff(null)}
                        className="px-1.5 py-1 text-[11px] text-slate-500 hover:text-slate-800"
                      >
                        취소
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmResetStaff(staffName)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      0000 초기화
                    </button>
                  )
                ) : (
                  <span className="text-[11px] text-slate-300 font-mono shrink-0">
                    기본값
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {alarmSettings && onSaveAlarmSettings && (
        <AdminAlarmSettingsPanel
          settings={alarmSettings}
          customSounds={customAlarmSounds}
          todayIso={todayIso || new Date().toISOString().slice(0, 10)}
          adminDisplayName={adminDisplayName || user?.displayName || '관리자'}
          onSaveSettings={onSaveAlarmSettings}
        />
      )}

      {onOpenPilotAdmin && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900">
              <MessageSquarePlus className="w-4 h-4 text-blue-700 shrink-0" />
              <span>정식 오픈 전 시범운영 · 의견 제보 &amp; 5분 체험 관리</span>
              <span
                className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                  pilotEnabled
                    ? 'bg-blue-50 text-blue-700'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {pilotEnabled ? '시범운영 ON' : '정식 오픈 (배너·제보 숨김)'}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              현재 미처리 의견{' '}
              <strong className="font-mono tabular-nums text-slate-800">
                {pilotOpenCount}건
              </strong>{' '}
              · 5분 체험 참여{' '}
              <strong className="font-mono tabular-nums text-slate-800">
                {pilotParticipantCount}명
              </strong>
              . 정식 오픈 전환 버튼 하나로 시범운영 배너와 제보 버튼을 깔끔하게 숨기거나 필요 시 다시 켤 수 있습니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onTogglePilotMode && (
              <button
                type="button"
                disabled={togglingPilotMode}
                onClick={() => void onTogglePilotMode(!pilotEnabled)}
                className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                  pilotEnabled
                    ? 'text-white bg-emerald-700 hover:bg-emerald-800'
                    : 'text-white bg-blue-700 hover:bg-blue-800'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                {togglingPilotMode
                  ? '전환 중...'
                  : pilotEnabled
                  ? '정식 오픈 전환'
                  : '시범운영 다시 켜기'}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenPilotAdmin}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              의견·현황 보기
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
