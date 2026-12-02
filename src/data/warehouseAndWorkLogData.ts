import type {
  WarehouseCatalogPayload,
  WarehouseItem,
  WarehouseLocation,
  WarehouseTxnRecord,
  WorkLogRow,
  WorkLogTeamId,
} from '../types/portal';
import type { DaySchedule, StaffDepartment } from '../types/schedule';

export interface WorkLogTeamMeta {
  id: WorkLogTeamId;
  label: string;
  printTitle: string;
  supplyHeading: string;
  defaultDepartmentMatch: StaffDepartment[];
}

export const WORK_LOG_TEAMS: WorkLogTeamMeta[] = [
  {
    id: 'cleaning_m',
    label: '미화(남)',
    printTitle: '미화 일일 업무일지(돔구장 포함)',
    supplyHeading: '청소용품 사용 현황',
    defaultDepartmentMatch: ['환경관리'],
  },
  {
    id: 'cleaning_f',
    label: '미화(여)',
    printTitle: '미화(여) 일일 업무일지(돔구장 포함)',
    supplyHeading: '청소용품 사용 현황',
    defaultDepartmentMatch: ['환경관리'],
  },
  {
    id: 'facility',
    label: '시설',
    printTitle: '시설 일일 업무일지',
    supplyHeading: '시설 자재·소모품 사용 현황',
    defaultDepartmentMatch: ['시설·당직'],
  },
  {
    id: 'electric',
    label: '전기',
    printTitle: '전기 일일 업무일지',
    supplyHeading: '전기 자재·소모품 사용 현황',
    defaultDepartmentMatch: ['전기·당직', '시설·당직'],
  },
  {
    id: 'desk',
    label: '안내 데스크',
    printTitle: '안내 데스크 일일 업무일지',
    supplyHeading: '안내·사무용품 사용 현황',
    defaultDepartmentMatch: ['안내데스크'],
  },
  {
    id: 'general',
    label: '일반',
    printTitle: '일반 일일 업무일지',
    supplyHeading: '물품·소모품 사용 현황',
    defaultDepartmentMatch: ['일반사무관리', '근로장학생'],
  },
];

export const USAGE_PLACE_PRESETS: string[] = [
  '남자화장실(실내)',
  '남자화장실(실외)',
  '여자화장실(실내)',
  '여자화장실(실외)',
  '돔구장',
  '안내데스크',
  '사무실',
  '샤워실',
  '테니스장',
  '주차장·외부',
];

export const ITEM_UNIT_PRESETS: string[] = [
  '개',
  '박스',
  '봉지',
  '통',
  '묶음',
  '장',
  '세트',
  '롤',
  '병',
  '권',
];

export const DEFAULT_WORK_LOG_PHRASES: Record<WorkLogTeamId, string[]> = {
  cleaning_m: [
    '1층 복도 청소',
    '2층 복도 청소',
    '거미줄 제거',
    '계단 청소',
    '기타',
    '남자 샤워실 청소 및 점검',
    '다목적 체육관 관람석 청소',
    '다목적 체육관 바닥 물청소',
    '돔구장 관람석 정리정돈/쓰레기 수거/입구 청소',
    '돔구장 청소차 청소 및 점검',
    '돔구장 코트 청소',
    '돔구장 회전문 유리 닦기',
    '마무리',
    '마무리 및 퇴근',
    '배드민턴/탁구장 청소',
    '샤워실 물청소/바디 워시 점검',
    '선큰광장 청소',
    '선큰광장 청소용품 창고 재고정리',
    '세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
    '소변기 청소',
    '실내 계단 청소',
    '실내 남자화장실 청소 및 점검',
    '쓰레기장 분리수거',
    '야외 화장실 청소 및 점검',
    '엘리베이터 청소',
    '예초 작업 및 잡초 제거',
    '유리 닦기',
    '정수기 점검',
    '주차장 주변 정리',
    '주차장내 낙엽 청소와 배수로 점검',
    '지하 복도 청소',
    '청소 및 점검',
    '핸드 샴푸 점검',
    '현관 바닥 청소',
    '화장실 물청소',
    '화장실 청소',
    '흡연실 청소',
  ],
  cleaning_f: [
    '1층 복도 청소',
    '2층 복도 청소',
    '거미줄 제거',
    '계단 청소',
    '기타',
    '다목적 체육관 관람석 청소',
    '다목적 체육관 바닥 물청소',
    '돔구장 관람석 정리정돈/쓰레기 수거/입구 청소',
    '돔구장 회전문 유리 닦기',
    '마무리',
    '마무리 및 퇴근',
    '배드민턴/탁구장 청소',
    '사무실·안내데스크 주변 정리 및 쓰레기 수거',
    '샤워실 물청소/바디 워시 점검',
    '선큰광장 청소',
    '선큰광장 청소용품 창고 재고정리',
    '세면대/거울/변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
    '실내 계단 청소',
    '실내 여자화장실 청소 및 점검',
    '쓰레기장 분리수거',
    '야외 여자화장실 청소 및 점검',
    '여자 샤워실·탈의실 청소 및 점검',
    '엘리베이터 청소',
    '유리 닦기',
    '정수기 점검',
    '지하 복도 청소',
    '청소 및 점검',
    '핸드 샴푸 점검',
    '현관 바닥 청소',
    '화장실 물청소',
    '화장실 청소',
  ],
  facility: [
    '개관 준비 및 전체 시설물 순찰 점검',
    '기계실·보일러·공조기 가동 상태 점검',
    '급수·배수 및 화장실 설비 누수 점검',
    '기타',
    '냉·난방기 온도 및 환기 설비 점검',
    '다목적체육관·배드민턴장·탁구장 시설 점검',
    '시설 보수 및 민원 조치',
    '테니스 돔구장 시설물 및 출입문 점검',
    '폐관 순찰·소등·출입문 시건 및 보안경비 설정',
  ],
  electric: [
    '기타',
    '비상발전기·UPS 및 소방 수신반 상태 점검',
    '실내·외 조명 및 돔구장 투광등 점등 점검',
    '안내방송·음향장비 및 전광판 작동 점검',
    '야간 소등 및 전력 차단 상태 최종 점검',
    '전기 고장 수리 및 전구·안정기 교체',
    '전기실 수배전반 전압·전류 및 이상 유무 점검',
    '콘센트·차단기 및 전기설비 안전 점검',
  ],
  desk: [
    '강습·대관 출입 확인 및 민원 응대',
    '개관 준비·발권기(키오스크) 및 결제 단말기 점검',
    '교대 인수인계 및 안내데스크 마감 정리',
    '기타',
    '일일 수입금 정산 및 발권 마감 확인',
    '일일입장 코트 배정 및 이용객 안내',
    '전화 문의 응대 및 분실물·민원 접수 처리',
    '테니스장 안내방송 및 이용 수칙 안내',
  ],
  general: [
    '근로장학생·강사 출결 및 운영 지원',
    '기타',
    '물품·비품 수불 및 창고 재고 확인',
    '민원 접수 내용 확인 및 유관부서 협조',
    '시설 대관·행사 일정 확인 및 현장 지원',
    '일일 업무 마감 및 특이사항 정리',
    '일일 운영 현황 확인 및 행정 업무 처리',
  ],
};

/**
 * 매월 마지막주 수요일 (가정의 날) 판별
 * - 수요일(getDay() === 3)이면서 7일을 더했을 때 다음 달로 넘어가면 그 달의 마지막 수요일
 */
export function isLastWednesdayOfMonth(isoDate: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]); // 1..12
  const day = Number(m[3]);
  const dt = new Date(year, month - 1, day);
  if (dt.getDay() !== 3) return false;
  const daysInMonth = new Date(year, month, 0).getDate();
  return day + 7 > daysInMonth;
}

export function getKoreanDayOfWeek(isoDate: string): {
  dow: number; // 0=일 .. 6=토
  label: string;
} {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return { dow: 1, label: '월' };
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const labels = ['일', '월', '화', '수', '목', '금', '토'];
  return { dow: dt.getDay(), label: labels[dt.getDay()] ?? '' };
}

export const STANDARD_HOUR_SLOTS: Array<{
  id: string;
  timeLabel: string;
  isMealRow?: boolean;
  defaultMealText?: string;
}> = [
  { id: 'slot_06', timeLabel: '6  ~  7' },
  { id: 'slot_07', timeLabel: '7  ~  8' },
  { id: 'slot_08', timeLabel: '8  ~  9' },
  { id: 'slot_09', timeLabel: '9  ~  10' },
  { id: 'slot_10', timeLabel: '10  ~  11' },
  { id: 'slot_11', timeLabel: '11  ~  12' },
  { id: 'slot_12', timeLabel: '12  ~  13', isMealRow: true, defaultMealText: '점심 시간' },
  { id: 'slot_13', timeLabel: '13  ~  14' },
  { id: 'slot_14', timeLabel: '14  ~  15' },
  { id: 'slot_15', timeLabel: '15  ~  16' },
  { id: 'slot_16', timeLabel: '16  ~  17' },
  { id: 'slot_17', timeLabel: '17  ~  18' },
  { id: 'slot_18', timeLabel: '18  ~  19', isMealRow: true, defaultMealText: '저녁 시간' },
  { id: 'slot_19', timeLabel: '19  ~  20' },
  { id: 'slot_20', timeLabel: '20  ~  21' },
  { id: 'slot_21', timeLabel: '21  ~  22' },
];

/**
 * Ensures 12~13 점심 시간 & 18~19 저녁 시간 are ALWAYS visible in every work log.
 */
export function ensureMealRows(rows: WorkLogRow[]): WorkLogRow[] {
  const next = rows.map((r) => ({ ...r, workers: [...(r.workers ?? [])] }));
  const lunchIdx = next.findIndex(
    (r) => r.id === 'slot_12' || /^12\s*[~-]\s*13$/.test(r.timeLabel.trim())
  );
  if (lunchIdx >= 0) {
    next[lunchIdx].isMealRow = true;
    if (!next[lunchIdx].content.trim()) {
      next[lunchIdx].content = '점심 시간';
    }
  } else {
    next.push({
      id: 'slot_12',
      timeLabel: '12  ~  13',
      content: '점심 시간',
      workers: [],
      isMealRow: true,
    });
  }

  const dinnerIdx = next.findIndex(
    (r) => r.id === 'slot_18' || /^18\s*[~-]\s*19$/.test(r.timeLabel.trim())
  );
  if (dinnerIdx >= 0) {
    next[dinnerIdx].isMealRow = true;
    if (!next[dinnerIdx].content.trim()) {
      next[dinnerIdx].content = '저녁 시간';
    }
  } else {
    next.push({
      id: 'slot_18',
      timeLabel: '18  ~  19',
      content: '저녁 시간',
      workers: [],
      isMealRow: true,
    });
  }

  return next;
}

export function createEmptyWorkLogRows(isoDate: string): WorkLogRow[] {
  const { dow } = getKoreanDayOfWeek(isoDate);
  return STANDARD_HOUR_SLOTS.map((slot) => {
    let timeLabel = slot.timeLabel;
    // 토요일 시차 근무 라벨 반영 (첨부 11/28 양식 참조)
    if (dow === 6 && slot.id === 'slot_08') {
      timeLabel = '8:30  ~  9';
    }
    return {
      id: slot.id,
      timeLabel,
      content: slot.isMealRow ? slot.defaultMealText ?? '' : '',
      workers: [],
      isMealRow: Boolean(slot.isMealRow),
    };
  });
}

function getWorkingNames(
  cell: DaySchedule['duty'] | undefined
): string[] {
  if (!cell) return [];
  return cell.entries
    .filter((e) => !e.note || e.note.includes('당직') || e.note.includes('시차'))
    .map((e) => e.name);
}

/**
 * 요일별(월 / 화~금 / 토 / 일) + 가정의 날(매월 마지막주 수요일) 자동 반영 루틴 생성
 * - 가정의 날: 오전·정상 근무자 1시간 조기 퇴근, 오후 근무자 1시간 지연 출근
 * - 점심 시간(12~13)과 저녁 시간(18~19)은 항상 표시 유지
 */
export function buildRoutineRowsForDate(
  isoDate: string,
  teamId: WorkLogTeamId,
  daySchedule?: DaySchedule
): WorkLogRow[] {
  const { dow } = getKoreanDayOfWeek(isoDate);
  const familyDay = isLastWednesdayOfMonth(isoDate);
  const rows = createEmptyWorkLogRows(isoDate);

  const byId = new Map<string, WorkLogRow>();
  rows.forEach((r) => byId.set(r.id, r));

  const setRow = (
    id: string,
    content: string,
    workers: string[],
    customTimeLabel?: string
  ) => {
    const row = byId.get(id);
    if (!row) return;
    if (customTimeLabel) row.timeLabel = customTimeLabel;
    row.content = content;
    row.workers = Array.from(new Set(workers.filter(Boolean)));
  };

  // 근무표 기반 직군별 출근자 추출
  const cleanAm = getWorkingNames(daySchedule?.cleaningStaggeredAm);
  const cleanPm = getWorkingNames(daySchedule?.cleaningStaggeredPm);
  const cleanReg = getWorkingNames(daySchedule?.cleaningRegular);
  const facilityDuty = getWorkingNames(daySchedule?.duty);
  const facilityReg = getWorkingNames(daySchedule?.facilityRegular);
  const deskAm = getWorkingNames(daySchedule?.deskStaggeredAm);
  const deskPm = getWorkingNames(daySchedule?.deskStaggeredPm);
  const deskReg = getWorkingNames(daySchedule?.deskRegular);

  if (teamId === 'cleaning_m') {
    const amWorkers = cleanAm.length > 0 ? cleanAm : cleanReg.slice(0, 1);
    const pmWorkers =
      cleanPm.length > 0
        ? cleanPm
        : cleanReg.length > 1
        ? cleanReg.slice(1, 2)
        : cleanReg.slice(0, 1);
    const soloWorkers =
      amWorkers.length > 0
        ? amWorkers
        : pmWorkers.length > 0
        ? pmWorkers
        : cleanReg;
    const bothWorkers = Array.from(new Set([...amWorkers, ...pmWorkers]));

    if (dow === 1) {
      // 월요일 (09:00 ~ 19:00, 첨부 11/23 양식)
      setRow(
        'slot_09',
        '야외 화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        soloWorkers
      );
      setRow(
        'slot_10',
        '돔구장 코트 청소\n돔구장 관람석 정리정돈/쓰레기 수거/입구 청소',
        soloWorkers
      );
      setRow(
        'slot_11',
        '야외 화장실 청소 및 점검\n실내 남자화장실 청소 및 점검',
        soloWorkers
      );
      setRow('slot_12', '점심 시간', []);
      setRow('slot_13', '실내 남자화장실 청소 및 점검', soloWorkers);
      setRow(
        'slot_14',
        '실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        soloWorkers
      );
      setRow(
        'slot_15',
        '남자 샤워실 청소 및 점검\n샤워실 물청소/바디 워시 점검',
        soloWorkers
      );
      setRow(
        'slot_16',
        '돔구장 관람석 정리정돈/쓰레기 수거/입구 청소',
        soloWorkers
      );
      setRow(
        'slot_17',
        '야외 화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        soloWorkers
      );
      setRow('slot_18', '저녁 시간 · 마무리 및 퇴근', soloWorkers);
    } else if (dow === 6) {
      // 토요일 (시차 8:30~9 / 11~20:30, 첨부 11/28 양식)
      setRow('slot_08', '', [], '8:30  ~  9');
      setRow(
        'slot_11',
        '돔구장 관람석 정리정돈/쓰레기 수거/입구 청소\n야외 화장실 청소 및 점검',
        soloWorkers
      );
      setRow('slot_12', '점심 시간', []);
      setRow(
        'slot_13',
        '실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        soloWorkers
      );
      setRow(
        'slot_14',
        '돔구장 관람석 정리정돈/쓰레기 수거/입구 청소\n야외 화장실 청소 및 점검',
        soloWorkers
      );
      setRow(
        'slot_15',
        '실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        soloWorkers
      );
      setRow(
        'slot_16',
        '돔구장 관람석 정리정돈/쓰레기 수거/입구 청소\n야외 화장실 청소 및 점검',
        soloWorkers
      );
      setRow(
        'slot_17',
        '실내 남자화장실 청소 및 점검\n쓰레기장 분리수거',
        soloWorkers
      );
      setRow(
        'slot_18',
        '저녁 시간 (교대)\n돔구장 코트 청소\n돔구장 관람석 정리정돈/쓰레기 수거/입구 청소',
        soloWorkers
      );
      setRow(
        'slot_19',
        '야외 화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        soloWorkers
      );
      setRow('slot_20', '퇴근', soloWorkers, '20:30');
    } else if (dow === 0) {
      // 일요일 (08:00 ~ 19:00, 첨부 11/29 양식)
      setRow(
        'slot_08',
        '야외 화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        soloWorkers
      );
      setRow(
        'slot_09',
        '돔구장 관람석 정리정돈/쓰레기 수거/입구 청소',
        soloWorkers
      );
      setRow(
        'slot_10',
        '실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        soloWorkers
      );
      setRow(
        'slot_11',
        '돔구장 코트 청소\n돔구장 관람석 정리정돈/쓰레기 수거/입구 청소',
        soloWorkers
      );
      setRow('slot_12', '점심 시간', []);
      setRow(
        'slot_13',
        '실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        soloWorkers
      );
      setRow('slot_14', '야외 화장실 청소 및 점검', soloWorkers);
      setRow(
        'slot_15',
        '남자 샤워실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        soloWorkers
      );
      setRow(
        'slot_16',
        '야외 화장실 청소 및 점검\n돔구장 관람석 정리정돈/쓰레기 수거/입구 청소',
        soloWorkers
      );
      setRow(
        'slot_17',
        '돔구장 관람석 정리정돈/쓰레기 수거/입구 청소\n쓰레기장 분리수거',
        soloWorkers
      );
      setRow('slot_18', '저녁 시간 · 마무리 및 퇴근', soloWorkers);
    } else {
      // 화~금 평일 (07:00 ~ 22:00, 첨부 11/27 양식 + 가정의 날 자동 반영)
      setRow(
        'slot_07',
        '돔구장 관람석 정리정돈/쓰레기 수거/입구 청소',
        amWorkers
      );
      setRow('slot_08', '야외 화장실 청소 및 점검', amWorkers);
      setRow(
        'slot_09',
        '실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        amWorkers
      );
      setRow(
        'slot_10',
        '돔구장 코트 청소\n돔구장 관람석 정리정돈/쓰레기 수거/입구 청소',
        amWorkers
      );
      setRow(
        'slot_11',
        '야외 화장실 청소 및 점검\n실내 남자화장실 청소 및 점검',
        amWorkers
      );
      setRow('slot_12', '점심 시간', []);
      // 가정의 날(마지막주 수요일): 오후조 1시간 늦게 출근(14:00), 오전조 1시간 일찍 퇴근(15:00)
      setRow(
        'slot_13',
        familyDay
          ? '실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검\n(가정의 날: 오후 근무자 14:00 출근)'
          : '실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        familyDay ? amWorkers : bothWorkers
      );
      setRow(
        'slot_14',
        familyDay
          ? '남자 샤워실 청소 및 점검\n실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검\n(가정의 날: 오전 근무자 15:00 조기 퇴근)'
          : '남자 샤워실 청소 및 점검\n실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        bothWorkers
      );
      setRow(
        'slot_15',
        '주차장내 낙엽 청소와 배수로 점검',
        familyDay ? pmWorkers : bothWorkers
      );
      setRow(
        'slot_16',
        '실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        pmWorkers
      );
      setRow(
        'slot_17',
        '돔구장 코트 청소\n돔구장 관람석 정리정돈/쓰레기 수거/입구 청소',
        pmWorkers
      );
      setRow('slot_18', '저녁 시간', []);
      setRow(
        'slot_19',
        '실내 남자화장실 청소 및 점검\n세면대/거울/대소변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
        pmWorkers
      );
      setRow(
        'slot_20',
        '야외 화장실 청소 및 점검\n쓰레기장 분리수거',
        pmWorkers
      );
      setRow(
        'slot_21',
        '돔구장 관람석 정리정돈/쓰레기 수거/입구 청소\n마무리',
        pmWorkers
      );
    }
    return ensureMealRows(rows);
  }

  if (teamId === 'cleaning_f') {
    const amWorkers = cleanAm.length > 0 ? cleanAm : cleanReg;
    const pmWorkers = cleanPm.length > 0 ? cleanPm : cleanReg;
    const allWorkers = Array.from(new Set([...amWorkers, ...pmWorkers]));
    setRow(
      'slot_08',
      '실내 여자화장실 청소 및 점검\n세면대/거울/변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
      amWorkers
    );
    setRow('slot_09', '1층·2층 복도 및 로비 바닥 청소', amWorkers);
    setRow(
      'slot_10',
      '여자 샤워실·탈의실 청소 및 점검\n샤워실 물청소/바디 워시 점검',
      amWorkers
    );
    setRow('slot_11', '야외 여자화장실 청소 및 점검', amWorkers);
    setRow('slot_12', '점심 시간', []);
    setRow(
      'slot_13',
      '실내 여자화장실 청소 및 점검\n세면대/거울/변기/쓰레기 수거/핸드타올과 롤 휴지 점검',
      familyDay ? amWorkers : allWorkers
    );
    setRow(
      'slot_14',
      familyDay
        ? '다목적체육관·배드민턴·탁구장 정리 및 청소\n(가정의 날: 오전·정상 1시간 조기 퇴근)'
        : '다목적체육관·배드민턴·탁구장 정리 및 청소',
      allWorkers
    );
    setRow('slot_15', '사무실·안내데스크 주변 정리 및 쓰레기 수거', pmWorkers);
    setRow('slot_16', '실내 여자화장실 청소 및 점검', pmWorkers);
    setRow('slot_17', familyDay ? '마무리 및 정리 (정상 근무자 17:00 퇴근)' : '쓰레기장 분리수거 및 정리', pmWorkers);
    setRow('slot_18', '저녁 시간', []);
    return ensureMealRows(rows);
  }

  if (teamId === 'facility' || teamId === 'electric') {
    const regWorkers = facilityReg.length > 0 ? facilityReg : facilityDuty;
    const dutyWorkers = facilityDuty.length > 0 ? facilityDuty : facilityReg;
    const isElec = teamId === 'electric';

    setRow(
      'slot_06',
      isElec
        ? '개관 전 조명·분전반·안내방송 설비 점검'
        : '개관 준비 및 전체 시설물 순찰 점검',
      dutyWorkers
    );
    setRow(
      'slot_09',
      isElec
        ? '전기실 수배전반 전압·전류 및 이상 유무 점검'
        : '기계실·보일러·공조기 가동 상태 점검',
      regWorkers
    );
    setRow(
      'slot_10',
      isElec
        ? '실내·외 조명 및 돔구장 투광등 점등 점검'
        : '냉·난방기 온도 및 환기 설비 점검',
      regWorkers
    );
    setRow('slot_12', '점심 시간', []);
    setRow(
      'slot_14',
      isElec
        ? '비상발전기·UPS 및 소방 수신반 상태 점검'
        : '급수·배수 및 화장실 설비 누수 점검',
      regWorkers
    );
    setRow(
      'slot_16',
      isElec ? '전기설비 안전 점검 및 보수' : '시설 보수 및 민원 조치',
      regWorkers
    );
    if (familyDay) {
      setRow(
        'slot_17',
        '가정의 날 정상 근무자 조기 퇴근 (17:00) · 당직자 인수인계',
        dutyWorkers
      );
    } else {
      setRow('slot_17', '오후 시설 순찰 및 당직 인수인계', regWorkers);
    }
    setRow('slot_18', '저녁 시간', []);
    setRow(
      'slot_21',
      isElec
        ? '야간 소등 및 전력 차단 상태 최종 점검'
        : '폐관 순찰·소등·출입문 시건 및 보안경비 설정',
      dutyWorkers
    );
    return ensureMealRows(rows);
  }

  if (teamId === 'desk') {
    const amWorkers = deskAm.length > 0 ? deskAm : deskReg;
    const pmWorkers = deskPm.length > 0 ? deskPm : deskReg;
    const bothWorkers = Array.from(new Set([...amWorkers, ...pmWorkers]));

    setRow(
      'slot_06',
      '개관 준비·발권기(키오스크) 및 결제 단말기 점검',
      amWorkers
    );
    setRow('slot_09', '일일입장 코트 배정 및 이용객 안내', amWorkers);
    setRow('slot_12', '점심 시간', []);
    setRow(
      'slot_13',
      familyDay
        ? '일일입장 안내 및 민원 응대 (가정의 날: 오후 근무자 1시간 지연 출근)'
        : '교대 인수인계 및 일일입장·강습 안내',
      familyDay ? amWorkers : bothWorkers
    );
    if (familyDay) {
      setRow(
        'slot_14',
        '교대 인수인계 (가정의 날: 오전·정상 1시간 조기 퇴근)',
        bothWorkers
      );
    }
    setRow('slot_15', '전화 문의 응대 및 코트 배정 관리', pmWorkers);
    setRow('slot_18', '저녁 시간', []);
    setRow('slot_21', '일일 수입금 정산 및 발권 마감 확인', pmWorkers);
    return ensureMealRows(rows);
  }

  // general (일반)
  setRow('slot_09', '일일 운영 현황 확인 및 행정 업무 처리', []);
  setRow('slot_12', '점심 시간', []);
  if (familyDay) {
    setRow('slot_16', '일일 업무 마감 (가정의 날 정상 근무자 17:00 조기 퇴근)', []);
  } else {
    setRow('slot_17', '일일 업무 마감 및 특이사항 정리', []);
  }
  setRow('slot_18', '저녁 시간', []);
  return ensureMealRows(rows);
}

// =============================================================================
// 5 Warehouses + 95 Real Items Seeded from Uploaded `재고관리 현황표` PDFs
// =============================================================================

export const INITIAL_WAREHOUSES: WarehouseLocation[] = [
  {
    id: 'wh_sunken_general',
    name: '선큰광장 일반 물품 창고',
    description: '청소·위생용품, 휴지·핸드타올, 세제, 작업용품 보관',
    zones: [
      '입구 정면(왼쪽)',
      '입구 정면(1단)',
      '입구 정면(2단)',
      '입구 정면(3단)',
      '입구 정면(4단)',
      '입구 오른쪽(1단)',
      '입구 오른쪽(3단)',
      '입구 오른쪽(구석)',
    ],
    sortOrder: 1,
  },
  {
    id: 'wh_sunken_facility',
    name: '선큰광장 시설 자재 창고',
    description: '배관·설비·전기 보수 자재 및 시설 예비 부품 보관',
    zones: ['선반 A', '선반 B', '바닥 구역'],
    sortOrder: 2,
  },
  {
    id: 'wh_outdoor_equip',
    name: '외부 시설 장비 창고',
    description: '제설·조경·야외 정비 장비 및 공구 보관',
    zones: ['장비 구역', '선반 1단', '선반 2단'],
    sortOrder: 3,
  },
  {
    id: 'wh_indoor_2f',
    name: '실내 창고(2층)',
    description: '실내 체육관·사무·행사 지원 비품 및 소모품 보관',
    zones: ['정면 선반', '측면 선반', '비품 구역'],
    sortOrder: 4,
  },
  {
    id: 'wh_tennis_facility',
    name: '테니스장 물품 시설 창고',
    description: '테니스 돔구장·코트 관리 비품 및 시설 자재 보관',
    zones: ['코트 비품 구역', '시설 자재 선반'],
    sortOrder: 5,
  },
];

interface SeedItemRow {
  zone: string;
  areaGroup: string;
  name: string;
  unit: string;
  qty: number;
  note?: string;
  minStock?: number;
}

const SUNKEN_GENERAL_RAW_ITEMS: SeedItemRow[] = [
  // 1) 입구 정면(왼쪽) — 4종
  { areaGroup: '입구 정면', zone: '입구 정면(왼쪽)', name: '롤 휴지(토미 300점보롤)', unit: '박스', qty: 5, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(왼쪽)', name: '핸드타올(크리넥스)', unit: '박스', qty: 18, minStock: 4 },
  { areaGroup: '입구 정면', zone: '입구 정면(왼쪽)', name: '코팅 장갑(빨간색)', unit: '묶음', qty: 4, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(왼쪽)', name: '코팅 장갑(빨간색)', unit: '봉지', qty: 6, minStock: 2 },

  // 2) 입구 정면(1단) — 11종
  { areaGroup: '입구 정면', zone: '입구 정면(1단)', name: '롤 휴지(봉지 단위)', unit: '봉지', qty: 12, minStock: 3 },
  { areaGroup: '입구 정면', zone: '입구 정면(1단)', name: '정정기 청소포', unit: '박스', qty: 1, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(1단)', name: '종이컵(12온스_대)', unit: '박스', qty: 1, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(1단)', name: '물티슈', unit: '박스', qty: 1, note: '12개', minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(1단)', name: '롤 클리너(본체)', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(1단)', name: '쓰레기집게(대)', unit: '개', qty: 5, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(1단)', name: '쓰레기집게(소)', unit: '개', qty: 3, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(1단)', name: '변기솔(4각)', unit: '개', qty: 9, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(1단)', name: '변기솔(원형)', unit: '개', qty: 10, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(1단)', name: '변기 피스톤', unit: '개', qty: 5, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(1단)', name: '분무기(하트만)', unit: '개', qty: 1, minStock: 1 },

  // 3) 입구 정면(2단) — 14종
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '롤 휴지(봉지 단위)', unit: '봉지', qty: 10, minStock: 3 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '리스킨 리필용 걸레(소)', unit: '개', qty: 12, minStock: 3 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '리스킨 리필용 걸레(대)', unit: '개', qty: 15, minStock: 3 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '걸레(융 모양)', unit: '개', qty: 3, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '바닥솔(봉 없음)', unit: '개', qty: 6, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '수세미', unit: '장', qty: 6, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '철 수세미', unit: '개', qty: 4, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '종이컵 디스펜서(본체)', unit: '세트', qty: 1, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '분무기 손잡이', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '밀대 걸레(샤워실용_청색)', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '쓰레받이', unit: '개', qty: 3, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '엉덩이 방석', unit: '개', qty: 2, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '바가지', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(2단)', name: '종이컵(한모금컵)', unit: '박스', qty: 2, minStock: 1 },

  // 4) 입구 정면(3단) — 20종
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '고무장갑(노란색)', unit: '봉지', qty: 9, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '천장갑(제일숲)', unit: '개', qty: 20, minStock: 5 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '점박이 장갑', unit: '묶음', qty: 6, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '고무장갑(특대)', unit: '박스', qty: 35, note: '박스당 10개', minStock: 5 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '마포걸레(교체용)', unit: '개', qty: 10, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '우의 상하', unit: '개', qty: 9, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '리스킨 리필용 걸레(파란색)', unit: '개', qty: 7, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '리스킨 리필용 걸레(자주색)', unit: '개', qty: 15, minStock: 3 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '휴대용 손걸레(파란색)', unit: '장', qty: 25, minStock: 5 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '마스크(비말 차단용)', unit: '박스', qty: 2, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '마스크(2D 새부리형)', unit: '박스', qty: 1, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '마스크(KF94)', unit: '박스', qty: 3, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '샤워실 세제통', unit: '개', qty: 3, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '스퀴지(양면 닦는 용도)', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '롤 클리너 테이프', unit: '세트', qty: 4, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '위생 롤백(35x45)', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '위생 롤백(40x50)', unit: '개', qty: 2, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '토시', unit: '개', qty: 6, minStock: 2 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '바닥 클리너 세제', unit: '개', qty: 2, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(3단)', name: '매직 블럭(대/중)', unit: '박스', qty: 1, note: '각각 1박스', minStock: 1 },

  // 5) 입구 정면(4단) — 4종
  { areaGroup: '입구 정면', zone: '입구 정면(4단)', name: '가루세제(세탁용)', unit: '봉지', qty: 4, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(4단)', name: '모자(망)', unit: '개', qty: 5, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(4단)', name: '모자(볏짚)', unit: '개', qty: 6, minStock: 1 },
  { areaGroup: '입구 정면', zone: '입구 정면(4단)', name: '방향제(소변기용)', unit: '박스', qty: 3, note: '박스당 10개', minStock: 1 },

  // 6) 입구 오른쪽(1단) — 18종
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '락퐁(대)', unit: '통', qty: 1, note: '1/2', minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '락퐁(중)', unit: '통', qty: 3, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '락퐁(소)', unit: '통', qty: 3, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '락스(대)', unit: '통', qty: 1, note: '1/3', minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '락스(소)', unit: '통', qty: 13, minStock: 3 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '바디워시(리필용)', unit: '통', qty: 8, minStock: 2 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '손비누(리필용)', unit: '통', qty: 4, minStock: 2 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '유리 세정제', unit: '통', qty: 1, note: '1/2', minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '먼지흡입 제거용(마포 처리제)', unit: '통', qty: 1, note: '1/5', minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '요석 제거제', unit: '통', qty: 1, note: '1/2', minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '빨래 물세제', unit: '통', qty: 1, note: '1/3', minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '청소차 전용세제', unit: '통', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '바닥 세정제(원목)', unit: '통', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '다목적일상관리 세정제', unit: '통', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '왁스', unit: '통', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '바닥 왁스 박리제', unit: '통', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '조리개', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(1단)', name: '휴지통 받침대(바퀴 부착)', unit: '개', qty: 1, minStock: 1 },

  // 7) 입구 오른쪽(3단) — 16종
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '쓰레기 봉투(75L)', unit: '묶음', qty: 8, minStock: 2 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '폐기물 마포', unit: '장', qty: 6, minStock: 2 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '커피(블랙)', unit: '박스', qty: 4, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '짤순이 본체', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '짤순이 배수관', unit: '개', qty: 2, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '진공 청소기 필터(CV-1200)', unit: '장', qty: 10, minStock: 2 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '대형 청소기(수세미 원형모양_스펀지)', unit: '개', qty: 10, minStock: 2 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '주방세제', unit: '통', qty: 5, minStock: 2 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '우의 하의', unit: '개', qty: 5, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '우의 상의', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '세탁비누', unit: '개', qty: 30, minStock: 5 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '종이컵(대)', unit: '박스', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '청소기 부품(청소기 호스 및 기타)', unit: '박스', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '원피스 작업복', unit: '박스', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '드라이기 받침대', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(3단)', name: '휴지 케이스', unit: '개', qty: 2, minStock: 1 },

  // 8) 입구 오른쪽(구석) — 8종
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(구석)', name: '대걸레 본체', unit: '개', qty: 7, minStock: 2 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(구석)', name: '리스킨대', unit: '개', qty: 10, minStock: 2 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(구석)', name: '바닥솔(대)', unit: '개', qty: 3, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(구석)', name: '바닥솔(중)', unit: '개', qty: 5, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(구석)', name: '빗자루', unit: '개', qty: 2, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(구석)', name: '깔꾸리', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(구석)', name: '바게스', unit: '개', qty: 1, minStock: 1 },
  { areaGroup: '입구 오른쪽', zone: '입구 오른쪽(구석)', name: '리스킨천 고정판', unit: '개', qty: 15, minStock: 3 },
];

export const INITIAL_WAREHOUSE_CATALOG: WarehouseCatalogPayload = {
  warehouses: INITIAL_WAREHOUSES,
  items: SUNKEN_GENERAL_RAW_ITEMS.map((row, idx): WarehouseItem => ({
    id: `item_sg_${String(idx + 1).padStart(3, '0')}`,
    warehouseId: 'wh_sunken_general',
    areaGroup: row.areaGroup,
    zone: row.zone,
    name: row.name,
    unit: row.unit,
    baseMonth: '2026-01',
    baseQty: row.qty,
    minStock: row.minStock ?? 1,
    note: row.note ?? '',
    sortOrder: idx + 1,
    active: true,
  })),
};

export interface ComputedItemStock {
  item: WarehouseItem;
  carryOver: number;
  monthIn: number;
  monthOut: number;
  monthAdjust: number;
  monthEndStock: number;
  currentStock: number;
  status: '정상' | '부족' | '품절';
}

/**
 * 수량 중심 월별 수불 집계 (이월량 · 입고량 · 출고량 · 조정량 · 월말재고 · 실시간 현재고)
 */
export function computeWarehouseStocks(
  items: WarehouseItem[],
  txns: WarehouseTxnRecord[],
  targetMonth: string
): Map<string, ComputedItemStock> {
  const activeTxns = txns.filter((t) => !t.cancelled);
  const byItem = new Map<string, WarehouseTxnRecord[]>();
  for (const t of activeTxns) {
    const arr = byItem.get(t.itemId);
    if (arr) {
      arr.push(t);
    } else {
      byItem.set(t.itemId, [t]);
    }
  }

  const result = new Map<string, ComputedItemStock>();
  for (const item of items) {
    const itemTxns = byItem.get(item.id) ?? [];
    let priorDelta = 0;
    let monthIn = 0;
    let monthOut = 0;
    let monthAdjust = 0;
    let totalDelta = 0;

    for (const t of itemTxns) {
      const signed =
        t.type === 'in' ? t.qty : t.type === 'out' ? -t.qty : t.qty;
      totalDelta += signed;
      if (t.month < targetMonth) {
        priorDelta += signed;
      } else if (t.month === targetMonth) {
        if (t.type === 'in') monthIn += t.qty;
        else if (t.type === 'out') monthOut += t.qty;
        else monthAdjust += t.qty;
      }
    }

    const carryOver = Math.max(0, item.baseQty + priorDelta);
    const monthEndStock = Math.max(
      0,
      carryOver + monthIn - monthOut + monthAdjust
    );
    const currentStock = Math.max(0, item.baseQty + totalDelta);
    const status: ComputedItemStock['status'] =
      currentStock <= 0
        ? '품절'
        : currentStock <= Math.max(1, item.minStock)
        ? '부족'
        : '정상';

    result.set(item.id, {
      item,
      carryOver,
      monthIn,
      monthOut,
      monthAdjust,
      monthEndStock,
      currentStock,
      status,
    });
  }

  return result;
}
