import React from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  KeyRound,
  PackageMinus,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Upload,
  Volume2,
} from 'lucide-react';

export type ManualVisualId =
  | 'login'
  | 'pwa_refresh'
  | 'today'
  | 'daily_work_log'
  | 'monthly'
  | 'staff'
  | 'staff_community'
  | 'lost_found'
  | 'warehouse_inventory'
  | 'court_daily'
  | 'tennis_broadcast'
  | 'facility_events'
  | 'student_workers'
  | 'complaints'
  | 'training_status'
  | 'csv'
  | 'admin_roles';

interface PinProps {
  n: number;
  tone?: 'blue' | 'rose' | 'emerald';
  className?: string;
}

const Pin: React.FC<PinProps> = ({ n, tone = 'blue', className = '' }) => {
  const color =
    tone === 'rose'
      ? 'bg-rose-600 text-white ring-2 ring-white'
      : tone === 'emerald'
      ? 'bg-emerald-600 text-white ring-2 ring-white'
      : 'bg-blue-700 text-white ring-2 ring-white';
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-bold font-mono tabular-nums shadow-sm shrink-0 select-none ${color} ${className}`}
    >
      {n}
    </span>
  );
};

interface FrameProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

const MockWindow: React.FC<FrameProps> = ({ title, subtitle, children }) => (
  <div className="bg-slate-50 border border-slate-200 rounded-xl overflow-hidden select-none">
    <div className="px-3.5 py-2 bg-slate-900 text-white flex items-center justify-between gap-2 text-[11px]">
      <div className="font-semibold truncate">{title}</div>
      {subtitle && (
        <div className="text-slate-300 font-mono text-[10px] shrink-0">
          {subtitle}
        </div>
      )}
    </div>
    <div className="p-3.5 text-[11px] leading-snug text-slate-800 space-y-2.5">
      {children}
    </div>
  </div>
);

export const ManualScreenVisual: React.FC<{ id: ManualVisualId }> = ({ id }) => {
  switch (id) {
    case 'login':
      return (
        <MockWindow title="광주시 시민체육센터 포털 로그인" subtitle="첫 접속 화면">
          <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2.5">
            <div className="text-center font-bold text-slate-900 text-xs">
              일반 직원 간편 로그인
            </div>
            <div className="relative">
              <div className="flex items-center justify-between px-2.5 py-2 rounded-lg border-2 border-blue-600 bg-blue-50/40">
                <span className="text-slate-800 font-semibold">홍길동 (시설·당직)</span>
                <Pin n={1} />
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 pl-1">
                직원 이름 목록에서 본인 성명 선택
              </div>
            </div>
            <div className="relative">
              <div className="flex items-center justify-between px-2.5 py-2 rounded-lg border border-slate-300 bg-white">
                <span className="font-mono text-slate-700">•••• (초기: 0000)</span>
                <Pin n={2} />
              </div>
            </div>
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-blue-700 text-white font-bold">
              <span>직원 로그인</span>
              <Pin n={3} tone="emerald" />
            </div>
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-700 font-semibold">
              <span>관리자 · 권한 직원: Google 로그인</span>
              <Pin n={4} tone="rose" />
            </div>
          </div>
          <div className="flex items-center justify-between bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 text-[10px] text-amber-900">
            <span className="font-medium flex items-center gap-1">
              <KeyRound className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              로그인 후 좌측 [비밀번호 변경]으로 0000 변경 권장
            </span>
          </div>
        </MockWindow>
      );

    case 'pwa_refresh':
      return (
        <MockWindow title="좌측 메뉴 하단 · 앱 설치 & 최신 화면" subtitle="모바일 · PC 공통">
          <div className="bg-blue-600 text-white rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold">
              새 기능이 업데이트되었습니다
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <span className="px-2 py-0.5 rounded bg-white text-blue-700 font-bold text-[10px]">
                지금 적용
              </span>
              <Pin n={3} tone="emerald" />
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between px-2.5 py-2 rounded-lg border-2 border-blue-600 bg-blue-50/50 text-blue-800 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5" />
                앱 설치 (홈 화면 · 바탕화면 추가)
              </span>
              <Pin n={1} />
            </div>
            <div className="flex items-center justify-between px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50 text-slate-700 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" />
                최신 화면 새로고침
              </span>
              <Pin n={2} />
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100">
              <span>새로고침해도 로그인·현재 메뉴 유지</span>
              <span className="font-mono tabular-nums">v26.11</span>
            </div>
          </div>
        </MockWindow>
      );

    case 'today':
      return (
        <MockWindow title="일일 근무 현황" subtitle="매일 첫 화면">
          <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-slate-900">
              <ChevronLeft className="w-3.5 h-3.5 text-slate-400" />
              <span className="tabular-nums">2026년 11월 30일 (월)</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="flex items-center gap-1">
              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold text-[10px]">
                오늘
              </span>
              <Pin n={1} />
            </div>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <div className="text-[10px] text-amber-950 font-medium truncate">
              [공지] 동절기 시설 점검 안내 · 18시 이후 셔터 확인
            </div>
            <Pin n={2} />
          </div>
          <div className="bg-white border border-blue-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <div className="text-[10px]">
              <span className="font-bold text-slate-900">홍길동</span>
              <span className="text-slate-400 mx-1">·</span>
              <span className="text-blue-700 font-semibold">당직 (09:00~18:00)</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-semibold">
                내 근무만
              </span>
              <Pin n={3} />
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
            <div className="px-3 py-1.5 flex items-center justify-between">
              <span className="font-semibold text-slate-600">당직 / 시설</span>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-900">홍길동 · 김철수</span>
                <Pin n={4} tone="rose" />
              </div>
            </div>
            <div className="px-3 py-1.5 flex items-center justify-between">
              <span className="font-semibold text-slate-600">안내데스크</span>
              <span className="text-slate-700">이영희(오전) · 박민수(오후)</span>
            </div>
          </div>
        </MockWindow>
      );

    case 'daily_work_log':
      return (
        <MockWindow title="일일 업무일지" subtitle="전 직원 작성 가능">
          <div className="flex items-center justify-between gap-1 bg-white border border-slate-200 rounded-lg p-1.5">
            <div className="flex flex-wrap gap-1 text-[10px] font-semibold">
              <span className="px-2 py-1 rounded bg-slate-900 text-white">미화(남)</span>
              <span className="px-2 py-1 rounded bg-slate-100 text-slate-600">시설</span>
              <span className="px-2 py-1 rounded bg-slate-100 text-slate-600">전기</span>
              <span className="px-2 py-1 rounded bg-slate-100 text-slate-600">안내</span>
              <span className="px-2 py-1 rounded bg-slate-100 text-slate-600">일반</span>
            </div>
            <Pin n={1} />
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
              <div>
                <span className="font-mono font-bold text-slate-700 mr-2">09~10시</span>
                <span className="text-slate-800">실내 화장실 점검 및 소모품 보충</span>
              </div>
              <Pin n={2} />
            </div>
            <div className="flex items-center justify-between text-[10px]">
              <span className="inline-flex items-center gap-1 text-blue-700 font-semibold">
                <PackageMinus className="w-3.5 h-3.5" />
                창고 물품 출고 기록 연동
              </span>
              <Pin n={3} />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 text-center py-1.5 rounded-lg bg-blue-700 text-white font-bold">
              일지 저장
            </div>
            <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
              <Check className="w-3.5 h-3.5" />
              관리자 결재
              <Pin n={4} tone="rose" />
            </div>
          </div>
        </MockWindow>
      );

    case 'monthly':
      return (
        <MockWindow title="월간 근무표" subtitle="표 · 달력 통합">
          <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-2">
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-semibold tabular-nums">
                2026년 11월
              </span>
              <span className="px-1.5 py-0.5 rounded border border-slate-300 text-slate-600 text-[10px]">
                + 월 추가
              </span>
              <Pin n={1} />
            </div>
            <div className="flex items-center gap-1">
              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold text-[10px]">
                표 / 캘린더
              </span>
              <Pin n={2} />
            </div>
          </div>
          <div className="grid grid-cols-5 gap-1 bg-white border border-slate-200 rounded-lg p-2 text-center text-[10px] tabular-nums">
            <div className="py-1 font-bold text-slate-400">월</div>
            <div className="py-1 font-bold text-slate-400">화</div>
            <div className="py-1 font-bold text-slate-400">수</div>
            <div className="py-1 font-bold text-slate-400">목</div>
            <div className="py-1 font-bold text-slate-400">금</div>
            <div className="p-1.5 rounded bg-rose-50 text-rose-700 font-semibold">
              휴관
            </div>
            <div className="p-1.5 rounded border-2 border-blue-600 bg-blue-50 text-blue-900 font-bold relative">
              홍길동
              <span className="block text-[9px] font-normal">내 근무 강조</span>
            </div>
            <div className="p-1.5 rounded bg-slate-50 text-slate-700">김철수</div>
            <div className="p-1.5 rounded bg-slate-50 text-slate-700">이영희</div>
            <div className="p-1.5 rounded bg-slate-50 text-slate-700">박민수</div>
          </div>
          <div className="flex items-center justify-between text-[10px] text-slate-600 px-1">
            <span className="inline-flex items-center gap-1">
              <Pin n={3} /> 내 이름 자동 강조 표시
            </span>
            <span className="inline-flex items-center gap-1">
              <Pin n={4} tone="rose" /> 관리자: 셀 클릭 즉시 수정
            </span>
          </div>
        </MockWindow>
      );

    case 'staff':
      return (
        <MockWindow title="직원별 조회 · 통계" subtitle="6개 소속 파트 · 권한 설정">
          <div className="flex items-center justify-between gap-1 bg-white border border-slate-200 rounded-lg p-1.5">
            <div className="flex flex-wrap gap-1 text-[10px] font-semibold">
              <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white">전체</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">시설·당직</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">전기·당직</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">안내</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">환경</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">일반사무</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">근로장학생</span>
            </div>
            <Pin n={1} />
          </div>
          <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
            <div>
              <div className="font-bold text-slate-900">홍길동 · 선임 · 시설·당직</div>
              <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                010-0000-0000 · 월 21일 / 당직 4회
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Pin n={2} />
              <Pin n={3} tone="emerald" />
            </div>
          </div>
          <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-2.5 space-y-1.5">
            <div className="flex items-center justify-between font-bold text-blue-950 text-[10px]">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-700" />
                메인 관리자 전용: 13개 메뉴별 권한 체크
              </span>
              <Pin n={4} tone="rose" />
            </div>
            <div className="grid grid-cols-2 gap-1 text-[10px] text-slate-700">
              <span className="bg-white border border-blue-200 rounded px-1.5 py-0.5 font-semibold text-blue-900">
                [✓] 업무일지 결재
              </span>
              <span className="bg-white border border-blue-200 rounded px-1.5 py-0.5 font-semibold text-blue-900">
                [✓] 창고 재고 관리
              </span>
            </div>
          </div>
        </MockWindow>
      );

    case 'staff_community':
      return (
        <MockWindow title="직원 커뮤니티" subtitle="인수인계 · 제보 · 건의">
          <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg p-1.5">
            <div className="flex gap-1 text-[10px] font-semibold">
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white">인수인계</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">현장제보</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">건의</span>
            </div>
            <div className="flex items-center gap-1">
              <Pin n={1} />
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-blue-700 text-white font-bold text-[10px]">
                <Plus className="w-3 h-3" /> 글쓰기
              </span>
              <Pin n={2} />
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">
                [인수인계] 2층 샤워실 온수 밸브 점검 완료
              </span>
              <Pin n={4} tone="rose" />
            </div>
            <div className="text-[10px] text-slate-500">
              작성: 홍길동 · 사진 1장 첨부 · 댓글 2건
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[10px]">
              <span className="text-blue-700 font-semibold">
                확인했어요 (4명) · 댓글 남기기
              </span>
              <Pin n={3} />
            </div>
          </div>
        </MockWindow>
      );

    case 'lost_found':
      return (
        <MockWindow title="분실물 관리 · QR 안내" subtitle="등록 · 인계 · 공개조회">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-700 text-white font-bold">
              <Camera className="w-3.5 h-3.5" />
              분실물 등록 (사진 첨부)
              <Pin n={1} tone="emerald" />
            </div>
            <div className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold">
              <QrCode className="w-3.5 h-3.5" />
              QR 포스터
              <Pin n={3} />
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-slate-900">검정색 텀블러 (배드민턴장)</div>
              <div className="text-[10px] text-slate-500">
                보관 위치: 1층 안내데스크 · 보관 중
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <span className="px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold text-[10px]">
                수령 인계
              </span>
              <Pin n={2} />
            </div>
          </div>
          <div className="text-[10px] text-slate-500 flex items-center justify-between px-1">
            <span>시민은 QR 스캔으로 분실물 목록만 안전 조회</span>
            <span className="inline-flex items-center gap-1">
              <Pin n={4} tone="rose" /> 관리자: 보관기간·삭제
            </span>
          </div>
        </MockWindow>
      );

    case 'warehouse_inventory':
      return (
        <MockWindow title="창고 재고 관리" subtitle="5개 창고 실시간 재고">
          <div className="flex items-center justify-between gap-1 bg-white border border-slate-200 rounded-lg p-1.5">
            <div className="flex flex-wrap gap-1 text-[10px] font-semibold">
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white">1층 미화창고</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">지하 기계실</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">사무실</span>
            </div>
            <Pin n={1} />
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-slate-900">점보롤 화장지 (16롤)</div>
              <div className="text-[10px] font-mono tabular-nums text-emerald-700 font-semibold">
                현재 재고: 14박스 (안전 5박스)
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <span className="px-2.5 py-1 rounded bg-blue-700 text-white font-bold text-[10px]">
                출고 등록
              </span>
              <Pin n={2} />
            </div>
          </div>
          <div className="bg-slate-100 rounded-lg px-2.5 py-2 flex items-center justify-between text-[10px]">
            <span className="font-medium text-slate-700 inline-flex items-center gap-1">
              <Pin n={3} /> 수량·사용처 입력 시 재고 자동 차감
            </span>
            <span className="font-semibold text-rose-700 inline-flex items-center gap-1">
              <Pin n={4} tone="rose" /> 관리자: 입고·품목
            </span>
          </div>
        </MockWindow>
      );

    case 'court_daily':
      return (
        <MockWindow title="일일입장 코트 배정표" subtitle="종목별 · 구글시트 연동">
          <div className="flex items-center justify-between gap-1 bg-white border border-slate-200 rounded-lg p-1.5">
            <div className="flex gap-1 text-[10px] font-semibold">
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white">테니스</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">배드민턴</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">탁구</span>
            </div>
            <Pin n={1} />
          </div>
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 tabular-nums text-[10px]">
            <div className="px-2.5 py-1.5 flex items-center justify-between">
              <span className="font-mono font-bold">09:00~10:00</span>
              <span>1코트: 일일입장 · 2코트: 강습</span>
              <Pin n={2} />
            </div>
            <div className="px-2.5 py-1.5 flex items-center justify-between bg-blue-50/40">
              <span className="font-mono font-bold">10:00~11:00</span>
              <span className="font-semibold text-blue-900">셀 클릭하여 배정·미납 수정</span>
              <Pin n={3} tone="rose" />
            </div>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between text-[10px] text-emerald-900 font-semibold">
            <span>관리자: Google 시트 ↔ 포털 양방향 동기화</span>
            <Pin n={4} tone="rose" />
          </div>
        </MockWindow>
      );

    case 'tennis_broadcast':
      return (
        <MockWindow title="테니스장 안내방송 관리" subtitle="승인 계정 전용">
          <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
            <span className="font-bold text-slate-900 inline-flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-blue-700" />
              자동 예약 방송 ON · 휴관일 건너뛰기
            </span>
            <Pin n={1} />
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700">종료 10분 전 멘트 · 반복 2회</span>
              <Pin n={2} />
            </div>
            <div className="text-[10px] text-slate-500 bg-slate-50 rounded px-2 py-1">
              &ldquo;이용 고객님께 안내드립니다. 10분 뒤 이용 시간이 종료됩니다...&rdquo;
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
            <div className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-100 text-slate-800">
              AI 음성 미리듣기 <Pin n={3} />
            </div>
            <div className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-blue-700 text-white">
              지금 즉시 송출 <Pin n={4} tone="emerald" />
            </div>
          </div>
        </MockWindow>
      );

    case 'facility_events':
      return (
        <MockWindow title="시설 행사 · 휴관 일정" subtitle="대관 · 대회 · 정기휴관">
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-[10px]">
            <div className="px-3 py-2 flex items-center justify-between">
              <div>
                <div className="font-bold text-rose-700 tabular-nums">12월 07일 (월) · 정기 휴관</div>
                <div className="text-slate-500">전체 시설 정비 및 소독</div>
              </div>
              <Pin n={1} />
            </div>
            <div className="px-3 py-2 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-900 tabular-nums">12월 14일 (일) · 시민 배드민턴 대회</div>
                <div className="text-slate-500">다목적 체육관 전일 대관</div>
              </div>
              <div className="flex items-center gap-1">
                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
                  + 일정 추가
                </span>
                <Pin n={2} tone="rose" />
              </div>
            </div>
          </div>
          <div className="bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between text-[10px] text-blue-900 font-medium">
            <span>등록 시 일일 근무 현황 · 코트 배정표에 자동 표시</span>
            <Pin n={3} tone="emerald" />
          </div>
        </MockWindow>
      );

    case 'student_workers':
      return (
        <MockWindow title="근로장학생 일정" subtitle="월별 배정 · 직원통계 연동">
          <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
            <span className="font-bold text-slate-900">12월 일정표</span>
            <div className="flex items-center gap-1 text-[10px] text-slate-500 border border-slate-200 rounded px-2 py-0.5">
              <Search className="w-3 h-3" /> 학생 이름 강조
              <Pin n={1} />
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-mono font-bold text-blue-700">12-05 (토)</span>
              <span className="font-semibold text-slate-800">김민기 (09:00~18:00)</span>
              <Pin n={2} tone="rose" />
            </div>
            <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-[10px]">
              <span className="text-blue-700 font-semibold">
                + 김민기 · + 이서연 (등록 근로장학생 빠른 추가)
              </span>
              <Pin n={3} tone="emerald" />
            </div>
          </div>
        </MockWindow>
      );

    case 'complaints':
      return (
        <MockWindow title="민원접수처리부" subtitle="접수 · 처리중 · 완료">
          <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg p-1.5">
            <div className="flex gap-1 text-[10px] font-semibold">
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white">전체</span>
              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800">처리중</span>
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">완료</span>
            </div>
            <div className="flex items-center gap-1">
              <Pin n={1} />
              <span className="px-2 py-0.5 rounded bg-blue-700 text-white font-bold text-[10px]">
                + 민원 등록
              </span>
              <Pin n={2} tone="rose" />
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-slate-900">주차장 야간 조명 교체 요청</div>
              <div className="text-[10px] text-slate-500">
                접수일 11/28 · 처리내용: LED 등기구 교체 완료
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                완료
              </span>
              <Pin n={3} tone="rose" />
            </div>
          </div>
        </MockWindow>
      );

    case 'training_status':
      return (
        <MockWindow title="필수 교육 이수 현황 · 수료증 제출" subtitle="직접 제출 · 검수 · ZIP">
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-slate-900">성희롱 예방교육 (법정 필수)</div>
              <div className="text-[10px] text-rose-700 font-semibold">
                미수료 · 본인 교육 현황만 안전 표시
              </div>
            </div>
            <Pin n={1} />
          </div>
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-blue-900">
              <Upload className="w-3.5 h-3.5 text-blue-700" />
              수료증 제출 (PDF · 사진 촬영 가능)
            </span>
            <Pin n={2} />
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <div className="bg-white border border-slate-200 rounded-lg px-2 py-1.5 flex items-center justify-between font-semibold text-emerald-800">
              <span>담당자 미리보기·승인</span>
              <Pin n={3} tone="rose" />
            </div>
            <div className="bg-white border border-slate-200 rounded-lg px-2 py-1.5 flex items-center justify-between font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1">
                <Download className="w-3 h-3" /> ZIP 일괄저장
              </span>
              <Pin n={4} tone="rose" />
            </div>
          </div>
        </MockWindow>
      );

    case 'csv':
      return (
        <MockWindow title="CSV 업로드 · 내보내기" subtitle="엑셀 백업 · 일괄 반영">
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
              <Download className="w-3.5 h-3.5 text-blue-700" />
              월별 근무표 CSV 내보내기 (전 직원)
            </span>
            <Pin n={1} />
          </div>
          <div className="bg-slate-100 border border-dashed border-slate-300 rounded-lg p-2.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              관리자: 엑셀 CSV 파일 선택 후 일괄 업로드
            </span>
            <Pin n={2} tone="rose" />
          </div>
          <div className="text-[10px] text-slate-500 flex items-center justify-between px-1">
            <span>업로드 시 전기·당직·일반사무·근로장학생 명단은 안전 유지</span>
            <Pin n={3} tone="rose" />
          </div>
        </MockWindow>
      );

    case 'admin_roles':
      return (
        <MockWindow title="권한 · 부관리자 관리" subtitle="메인 관리자 전용">
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">김철수 · 부분 권한 (3/13)</span>
              <div className="flex items-center gap-1">
                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold text-[10px]">
                  메뉴 권한 편집
                </span>
                <Pin n={2} />
              </div>
            </div>
            <div className="text-[10px] text-slate-500 flex items-center justify-between">
              <span>업무일지 결재 · 창고 재고 · 필수 교육</span>
              <Pin n={1} />
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-2 flex items-center justify-between">
            <div>
              <div className="font-bold text-slate-900">홍길동 (개인 비번 설정됨)</div>
              <div className="text-[10px] text-slate-500">비번 분실 시 즉시 초기화</div>
            </div>
            <div className="flex items-center gap-1">
              <span className="px-2 py-1 rounded border border-slate-300 font-semibold text-slate-700 text-[10px]">
                0000 초기화
              </span>
              <Pin n={3} tone="rose" />
            </div>
          </div>
        </MockWindow>
      );
  }
};
