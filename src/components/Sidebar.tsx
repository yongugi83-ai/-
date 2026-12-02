import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  LogIn,
  LogOut,
  MessageSquareText,
  MessagesSquare,
  Package,
  PackageSearch,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCheck,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ALL_MENU_PERMISSION_KEYS, type PortalSection } from '../types/portal';
import { CLIENT_BUILD_LABEL, forceHardRefreshApp } from '../utils/appRefresh';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeTab: PortalSection;
  onSelectTab: (tab: PortalSection) => void;
  activeMonthLabel: string;
  activeMonthRange: { start: string; end: string };
  totalMonths: number;
  totalStaff: number;
  todayIso: string;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onJumpToday: () => void;
  onOpenChangePin?: () => void;
}

interface NavItem {
  id: PortalSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const WORK_NAV: NavItem[] = [
  { id: 'today', label: '일일 근무 현황', icon: ClipboardList },
  { id: 'daily_work_log', label: '일일 업무일지', icon: ClipboardCheck },
  { id: 'monthly', label: '월간 근무표', icon: CalendarDays },
  { id: 'staff', label: '직원별 조회·통계', icon: Users },
];

const FACILITY_NAV: NavItem[] = [
  { id: 'staff_community', label: '직원 커뮤니티', icon: MessagesSquare },
  { id: 'lost_found', label: '분실물 관리', icon: PackageSearch },
  { id: 'warehouse_inventory', label: '창고 재고 관리', icon: Package },
  { id: 'court_daily', label: '일일입장 코트 배정표', icon: Trophy },
  { id: 'tennis_broadcast', label: '테니스장 안내방송 관리', icon: Volume2 },
  { id: 'facility_events', label: '시설 행사·휴관 일정', icon: Sparkles },
  { id: 'student_workers', label: '근로장학생 일정', icon: UserCheck },
  { id: 'complaints', label: '민원접수처리부', icon: MessageSquareText },
  { id: 'training_status', label: '필수 교육 이수 현황', icon: GraduationCap },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  activeMonthLabel,
  activeMonthRange,
  totalMonths,
  totalStaff,
  todayIso,
  isOpenMobile,
  onCloseMobile,
  onJumpToday,
  onOpenChangePin,
}) => {
  const {
    user,
    staffSession,
    role,
    isMainAdmin,
    isPrimaryMainAdmin,
    canAccessBroadcast,
    grantedPermissionCount,
    adminDisplayName,
    authError,
    loginWithGoogle,
    logout,
  } = useAuth();
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    if (!isOpenMobile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpenMobile, onCloseMobile]);

  const roleLabel =
    role === 'main_admin'
      ? isPrimaryMainAdmin
        ? '메인 관리자'
        : '공동 메인 관리자'
      : role === 'sub_admin'
      ? grantedPermissionCount < ALL_MENU_PERMISSION_KEYS.length
        ? `부분 권한 (${grantedPermissionCount}/${ALL_MENU_PERMISSION_KEYS.length})`
        : '부관리자 (전체)'
      : staffSession
      ? '일반 직원'
      : '조회 전용';

  const visibleFacilityNav = FACILITY_NAV.filter(
    (item) => item.id !== 'tennis_broadcast' || canAccessBroadcast
  );

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          onSelectTab(item.id);
          onCloseMobile();
        }}
        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors duration-150 ${
          isActive
            ? 'bg-slate-900 text-white'
            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <Icon
          className={`w-4 h-4 shrink-0 ${
            isActive ? 'text-blue-300' : 'text-slate-400'
          }`}
        />
        <span className="text-[13px] font-semibold leading-5 whitespace-nowrap truncate">
          {item.label}
        </span>
      </button>
    );
  };

  const handleLoginClick = async () => {
    await loginWithGoogle();
    onCloseMobile();
  };

  const handleLogoutClick = async () => {
    await logout();
    onCloseMobile();
  };

  const content = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200 w-60 overflow-y-auto">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 sticky top-0 bg-white z-10 shrink-0">
        <a
          href="#main"
          onClick={(e) => {
            e.preventDefault();
            onJumpToday();
            onCloseMobile();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          title="메인 페이지(일일 근무 현황)로 이동"
          className="flex flex-col items-start gap-0.5 group focus:outline-none"
        >
          <img
            src="/assets/aistudio/image_6c46b955.png"
            alt="광주도시관리공사 로고"
            className="h-7 w-auto object-contain object-left transition-opacity group-hover:opacity-85"
          />
          <span className="text-xs font-bold tracking-tight text-slate-800 group-hover:text-blue-700 transition-colors pl-0.5">
            시민체육센터
          </span>
        </a>
        <button
          type="button"
          onClick={onCloseMobile}
          className="md:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md shrink-0"
          aria-label="메뉴 닫기"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 px-2.5 py-2.5 space-y-3">
        <div>
          <div className="px-2.5 mb-1 text-[11px] font-bold text-slate-400">
            근무 일정 관리
          </div>
          <nav className="space-y-0.5" aria-label="근무 일정 관리 메뉴">
            {WORK_NAV.map(renderNavButton)}
          </nav>
        </div>

        <div className="pt-2.5 border-t border-slate-100">
          <div className="px-2.5 mb-1 text-[11px] font-bold text-slate-400">
            센터 운영 현황
          </div>
          <nav className="space-y-0.5" aria-label="센터 운영 현황 메뉴">
            {visibleFacilityNav.map(renderNavButton)}
          </nav>
        </div>

        <div className="pt-2.5 border-t border-slate-100">
          <div className="px-2.5 mb-1 text-[11px] font-bold text-slate-400">
            데이터 · 권한 관리
          </div>
          <nav className="space-y-0.5" aria-label="관리 메뉴">
            {renderNavButton({
              id: 'csv',
              label: 'CSV 업로드·내보내기',
              icon: FileSpreadsheet,
            })}
            {isMainAdmin &&
              renderNavButton({
                id: 'admin_roles',
                label: '권한·부관리자 관리',
                icon: ShieldCheck,
              })}
            {renderNavButton({
              id: 'manual',
              label: '사용 안내 매뉴얼',
              icon: BookOpen,
            })}
          </nav>
        </div>

        <div className="pt-1 space-y-1.5">
          <button
            type="button"
            onClick={() => {
              onJumpToday();
              onCloseMobile();
            }}
            className="w-full px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors text-center whitespace-nowrap"
          >
            오늘 근무 바로보기 ({todayIso.slice(5).replace('-', '/')})
          </button>
          <PWAInstallButton variant="sidebar" onAction={onCloseMobile} />
          <button
            type="button"
            disabled={isRefreshing}
            onClick={async () => {
              if (isRefreshing) return;
              setIsRefreshing(true);
              await forceHardRefreshApp(activeTab);
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            {isRefreshing ? '최신 화면 적용 중...' : '최신 화면 새로고침'}
          </button>
        </div>
      </div>

      {/* Auth & Period Footer */}
      <div className="p-3 border-t border-slate-200 bg-slate-50/70 text-xs space-y-2.5 shrink-0">
        <div className="space-y-1 text-[11px] text-slate-500">
          <div className="flex items-center justify-between">
            <span>기준 월</span>
            <span className="font-semibold tabular-nums text-slate-800">
              {activeMonthLabel}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>기간 · 인원</span>
            <span className="font-mono tabular-nums text-slate-700">
              {activeMonthRange.start.slice(5)}~{activeMonthRange.end.slice(5)} · {totalStaff}명
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>등록 월</span>
            <span className="font-mono tabular-nums text-slate-700">
              {totalMonths}개월
            </span>
          </div>
          {CLIENT_BUILD_LABEL && (
            <div className="flex items-center justify-between">
              <span>화면 버전</span>
              <span className="font-mono tabular-nums text-slate-500">
                {CLIENT_BUILD_LABEL}
              </span>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-slate-200 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">접속 권한</span>
            <span
              className={`font-bold ${
                role === 'main_admin'
                  ? 'text-blue-700'
                  : role === 'sub_admin'
                  ? 'text-emerald-700'
                  : 'text-slate-700'
              }`}
            >
              {roleLabel}
            </span>
          </div>

          {user ? (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-700 truncate">
                {adminDisplayName}
              </div>
              <button
                type="button"
                onClick={() => void handleLogoutClick()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                <LogOut className="w-3.5 h-3.5" />
                로그아웃
              </button>
            </div>
          ) : staffSession ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold text-slate-800 truncate">
                  {staffSession.staffName} 님
                </span>
                {staffSession.isDefaultPin && (
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-800 rounded shrink-0">
                    초기 비번
                  </span>
                )}
              </div>
              {onOpenChangePin && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenChangePin();
                    onCloseMobile();
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  비밀번호 변경
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleLogoutClick()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                <LogOut className="w-3.5 h-3.5" />
                로그아웃
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleLoginClick()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              <LogIn className="w-3.5 h-3.5" />
              Google 계정 로그인
            </button>
          )}

          {authError && (
            <p className="text-[11px] text-rose-600 leading-snug">{authError}</p>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden md:block print:hidden shrink-0 h-screen sticky top-0">
        {content}
      </aside>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-xl">{content}</div>
        </div>
      )}
    </>
  );
};
