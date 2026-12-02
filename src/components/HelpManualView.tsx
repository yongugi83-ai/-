import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Download,
  FileSpreadsheet,
  GraduationCap,
  HelpCircle,
  KeyRound,
  MessageSquareText,
  MessagesSquare,
  Package,
  PackageSearch,
  Printer,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCheck,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { MenuPermissionKey, PortalSection } from '../types/portal';
import {
  ManualScreenVisual,
  type ManualVisualId,
} from './ManualScreenVisuals';

interface HelpManualViewProps {
  isEditor: boolean;
  isMainAdmin: boolean;
  canAccessBroadcast: boolean;
  onNavigateTab: (tab: PortalSection) => void;
}

type ManualTab = 'quickstart' | 'menus' | 'roles' | 'faq';
type MenuAudienceFilter = 'all' | 'staff' | 'admin';

interface QuickStartStep {
  id: string;
  stepNo: string;
  title: string;
  subtitle: string;
  visualId: ManualVisualId;
  steps: string[];
  tip: string;
  targetTab?: PortalSection;
  targetLabel?: string;
  keywords: string;
}

interface MenuGuideItem {
  id: PortalSection;
  group: '근무 일정 관리' | '센터 운영 현황' | '데이터 · 권한 관리';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visualId: ManualVisualId;
  permissionKey?: MenuPermissionKey;
  staffSummary: string;
  adminSummary: string;
  audience: 'both' | 'admin_only';
  steps: Array<{ text: string; adminOnly?: boolean }>;
  tip?: string;
  keywords: string;
}

const QUICK_START_STEPS: QuickStartStep[] = [
  {
    id: 'qs-login',
    stepNo: '01',
    title: '로그인 & 내 비밀번호 바꾸기',
    subtitle: '처음 접속하신 직원분은 1분이면 바로 시작할 수 있습니다.',
    visualId: 'login',
    steps: [
      '① 직원 이름 목록에서 본인 소속 파트와 이름을 선택합니다.',
      '② 초기 비밀번호 0000을 입력하고 ③ [직원 로그인]을 누릅니다.',
      '로그인 후 좌측 메뉴의 [비밀번호 변경]에서 나만의 비밀번호(4~20자)로 변경하면 동료 휴대폰·이메일 연락망까지 열람할 수 있습니다.',
      '④ 메인 관리자 또는 메뉴 권한을 부여받은 직원은 하단의 [Google 계정으로 로그인]을 사용합니다.',
    ],
    tip: '비밀번호를 잊으셨다면 메인 관리자에게 요청해 즉시 0000으로 초기화할 수 있습니다.',
    keywords: '로그인 비밀번호 0000 변경 구글 계정 첫접속 간편로그인',
  },
  {
    id: 'qs-install',
    stepNo: '02',
    title: '스마트폰·PC 앱 설치 & 최신 화면 유지',
    subtitle: '매번 링크를 찾지 않고 홈 화면 아이콘으로 바로 여세요.',
    visualId: 'pwa_refresh',
    steps: [
      '① 좌측 메뉴 또는 상단의 [앱 설치] 버튼을 누르면 휴대폰 홈 화면·PC 바탕화면에 전용 앱 아이콘이 추가됩니다.',
      '② 새 기능이 추가되었거나 화면이 이전처럼 보이면 좌측 [최신 화면 새로고침]을 누르세요.',
      '③ 상단에 파란색 업데이트 안내가 뜰 때 [지금 적용]을 눌러도 로그인과 보고 있던 메뉴가 그대로 유지됩니다.',
    ],
    tip: '카카오톡 안에서 링크를 연 경우 우측 상단 ⋮ → 다른 브라우저로 열기 후 설치해 주세요.',
    keywords: '앱설치 PWA 홈화면 바탕화면 새로고침 업데이트 캐시 로그인유지',
  },
  {
    id: 'qs-today',
    stepNo: '03',
    title: '출근 후 오늘 근무·공지 확인하기',
    subtitle: '오늘 누가 어느 파트에서 근무하는지 한 화면에 정리되어 있습니다.',
    visualId: 'today',
    steps: [
      '① 상단 날짜 화살표나 [오늘] 버튼으로 원하는 날짜의 근무 현황을 확인합니다.',
      '② 노란색 상단 공지 영역에서 당일 전달사항과 상시 공지를 확인합니다.',
      '③ [내 근무만] 버튼을 누르면 내 근무 일정만 깔끔하게 추려서 볼 수 있습니다.',
      '④ 근무표 권한이 있는 관리자는 각 파트 근무자 칸을 클릭해 바로 배정을 수정합니다.',
    ],
    tip: '하단 [부서별 등록 인력 현황]과 [출퇴근 시간 기준]도 함께 확인할 수 있습니다.',
    targetTab: 'today',
    targetLabel: '일일 근무 현황 열기',
    keywords: '오늘 근무 공지 출근 내근무 당직 시차 휴관',
  },
  {
    id: 'qs-daily-ops',
    stepNo: '04',
    title: '현장 일일 업무일지 작성 & 창고 물품 출고',
    subtitle: '일반 직원 로그인만으로 업무일지 작성과 물품 출고가 가능합니다.',
    visualId: 'daily_work_log',
    steps: [
      '① [일일 업무일지]에서 본인 담당 팀(미화·시설·전기·안내·일반)을 선택합니다.',
      '② 시간대 칸을 눌러 자주 쓰는 상용구와 근무자를 터치 몇 번으로 입력합니다.',
      '③ 사용한 청소·시설 소모품이 있다면 일지 안의 출고 버튼이나 [창고 재고 관리]에서 수량과 사용처를 기록합니다.',
      '④ [일지 저장]을 누르면 즉시 공유되며, 담당 관리자가 확인 결재와 인쇄를 진행합니다.',
    ],
    tip: '어제 작성한 일지를 불러와 수정하는 [전일 일지 복사] 기능을 쓰면 작성 시간이 절반으로 줄어듭니다.',
    targetTab: 'daily_work_log',
    targetLabel: '일일 업무일지 열기',
    keywords: '업무일지 작성 결재 상용구 창고 출고 소모품 인쇄',
  },
  {
    id: 'qs-training',
    stepNo: '05',
    title: '필수 교육 수료증 직접 제출하기',
    subtitle: '이제 출력하거나 담당자에게 메신저로 보내지 않고 포털에서 바로 제출합니다.',
    visualId: 'training_status',
    steps: [
      '① [필수 교육 이수 현황]에 들어가면 내 수료율과 미수료 과정 목록이 바로 보입니다.',
      '② 완료한 교육 옆 [수료증 제출]을 눌러 PDF 파일이나 스마트폰으로 찍은 수료증 사진을 올립니다.',
      '③ 담당자가 미리보기로 확인 후 [승인]하면 자동으로 수료 처리됩니다. (서류가 흐리면 반려 사유와 함께 재제출 안내가 표시됩니다.)',
    ],
    tip: '일반 직원 화면에서는 본인 교육 기록만 보여 개인정보가 안전하게 보호됩니다.',
    targetTab: 'training_status',
    targetLabel: '필수 교육 현황 열기',
    keywords: '필수교육 수료증 제출 PDF 사진 업로드 승인 반려',
  },
];

const MENU_GUIDES: MenuGuideItem[] = [
  {
    id: 'today',
    group: '근무 일정 관리',
    label: '일일 근무 현황',
    icon: ClipboardList,
    visualId: 'today',
    permissionKey: 'work_schedule',
    staffSummary: '오늘 근무·공지·행사·민원 요약 조회, 내 근무 강조',
    adminSummary: '상단 공지 작성, 근무자 셀 수정, 출퇴근 기준 편집',
    audience: 'both',
    steps: [
      { text: '① 상단 날짜 버튼으로 오늘 또는 원하는 날짜로 이동합니다.' },
      { text: '② 상단 공지 카드에서 상시 공지·날짜별 전달사항을 확인합니다. (관리자는 공지 작성·수정)' },
      { text: '③ [내 근무 바로보기]와 [내 근무만] 버튼으로 내 일정과 미수료 교육을 확인합니다.' },
      { text: '④ 근무표 권한이 있는 관리자는 파트별 칸을 클릭해 근무자·휴가·시간 메모를 수정합니다.', adminOnly: true },
    ],
    keywords: '일일 근무 현황 오늘 공지 당직 출퇴근 기준 내근무',
  },
  {
    id: 'daily_work_log',
    group: '근무 일정 관리',
    label: '일일 업무일지',
    icon: ClipboardCheck,
    visualId: 'daily_work_log',
    permissionKey: 'daily_work_log',
    staffSummary: '6개 팀 일지 작성·수정·전일 복사·창고 출고 연동·인쇄',
    adminSummary: '팀별 일지 확인 결재(승인), 전체 조회·삭제',
    audience: 'both',
    steps: [
      { text: '① 상단에서 소속 팀(미화 남/여 · 시설 · 전기 · 안내 데스크 · 일반)과 날짜를 선택합니다.' },
      { text: '② 시간대별 업무 내용에 자주 쓰는 문구(상용구)를 눌러 빠르게 입력하고 [저장]합니다.' },
      { text: '③ 소모품 사용 시 [물품 출고 등록]을 누르면 창고 재고에서 자동 차감됩니다.' },
      { text: '④ 업무일지 결재 권한이 있는 관리자는 검토 후 [확인 결재] 및 인쇄·삭제를 처리합니다.', adminOnly: true },
    ],
    tip: '전기·당직은 [전기], 일반사무관리·근로장학생 직원은 [일반] 팀 탭이 자동으로 먼저 열립니다.',
    keywords: '일일 업무일지 미화 시설 전기 당직 안내데스크 일반 결재 승인 상용구 인쇄',
  },
  {
    id: 'monthly',
    group: '근무 일정 관리',
    label: '월간 근무표',
    icon: CalendarDays,
    visualId: 'monthly',
    permissionKey: 'work_schedule',
    staffSummary: '월별 표 보기 / 달력 보기 전환, 내 근무 강조, CSV 저장',
    adminSummary: '셀 클릭 배정 수정, 새 월 추가·삭제, 원본 초기화',
    audience: 'both',
    steps: [
      { text: '① 상단에서 확인할 월을 선택합니다. (관리자는 [+ 월 추가]로 다음 달 근무표 생성)' },
      { text: '② [표 보기]와 [캘린더 보기]를 눌러 편한 화면으로 전환합니다.' },
      { text: '③ 로그인한 본인 이름은 파란색으로 자동 강조되어 휴무·당직일을 한눈에 찾기 쉽습니다.' },
      { text: '④ 근무표 관리자는 원하는 날짜 칸을 눌러 담당자를 즉시 추가·변경합니다.', adminOnly: true },
    ],
    keywords: '월간 근무표 달력 캘린더 표보기 월추가 당직 휴관',
  },
  {
    id: 'staff',
    group: '근무 일정 관리',
    label: '직원별 조회 · 통계',
    icon: Users,
    visualId: 'staff',
    permissionKey: 'staff_roster',
    staffSummary: '6개 파트 직원 검색, 동료 연락처(비번 변경 후), 본인 통계·CSV',
    adminSummary: '직원 등록·소속/직급 변경·삭제, 전체 통계, (메인) 13개 메뉴별 권한 체크',
    audience: 'both',
    steps: [
      { text: '① 상단에서 6개 소속 파트(시설·당직, 전기·당직, 안내데스크, 환경관리, 일반사무관리, 근로장학생)와 직급·이름으로 검색합니다.' },
      { text: '② 직원을 클릭하면 오른쪽에 개인 근무 일정과 연락처가 표시됩니다. (초기 비번 0000 변경 후 연락처 열람 가능)' },
      { text: '③ 직원 관리 권한자는 [직원 등록], 직급 드롭다운, [연락처 수정]으로 인명부를 관리합니다.', adminOnly: true },
      { text: '④ 메인 관리자는 오른쪽 하단 [메뉴별 권한 설정]에서 직원별 Google 이메일을 연결하고 필요한 13개 메뉴만 체크해 권한을 부여합니다.', adminOnly: true },
    ],
    tip: '근로장학생 소속으로 등록된 직원은 근로장학생 일정표의 근무 기록도 개인 일정에 자동 합산됩니다.',
    keywords: '직원별 조회 통계 연락처 휴대폰 이메일 직급 소속파트 시설당직 전기당직 일반사무관리 근로장학생 권한 체크',
  },
  {
    id: 'staff_community',
    group: '센터 운영 현황',
    label: '직원 커뮤니티',
    icon: MessagesSquare,
    visualId: 'staff_community',
    permissionKey: 'staff_community',
    staffSummary: '인수인계·현장제보·건의 글 작성, 사진 첨부, 댓글·확인 체크',
    adminSummary: '공지사항 작성·상단 고정, 건의사항 처리 상태 변경, 글 삭제',
    audience: 'both',
    steps: [
      { text: '① 상단 탭에서 공지사항·인수인계·현장제보·건의사항을 골라 봅니다.' },
      { text: '② [글쓰기] 버튼을 눌러 현장 사진과 함께 교대 전달사항이나 시설 이상을 공유합니다.' },
      { text: '③ 읽은 글에는 [확인했어요] 버튼이나 댓글을 남겨 소통합니다.' },
      { text: '④ 커뮤니티 관리자는 중요 글을 상단 고정하고, 건의사항을 [처리중/완료]로 변경합니다.', adminOnly: true },
    ],
    keywords: '직원 커뮤니티 인수인계 현장제보 건의 공지 댓글 사진',
  },
  {
    id: 'lost_found',
    group: '센터 운영 현황',
    label: '분실물 관리',
    icon: PackageSearch,
    visualId: 'lost_found',
    permissionKey: 'lost_found',
    staffSummary: '분실물 등록(사진), 보관 현황 조회, 시민 수령 인계 처리, QR 출력',
    adminSummary: '폐기 건 수정, 영구 삭제, 보관기간·안내 문구 설정',
    audience: 'both',
    steps: [
      { text: '① 습득물이 들어오면 [분실물 등록]을 눌러 물품 사진, 습득 장소, 보관 위치를 입력합니다.' },
      { text: '② 주인이 찾아오면 해당 항목에서 [수령 인계]를 눌러 수령인 확인을 기록합니다.' },
      { text: '③ [QR 포스터]를 인쇄해 안내데스크에 비치하면 시민이 휴대폰으로 보관 목록을 직접 확인할 수 있습니다.' },
      { text: '④ 분실물 관리자는 보관기간 설정과 폐기·영구 삭제를 관리합니다.', adminOnly: true },
    ],
    keywords: '분실물 습득물 사진 인계 수령 QR 포스터 보관기간',
  },
  {
    id: 'warehouse_inventory',
    group: '센터 운영 현황',
    label: '창고 재고 관리',
    icon: Package,
    visualId: 'warehouse_inventory',
    permissionKey: 'warehouse_inventory',
    staffSummary: '5개 창고 재고·안전재고 확인, 소모품 출고 등록 및 이력 조회',
    adminSummary: '입고·일괄 입고, 재고 수량 조정, 품목 마스터 추가·수정·삭제',
    audience: 'both',
    steps: [
      { text: '① 상단에서 확인할 창고(5개 창고)를 선택해 현재 수량과 부족 품목을 확인합니다.' },
      { text: '② 물품을 꺼내 쓸 때 품목 옆 [출고 등록]을 누릅니다.' },
      { text: '③ 출고 수량과 사용 장소를 입력하고 저장하면 재고가 실시간 자동 차감됩니다.' },
      { text: '④ 창고 재고 관리자는 신규 물품 입고, 수량 실사 조정, 품목 추가·삭제를 처리합니다.', adminOnly: true },
    ],
    keywords: '창고 재고 출고 입고 소모품 화장지 안전재고 마스터',
  },
  {
    id: 'court_daily',
    group: '센터 운영 현황',
    label: '일일입장 코트 배정표',
    icon: Trophy,
    visualId: 'court_daily',
    permissionKey: 'court_daily',
    staffSummary: '테니스·배드민턴·탁구·다목적체육관 실시간 코트 배정 조회',
    adminSummary: '코트·강습·미납 수정, 강사 연락처 관리, Google 시트 양방향 동기화',
    audience: 'both',
    steps: [
      { text: '① 상단에서 종목(테니스 평일/주말 · 배드민턴 · 탁구 · 다목적)을 선택합니다.' },
      { text: '② 시간대별 코트 배정, 강습 현황, 미납 여부를 실시간으로 확인합니다.' },
      { text: '③ 코트 관리자는 셀을 클릭해 배정·메모를 수정하고 강사 연락처를 확인·편집합니다.', adminOnly: true },
      { text: '④ [Google 시트 연결]을 누르면 구글 시트와 포털 내용을 양방향으로 동기화합니다.', adminOnly: true },
    ],
    keywords: '일일입장 코트 배정표 테니스 배드민턴 탁구 구글시트 동기화 강사 연락처',
  },
  {
    id: 'tennis_broadcast',
    group: '센터 운영 현황',
    label: '테니스장 안내방송 관리',
    icon: Volume2,
    visualId: 'tennis_broadcast',
    permissionKey: 'tennis_broadcast',
    staffSummary: '승인된 직원·관리자만 메뉴가 표시됩니다',
    adminSummary: '자동 예약 방송 스케줄, 종료 전/종료 멘트, AI 음성 생성·즉시 송출',
    audience: 'admin_only',
    steps: [
      { text: '① 상단에서 [자동 예약 방송] 스위치와 [휴관일 건너뛰기] 옵션을 확인합니다.', adminOnly: true },
      { text: '② 종료 전 안내·종료 안내 문구와 반복 횟수, 목소리 스타일을 설정합니다.', adminOnly: true },
      { text: '③ [AI 음성 미리듣기]로 발음과 볼륨을 점검합니다.', adminOnly: true },
      { text: '④ 필요 시 [지금 즉시 송출] 버튼으로 현장 스피커에 바로 방송을 보냅니다.', adminOnly: true },
    ],
    keywords: '테니스장 안내방송 자동방송 AI 음성 TTS 송출 스케줄',
  },
  {
    id: 'facility_events',
    group: '센터 운영 현황',
    label: '시설 행사 · 휴관 일정',
    icon: Sparkles,
    visualId: 'facility_events',
    permissionKey: 'facility_events',
    staffSummary: '대관 행사, 대회, 정기 휴관일 월별·주간 조회',
    adminSummary: '행사·대관·휴관 일정 신규 등록, 수정, 삭제',
    audience: 'both',
    steps: [
      { text: '① 월별·주간 목록에서 정기 휴관일과 대관·대회 일정을 확인합니다.' },
      { text: '② 행사 관리자는 [+ 일정 추가]로 날짜·장소·행사명·휴관 여부를 등록합니다.', adminOnly: true },
      { text: '③ 등록된 행사와 휴관일은 [일일 근무 현황]과 [코트 배정표]에도 자동으로 연동 표시됩니다.' },
    ],
    keywords: '시설 행사 대관 대회 휴관 일정 연동',
  },
  {
    id: 'student_workers',
    group: '센터 운영 현황',
    label: '근로장학생 일정',
    icon: UserCheck,
    visualId: 'student_workers',
    permissionKey: 'student_workers',
    staffSummary: '월별 근로장학생 근무 시간·담당 구역 조회 및 이름 강조 검색',
    adminSummary: '날짜 클릭으로 근무자·시간 수정, 등록 근로장학생 빠른 추가',
    audience: 'both',
    steps: [
      { text: '① 상단에서 월을 선택하고 학생 이름을 검색하면 해당 학생의 근무일만 강조됩니다.' },
      { text: '② 근로장학생 일정 관리자는 날짜 칸을 눌러 근무자와 시간(예: 홍길동(09:00~18:00))을 수정합니다.', adminOnly: true },
      { text: '③ [직원별 조회·통계]에 근로장학생으로 등록해 두면 수정창에서 [+ 이름] 버튼으로 빠르게 배정할 수 있습니다.', adminOnly: true },
    ],
    keywords: '근로장학생 일정 근무시간 학생 빠른추가',
  },
  {
    id: 'complaints',
    group: '센터 운영 현황',
    label: '민원접수처리부',
    icon: MessageSquareText,
    visualId: 'complaints',
    permissionKey: 'complaints',
    staffSummary: '접수된 센터 민원 내용과 처리 진행 상태 조회',
    adminSummary: '신규 민원 등록, 처리 내용 기록, 접수→처리중→완료 변경·삭제',
    audience: 'both',
    steps: [
      { text: '① 상단 상태 버튼(전체 · 접수 · 처리중 · 완료)으로 진행 중인 민원을 모아봅니다.' },
      { text: '② 민원 관리자는 [+ 민원 등록]을 눌러 접수 내용과 담당 부서를 기록합니다.', adminOnly: true },
      { text: '③ 현장 조치가 끝나면 처리 결과를 입력하고 상태를 [완료]로 전환합니다.', adminOnly: true },
    ],
    keywords: '민원 접수 처리부 처리중 완료 불편 신고',
  },
  {
    id: 'training_status',
    group: '센터 운영 현황',
    label: '필수 교육 이수 현황',
    icon: GraduationCap,
    visualId: 'training_status',
    permissionKey: 'training_status',
    staffSummary: '본인 수료율·미수료 과정 확인, 수료증(PDF·사진) 직접 제출',
    adminSummary: '전 직원 수료표 편집, 제출 수료증 미리보기·승인/반려, ZIP 일괄 다운로드',
    audience: 'both',
    steps: [
      { text: '① 일반 직원은 본인 이름의 수료율과 아직 남은 필수 교육 목록만 안전하게 확인합니다.' },
      { text: '② 교육을 마쳤다면 [수료증 제출]을 눌러 PDF 파일이나 촬영한 사진을 바로 첨부합니다.' },
      { text: '③ 교육 담당자는 제출된 수료증을 화면에서 바로 미리보고 [승인] 또는 [반려(사유 입력)]합니다.', adminOnly: true },
      { text: '④ 감사·보고용 증빙이 필요할 때 [ZIP 일괄 다운로드]로 승인된 수료증을 한 번에 받습니다.', adminOnly: true },
    ],
    keywords: '필수교육 이수현황 수료증 제출 PDF 사진 승인 반려 ZIP 다운로드',
  },
  {
    id: 'csv',
    group: '데이터 · 권한 관리',
    label: 'CSV 업로드 · 내보내기',
    icon: FileSpreadsheet,
    visualId: 'csv',
    permissionKey: 'csv_manager',
    staffSummary: '월별·전체 근무표 CSV 파일 내보내기(엑셀 다운로드)',
    adminSummary: '엑셀 CSV 파일 일괄 업로드 및 기본 데이터 복원',
    audience: 'both',
    steps: [
      { text: '① [CSV 내보내기]를 누르면 현재 근무표를 엑셀에서 바로 열 수 있는 CSV 파일로 저장합니다.' },
      { text: '② 데이터 관리자는 메뉴를 고른 뒤 엑셀에서 저장한 CSV 파일을 선택해 일괄 반영합니다.', adminOnly: true },
      { text: '③ 근무표 CSV를 새로 올려도 수동 지정한 전기·당직, 일반사무관리, 근로장학생 소속 명단은 안전하게 유지됩니다.', adminOnly: true },
    ],
    keywords: 'CSV 엑셀 업로드 내보내기 백업 다운로드 일괄반영',
  },
  {
    id: 'admin_roles',
    group: '데이터 · 권한 관리',
    label: '권한 · 부관리자 관리',
    icon: ShieldCheck,
    visualId: 'admin_roles',
    staffSummary: '메인 관리자(대표·공동 메인 관리자) 전용 메뉴입니다',
    adminSummary: '공동 메인 관리자·부관리자 지정/정지, 메뉴별 권한 확인, 직원 비번 0000 초기화',
    audience: 'admin_only',
    steps: [
      { text: '① Google 계정 관리자 등록에서 공동 메인 관리자(전체 권한) 또는 부관리자(원하는 메뉴만 체크)를 추가합니다.', adminOnly: true },
      { text: '② 등록된 직원의 [메뉴 권한 편집]을 누르면 [직원별 조회·통계]의 13개 체크박스 화면으로 바로 이동합니다.', adminOnly: true },
      { text: '③ 하단 [일반 직원 간편 로그인 비밀번호 관리]에서 비밀번호를 잊은 직원의 [0000 초기화]를 실행합니다.', adminOnly: true },
    ],
    keywords: '권한 부관리자 공동메인관리자 비밀번호 초기화 0000 DB동기화',
  },
];

const FAQ_ITEMS = [
  {
    q: '초기 비밀번호는 무엇이고, 비밀번호를 잊어버리면 어떻게 하나요?',
    a: '최초 비밀번호는 전 직원 공통 0000입니다. 로그인 후 좌측 메뉴 [비밀번호 변경]에서 본인이 기억하기 쉬운 비밀번호(4~20자)로 바꾸실 수 있습니다. 변경 후 잊으신 경우 메인 관리자에게 말씀해 주시면 [권한·부관리자 관리]에서 5초 만에 0000으로 초기화해 드립니다.',
    keywords: '비밀번호 0000 분실 초기화 변경',
  },
  {
    q: '동료 휴대폰 번호나 이메일이 보이지 않아요.',
    a: '개인정보 보호를 위해 초기 비밀번호(0000) 상태에서는 연락처가 가려집니다. 좌측 [비밀번호 변경]에서 본인 비밀번호를 1회 설정하시면 바로 직원 연락망을 확인하실 수 있습니다.',
    keywords: '연락처 휴대폰 전화번호 이메일 안보임 개인정보',
  },
  {
    q: '새로고침을 누르면 로그인이 풀리거나 첫 화면으로 돌아가나요?',
    a: '아니요. 일반 직원·Google 로그인 상태와 현재 보고 계신 메뉴가 그대로 유지된 채 최신 화면으로 새로고침됩니다. 단, 공용 PC에서 사용을 마치신 뒤에는 보안을 위해 좌측 하단 [로그아웃]을 꼭 눌러 주세요.',
    keywords: '새로고침 로그인 유지 로그아웃 공용PC',
  },
  {
    q: '관리자가 기능을 수정했다고 하는데 제 화면에는 아직 안 바뀌어 있어요.',
    a: '좌측 메뉴의 [최신 화면 새로고침] 버튼을 한 번 누르거나, 화면 상단에 뜨는 파란색 [지금 최신 화면 적용] 배너를 누르시면 브라우저 캐시를 정리하고 최신 화면이 즉시 적용됩니다.',
    keywords: '업데이트 반영 안됨 최신 화면 새로고침 캐시',
  },
  {
    q: '스마트폰에서 매번 카톡 링크를 누르지 않고 앱처럼 쓸 수 있나요?',
    a: '네. 좌측 메뉴나 상단의 [앱 설치] 버튼을 누르면 홈 화면에 아이콘이 만들어집니다. 설치된 아이콘으로 열면 브라우저 주소창 없이 전용 앱처럼 넓고 깔끔하게 사용할 수 있습니다. (카톡 안에서 열었을 때는 우측 상단 ⋮ → 다른 브라우저로 열기 후 설치해 주세요.)',
    keywords: '앱설치 스마트폰 휴대폰 아이폰 안드로이드 홈화면 카톡',
  },
  {
    q: '수료증 파일은 어떤 형식으로 올릴 수 있나요?',
    a: 'PDF 파일은 물론 스마트폰 카메라로 선명하게 찍은 사진(JPG, PNG, WEBP) 모두 올릴 수 있습니다. 용량이 큰 사진은 포털에서 자동으로 가볍게 압축하여 빠르게 제출됩니다.',
    keywords: '수료증 PDF 사진 이미지 용량 필수교육',
  },
  {
    q: '일반 직원이 실수로 근무표나 다른 직원 데이터를 지울 위험은 없나요?',
    a: '없습니다. 일반 직원은 본인 업무(업무일지 작성, 창고 출고, 커뮤니티 글쓰기, 분실물 등록·인계, 본인 수료증 제출)만 가능하며, 근무표·재고 마스터·수료 승인·삭제 등은 권한을 부여받은 관리자가 Google 로그인했을 때만 동작하도록 서버와 데이터베이스에서 이중 보호됩니다.',
    keywords: '보안 실수 삭제 수정 권한 일반직원',
  },
  {
    q: '특정 직원에게 업무일지 결재나 창고 관리 같은 일부 메뉴 권한만 줄 수 있나요?',
    a: '네. 메인 관리자가 [직원별 조회·통계]에서 해당 직원을 클릭한 뒤, 하단 [메뉴별 권한 설정]에서 Google 이메일을 연결하고 원하는 메뉴(13개 중 선택)만 체크 후 [권한 저장]을 누르면 됩니다. 그 직원이 Google 계정으로 로그인하면 체크한 메뉴만 관리자 기능이 열립니다.',
    keywords: '일부 권한 부분권한 체크박스 메뉴별 권한 부여 Google',
  },
  {
    q: '로그인 목록에 내 이름이 없거나 소속 파트가 다릅니다.',
    a: '관리자가 [직원별 조회·통계]에서 직원을 새로 등록하거나 소속 파트(시설·당직, 전기·당직, 안내데스크, 환경관리, 일반사무관리, 근로장학생)를 수정하면 로그인 화면과 모든 관련 메뉴에 즉시 반영됩니다.',
    keywords: '이름 없음 신규 입사자 소속 파트 전기당직 일반사무관리 근로장학생',
  },
  {
    q: '구글 시트에서 수정한 코트 예약이 포털에 바로 안 보여요.',
    a: '코트 배정표 권한이 있는 관리자가 [일일입장 코트 배정표] 상단의 [Google 계정으로 시트 연결] 후 [시트 → 포털 동기화]를 누르거나 자동 동기화를 켜 두시면 전 직원 화면에 실시간 반영됩니다.',
    keywords: '구글시트 코트 배정표 동기화 예약',
  },
];

const MENU_GROUPS: ReadonlyArray<MenuGuideItem['group']> = [
  '근무 일정 관리',
  '센터 운영 현황',
  '데이터 · 권한 관리',
];

export const HelpManualView: React.FC<HelpManualViewProps> = ({
  isEditor,
  isMainAdmin,
  canAccessBroadcast,
  onNavigateTab,
}) => {
  const { hasPermission } = useAuth();
  const manualRootRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<ManualTab>('quickstart');
  const [searchQuery, setSearchQuery] = useState('');
  const [audienceFilter, setAudienceFilter] =
    useState<MenuAudienceFilter>('all');
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<{
    tone: 'info' | 'success';
    title: string;
    detail: string;
  } | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;

  const filteredQuickStart = useMemo(() => {
    if (!normalizedQuery) return QUICK_START_STEPS;
    return QUICK_START_STEPS.filter((item) =>
      `${item.title} ${item.subtitle} ${item.steps.join(' ')} ${item.tip} ${item.keywords}`
        .toLowerCase()
        .includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const filteredMenus = useMemo(() => {
    return MENU_GUIDES.filter((item) => {
      if (audienceFilter === 'staff' && item.audience === 'admin_only') {
        return false;
      }
      if (audienceFilter === 'admin' && !isEditor && !isMainAdmin && item.audience === 'admin_only') {
        return true;
      }
      if (!normalizedQuery) return true;
      const haystack = `${item.label} ${item.group} ${item.staffSummary} ${item.adminSummary} ${item.steps
        .map((s) => s.text)
        .join(' ')} ${item.tip ?? ''} ${item.keywords}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [normalizedQuery, audienceFilter, isEditor, isMainAdmin]);

  const filteredFaq = useMemo(() => {
    if (!normalizedQuery) return FAQ_ITEMS;
    return FAQ_ITEMS.filter((item) =>
      `${item.q} ${item.a} ${item.keywords}`
        .toLowerCase()
        .includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const totalSearchMatches =
    filteredQuickStart.length + filteredMenus.length + filteredFaq.length;

  const canOpenMenu = (item: MenuGuideItem) => {
    if (item.id === 'admin_roles') return isMainAdmin;
    if (item.id === 'tennis_broadcast') return canAccessBroadcast;
    return true;
  };

  const getMyAccessLabel = (item: MenuGuideItem): string => {
    if (item.id === 'admin_roles') {
      return isMainAdmin ? '현재 내 계정: 전체 관리 가능' : '메인 관리자 전용';
    }
    if (item.id === 'tennis_broadcast') {
      return canAccessBroadcast ? '현재 내 계정: 접근·송출 가능' : '승인 계정 전용';
    }
    if (item.permissionKey && hasPermission(item.permissionKey)) {
      return '현재 내 계정: 관리자·편집 가능';
    }
    return '현재 내 계정: 기본 직원 이용 가능';
  };

  const buildStandaloneBookletHtml = (): string | null => {
    const root = manualRootRef.current;
    if (!root) return null;

    const clone = root.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[class*="print:hidden"]').forEach((el) => el.remove());
    clone.querySelectorAll('[data-manual-booklet-section]').forEach((el) => {
      el.classList.remove('hidden');
      el.classList.add('block');
    });

    const externalLinks: string[] = [];
    const inlineCssChunks: string[] = [];

    Array.from(document.querySelectorAll('link[rel="stylesheet"]')).forEach(
      (linkEl) => {
        const href = (linkEl as HTMLLinkElement).href;
        if (href && /^https?:\/\//i.test(href) && !href.startsWith(window.location.origin)) {
          externalLinks.push(`<link rel="stylesheet" href="${href}" />`);
        }
      }
    );

    Array.from(document.styleSheets).forEach((sheet) => {
      try {
        const rules = sheet.cssRules;
        if (rules && rules.length > 0) {
          inlineCssChunks.push(
            Array.from(rules)
              .map((rule) => rule.cssText)
              .join('\n')
          );
        }
      } catch {
        // Cross-origin stylesheet already preserved via externalLinks
      }
    });

    const todayLabel = new Date().toLocaleDateString('ko-KR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>광주시 시민체육센터 통합 근무관리 포털 · 사용 안내 매뉴얼 책자</title>
  ${externalLinks.join('\n  ')}
  <style>
${inlineCssChunks.join('\n')}
    @page { size: A4; margin: 12mm; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      background: #f8fafc;
      color: #0f172a;
      margin: 0;
      padding: 0;
    }
    .booklet-toolbar {
      position: sticky;
      top: 0;
      z-index: 50;
      background: #0f172a;
      color: #ffffff;
      padding: 12px 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.16);
    }
    .booklet-toolbar-btn {
      background: #2563eb;
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 9px 16px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .booklet-toolbar-btn:hover {
      background: #1d4ed8;
    }
    .booklet-page {
      max-width: 1020px;
      margin: 24px auto 48px;
      padding: 0 16px;
    }
    @media print {
      body { background: #ffffff !important; }
      .booklet-toolbar { display: none !important; }
      .booklet-page { max-width: none; margin: 0; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="booklet-toolbar">
    <div>
      <div style="font-size:14px;font-weight:700;">광주시 시민체육센터 통합 근무관리 포털 · 사용 안내 매뉴얼 책자</div>
      <div style="font-size:12px;color:#cbd5e1;margin-top:2px;">출력 기준일: ${todayLabel} · 인쇄 창에서 대상을 &ldquo;PDF로 저장&rdquo;으로 선택하면 PDF 책자로 보관됩니다.</div>
    </div>
    <button type="button" class="booklet-toolbar-btn" onclick="window.print()">바로 인쇄 · PDF로 저장</button>
  </div>
  <div class="booklet-page">
    ${clone.innerHTML}
  </div>
</body>
</html>`;
  };

  const runAfterFullRender = (callback: () => void) => {
    const needsReset = searchQuery.trim().length > 0 || audienceFilter !== 'all';
    if (needsReset) {
      setSearchQuery('');
      setAudienceFilter('all');
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(callback);
      });
    } else {
      callback();
    }
  };

  const downloadStandaloneBooklet = (reason: 'direct' | 'fallback') => {
    setIsExporting(true);
    runAfterFullRender(() => {
      try {
        const html = buildStandaloneBookletHtml();
        if (!html) {
          setIsExporting(false);
          return;
        }
        const todayIso = new Date().toISOString().slice(0, 10);
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `광주시_시민체육센터_사용매뉴얼_책자_${todayIso}.html`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);

        if (reason === 'fallback') {
          setExportNotice({
            tone: 'info',
            title: '매뉴얼 책자 파일(.html)을 자동으로 저장했습니다.',
            detail:
              '현재 미리보기 화면에서는 브라우저 인쇄 창이 제한되어 있어 전체 15개 메뉴가 담긴 책자 파일로 저장했습니다. 내려받은 파일을 열면 상단의 [바로 인쇄 · PDF로 저장] 버튼으로 출력·PDF 저장이 가능합니다.',
          });
        } else {
          setExportNotice({
            tone: 'success',
            title: '전체 매뉴얼 책자 파일(.html)이 저장되었습니다.',
            detail:
              '저장된 파일을 브라우저로 열면 인터넷이 없어도 전체 화면 안내를 볼 수 있으며, 상단 [바로 인쇄 · PDF로 저장] 버튼으로 종이 인쇄나 PDF 변환이 가능합니다.',
          });
        }
      } finally {
        setIsExporting(false);
      }
    });
  };

  const handlePrintBooklet = () => {
    setIsExporting(true);
    setExportNotice(null);
    runAfterFullRender(() => {
      let printDialogOpened = false;
      const onBeforePrint = () => {
        printDialogOpened = true;
      };
      window.addEventListener('beforeprint', onBeforePrint, { once: true });

      try {
        window.print();
      } catch {
        printDialogOpened = false;
      }

      window.setTimeout(() => {
        window.removeEventListener('beforeprint', onBeforePrint);
        if (printDialogOpened) {
          setIsExporting(false);
          setExportNotice({
            tone: 'success',
            title: '인쇄 · PDF 저장 창을 열었습니다.',
            detail:
              '인쇄 창에서 대상 프린터를 [PDF로 저장]으로 선택하면 3분 시작 가이드·15개 메뉴·권한표·FAQ 전체가 한 권의 PDF 책자로 저장됩니다.',
          });
        } else {
          downloadStandaloneBooklet('fallback');
        }
      }, 350);
    });
  };

  return (
    <div ref={manualRootRef} className="space-y-6">
      {/* Header & Search Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>광주시 시민체육센터 통합 근무관리 포털</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-500 font-normal">전 직원 · 관리자 공용</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight text-balance">
              그림으로 보고 바로 따라하는 사용 안내 매뉴얼
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-2xl">
              각 화면의 번호(①②③)만 따라 누르면 누구나 쉽게 사용할 수 있도록 15개 전체 메뉴와 핵심 업무 절차를 정리했습니다.
            </p>
          </div>

          <div className="print:hidden flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
            <button
              type="button"
              disabled={isExporting}
              onClick={handlePrintBooklet}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {isExporting ? '책자 준비 중...' : '인쇄 · PDF 책자 저장'}
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => downloadStandaloneBooklet('direct')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" />
              책자 파일 저장
            </button>
          </div>
        </div>

        {exportNotice && (
          <div
            className={`print:hidden flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
              exportNotice.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-blue-50 border-blue-200 text-blue-900'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  exportNotice.tone === 'success'
                    ? 'text-emerald-600'
                    : 'text-blue-600'
                }`}
              />
              <div className="space-y-0.5">
                <div className="font-bold">{exportNotice.title}</div>
                <p className="leading-relaxed opacity-90">{exportNotice.detail}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExportNotice(null)}
              aria-label="안내 닫기"
              className="p-1 rounded hover:bg-black/5 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Search + Segmented Navigation Tabs */}
        <div className="print:hidden pt-4 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div
            className="inline-flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg w-fit"
            role="tablist"
            aria-label="매뉴얼 섹션"
          >
            {(
              [
                { id: 'quickstart', label: '3분 시작 가이드 (5단계)' },
                { id: 'menus', label: '전 메뉴 따라하기 (15개)' },
                { id: 'roles', label: '권한 한눈에 비교' },
                { id: 'faq', label: '자주 묻는 질문 (10개)' },
              ] as const
            ).map((tab) => {
              const active = !isSearching && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSearchQuery('');
                    setActiveTab(tab.id);
                  }}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="궁금한 기능 검색 (예: 수료증, 비번, 출고, 권한)"
              aria-label="매뉴얼 내용 검색"
              className="w-full pl-9 pr-9 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="검색어 지우기"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {isSearching && (
          <div className="print:hidden flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
            <span>
              <strong className="text-slate-900">&ldquo;{searchQuery.trim()}&rdquo;</strong> 검색 결과 총{' '}
              <strong className="font-mono tabular-nums text-blue-700">
                {totalSearchMatches}건
              </strong>
              이 있습니다.
            </span>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-blue-700 font-semibold hover:underline whitespace-nowrap"
            >
              검색 초기화
            </button>
          </div>
        )}
      </section>

      {isSearching && totalSearchMatches === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <div className="text-sm font-bold text-slate-900">
            &ldquo;{searchQuery.trim()}&rdquo;에 해당하는 안내를 찾지 못했습니다.
          </div>
          <p className="text-xs text-slate-500">
            &lsquo;비밀번호&rsquo;, &lsquo;수료증&rsquo;, &lsquo;출고&rsquo;, &lsquo;분실물&rsquo;, &lsquo;권한&rsquo;, &lsquo;앱 설치&rsquo; 같은 짧은 단어로 다시 검색해 보세요.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            전체 매뉴얼 보기
          </button>
        </div>
      )}

      {/* SECTION 1: 3-Minute Quick Start (5 Visual Steps) */}
      <section
        data-manual-booklet-section="quickstart"
        className={`space-y-4 ${
          isSearching
            ? filteredQuickStart.length > 0
              ? 'block'
              : 'hidden'
            : activeTab === 'quickstart'
            ? 'block'
            : 'hidden print:block'
        }`}
      >
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                1. 처음 오신 분을 위한 3분 시작 가이드
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                출근해서 가장 자주 쓰는 5가지 핵심 순서를 번호대로 따라해 보세요.
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              총 {filteredQuickStart.length}단계
            </span>
          </div>

          <div className="space-y-4">
            {filteredQuickStart.map((item) => (
              <article
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 break-inside-avoid"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
                  {/* Left: Visual Screen Guide */}
                  <div className="lg:col-span-5">
                    <ManualScreenVisual id={item.visualId} />
                  </div>

                  {/* Right: Plain Korean Numbered Steps */}
                  <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-blue-700 font-mono tabular-nums">
                            STEP {item.stepNo}
                          </div>
                          <h4 className="text-base font-bold text-slate-900 mt-0.5">
                            {item.title}
                          </h4>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {item.subtitle}
                          </p>
                        </div>

                        {item.targetTab && (
                          <button
                            type="button"
                            onClick={() => onNavigateTab(item.targetTab!)}
                            className="print:hidden inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            {item.targetLabel ?? '메뉴 열기'}
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <ol className="space-y-2 text-xs sm:text-[13px] text-slate-700 leading-relaxed pt-1 border-t border-slate-100">
                        {item.steps.map((line, i) => (
                          <li key={i} className="leading-relaxed">
                            {line}
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5 text-xs text-slate-600 leading-relaxed">
                      <span className="font-bold text-slate-800 mr-1.5">참고</span>
                      {item.tip}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

      {/* SECTION 2: All 15 Menus Visual Step-by-Step Guide */}
      <section
        data-manual-booklet-section="menus"
        className={`space-y-5 ${
          isSearching
            ? filteredMenus.length > 0
              ? 'block'
              : 'hidden'
            : activeTab === 'menus'
            ? 'block'
            : 'hidden print:block'
        }`}
      >
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                2. 전체 15개 메뉴별 화면 안내 · 따라하기
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                원하는 메뉴를 눌러 바로 이동하거나, 그림의 번호를 보며 기능을 익혀 보세요.
              </p>
            </div>

            {!isSearching && (
              <div className="print:hidden inline-flex p-1 bg-slate-100 rounded-lg w-fit shrink-0">
                {(
                  [
                    { id: 'all', label: '전체 메뉴 (15)' },
                    { id: 'staff', label: '일반 직원 공용 (13)' },
                    { id: 'admin', label: '관리자 기능 강조' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAudienceFilter(opt.id)}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      audienceFilter === opt.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quick Jump Index */}
          <div className="print:hidden pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
            {filteredMenus.map((item) => (
              <a
                key={item.id}
                href={`#manual-menu-${item.id}`}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-200/70 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>

        {MENU_GROUPS.map((group) => {
          const groupItems = filteredMenus.filter((m) => m.group === group);
          if (groupItems.length === 0) return null;
          return (
            <div key={group} className="space-y-4">
              <div className="flex items-center justify-between px-1 pt-1">
                <h4 className="text-sm font-bold text-slate-800">{group}</h4>
                <span className="text-xs text-slate-400 font-mono tabular-nums">
                  {groupItems.length}개 메뉴
                </span>
              </div>

              <div className="space-y-4">
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  const accessible = canOpenMenu(item);
                  const visibleSteps =
                    audienceFilter === 'staff'
                      ? item.steps.filter((s) => !s.adminOnly)
                      : item.steps;

                  return (
                    <article
                      key={item.id}
                      id={`manual-menu-${item.id}`}
                      className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 scroll-mt-20 break-inside-avoid"
                    >
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
                        {/* Visual Screen Frame */}
                        <div className="lg:col-span-5">
                          <ManualScreenVisual id={item.visualId} />
                        </div>

                        {/* Instructions & Capabilities */}
                        <div className="lg:col-span-7 space-y-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <Icon className="w-4 h-4 text-blue-700 shrink-0" />
                                <h5 className="text-base font-bold text-slate-900">
                                  {item.label}
                                </h5>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                                <span>{item.group}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-blue-700">
                                  {getMyAccessLabel(item)}
                                </span>
                              </div>
                            </div>

                            {accessible && (
                              <button
                                type="button"
                                onClick={() => onNavigateTab(item.id)}
                                className="print:hidden inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                              >
                                바로 열기
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Staff vs Admin 2-Line Summary */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                            <div>
                              <div className="font-bold text-slate-700">
                                일반 직원 기본 기능
                              </div>
                              <div className="text-slate-600 mt-0.5 leading-relaxed">
                                {item.staffSummary}
                              </div>
                            </div>
                            <div className="sm:border-l sm:border-slate-200 sm:pl-3">
                              <div className="font-bold text-blue-800">
                                관리자 · 해당 메뉴 권한자
                              </div>
                              <div className="text-slate-600 mt-0.5 leading-relaxed">
                                {item.adminSummary}
                              </div>
                            </div>
                          </div>

                          {/* Numbered Step-by-Step */}
                          <ol className="space-y-2 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                            {visibleSteps.map((step, idx) => (
                              <li
                                key={idx}
                                className={
                                  step.adminOnly && audienceFilter === 'admin'
                                    ? 'text-blue-950 font-medium'
                                    : ''
                                }
                              >
                                {step.text}
                              </li>
                            ))}
                          </ol>

                          {item.tip && (
                            <div className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                              <strong className="text-slate-700 mr-1.5">도움말</strong>
                              {item.tip}
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      {/* SECTION 3: Role & Permission Comparison Matrix */}
      <section
        data-manual-booklet-section="roles"
        className={`space-y-5 ${
          isSearching
            ? 'hidden'
            : activeTab === 'roles'
            ? 'block'
            : 'hidden print:block'
        }`}
      >
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5 break-inside-avoid">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                3. 접속 권한별 가능 기능 한눈에 비교
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                일반 직원은 기본 업무를 바로 사용할 수 있으며, 추가 관리 권한은 메인 관리자가 메뉴별로 체크해 부여합니다.
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-3 whitespace-nowrap">권한 구분</th>
                  <th className="py-3 px-3 whitespace-nowrap">로그인 방법</th>
                  <th className="py-3 px-3">할 수 있는 주요 작업</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                <tr>
                  <td className="py-3.5 px-3 font-bold text-slate-900 whitespace-nowrap align-top">
                    일반 직원
                  </td>
                  <td className="py-3.5 px-3 whitespace-nowrap align-top">
                    이름 + 비밀번호
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      초기 0000 · 변경 권장
                    </div>
                  </td>
                  <td className="py-3.5 px-3 leading-relaxed">
                    전 메뉴 근무·행사·코트·민원 조회, <strong>일일 업무일지 작성·복사·인쇄</strong>,{' '}
                    <strong>창고 물품 출고 등록</strong>, <strong>직원 커뮤니티 글쓰기·댓글</strong>,{' '}
                    <strong>분실물 등록·수령 인계</strong>, <strong>본인 필수 교육 수료증 직접 제출</strong>,
                    동료 연락처 열람(비밀번호 변경 후)
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 px-3 font-bold text-emerald-700 whitespace-nowrap align-top">
                    부분 권한 · 부관리자
                  </td>
                  <td className="py-3.5 px-3 whitespace-nowrap align-top">
                    지정된 Google 계정
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      13개 메뉴 중 선택 부여
                    </div>
                  </td>
                  <td className="py-3.5 px-3 leading-relaxed">
                    일반 직원 기본 기능 전체 + 메인 관리자가 <strong>[직원별 조회·통계]에서 체크해 준 담당 메뉴만</strong>{' '}
                    관리자 편집·승인·삭제 권한이 열립니다. (예: 업무일지 결재만, 창고 입고만, 수료증 검수만 개별 부여 가능)
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 px-3 font-bold text-blue-700 whitespace-nowrap align-top">
                    메인 · 공동 메인 관리자
                  </td>
                  <td className="py-3.5 px-3 whitespace-nowrap align-top">
                    메인 지정 Google 계정
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      포털 전체 최고 권한
                    </div>
                  </td>
                  <td className="py-3.5 px-3 leading-relaxed">
                    포털 내 <strong>모든 13개 메뉴의 입력·수정·승인·삭제·초기화</strong> +{' '}
                    <strong>직원별 메뉴 권한 체크 부여</strong> + <strong>공동 메인 관리자 지정</strong> +{' '}
                    <strong>일반 직원 비밀번호 0000 초기화</strong> + <strong>DB 초기 동기화</strong>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 items-start">
            <div className="lg:col-span-5">
              <ManualScreenVisual id="admin_roles" />
            </div>
            <div className="lg:col-span-7 space-y-3 text-xs text-slate-700 leading-relaxed">
              <div className="flex items-center gap-1.5 font-bold text-sm text-slate-900">
                <KeyRound className="w-4 h-4 text-blue-700 shrink-0" />
                <span>메인 관리자가 직원에게 일부 메뉴 권한을 주는 방법</span>
              </div>
              <ol className="list-decimal list-inside space-y-2">
                <li>
                  좌측 <strong>[직원별 조회·통계]</strong>에서 권한을 줄 직원을 클릭합니다.
                </li>
                <li>
                  오른쪽 하단 <strong>[메뉴별 권한 설정]</strong>에 해당 직원의 Google 이메일을 연결합니다.
                </li>
                <li>
                  13개 메뉴 중 맡길 업무(예: 일일 업무일지 결재, 창고 재고 관리, 필수 교육 검수 등)만 체크하고 <strong>[권한 저장]</strong>을 누릅니다.
                </li>
                <li>
                  해당 직원이 그 Google 계정으로 로그인하면 체크된 메뉴에서만 관리자 버튼이 즉시 활성화됩니다.
                </li>
              </ol>
              {isMainAdmin && (
                <div className="print:hidden flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('staff')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                  >
                    직원별 조회·통계에서 권한 체크하기
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('admin_roles')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    권한·부관리자 관리 열기
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: FAQ */}
      <section
        data-manual-booklet-section="faq"
        className={`space-y-4 ${
          isSearching
            ? filteredFaq.length > 0
              ? 'block'
              : 'hidden'
            : activeTab === 'faq'
            ? 'block'
            : 'hidden print:block'
        }`}
      >
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-blue-700 shrink-0" />
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  4. 현장에서 자주 묻는 질문 (FAQ)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  사용 중 막히는 부분이 있을 때 먼저 확인해 보세요.
                </p>
              </div>
            </div>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {filteredFaq.length}개 항목
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredFaq.map((faq, idx) => (
              <div key={idx} className="p-5 space-y-1.5 break-inside-avoid">
                <div className="text-sm font-bold text-slate-900">
                  <span className="font-mono tabular-nums text-blue-700 mr-1.5">
                    Q{idx + 1}.
                  </span>
                  {faq.q}
                </div>
                <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed pl-7">
                  {faq.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
