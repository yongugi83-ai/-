import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  PilotChecklistRecord,
  PilotChecklistStepId,
  PilotFeedbackCategory,
  PilotFeedbackRecord,
  PilotFeedbackStatus,
  PilotSettingsPayload,
  PortalSection,
} from '../types/portal';
import { markLocallyCreatedAlertId } from './alarmSync';

export const DEFAULT_PILOT_SETTINGS: PilotSettingsPayload = {
  enabled: true,
  periodLabel: '정식 오픈 전 시범운영',
  bannerMessage:
    '전 직원 시범운영 기간입니다. 사용 중 불편·오류를 오른쪽 위 제보 버튼으로 바로 알려주세요.',
};

export function normalizePilotSettings(
  raw?: Partial<PilotSettingsPayload> | null
): PilotSettingsPayload {
  return {
    enabled:
      typeof raw?.enabled === 'boolean'
        ? raw.enabled
        : DEFAULT_PILOT_SETTINGS.enabled,
    periodLabel:
      (raw?.periodLabel ?? '').trim().slice(0, 40) ||
      DEFAULT_PILOT_SETTINGS.periodLabel,
    bannerMessage:
      (raw?.bannerMessage ?? '').trim().slice(0, 160) ||
      DEFAULT_PILOT_SETTINGS.bannerMessage,
  };
}

export interface PilotChecklistStepMeta {
  id: PilotChecklistStepId;
  order: number;
  title: string;
  description: string;
  actionLabel: string;
  targetTab?: PortalSection;
  actionType?: 'open_pin' | 'open_feedback' | 'navigate';
}

export const PILOT_CHECKLIST_STEPS: readonly PilotChecklistStepMeta[] = [
  {
    id: 'pin_check',
    order: 1,
    title: '비밀번호 확인 · 변경해 보기',
    description:
      '초기 비밀번호(0000)에서 나만의 비밀번호로 바꾸거나 로그인 상태를 확인합니다.',
    actionLabel: '비밀번호 변경 열기',
    actionType: 'open_pin',
  },
  {
    id: 'today_schedule',
    order: 2,
    title: '오늘 근무 · 월간 근무표 확인하기',
    description:
      '본인 이름과 근무 배정, 상단 공지사항이 화면에 잘 보이는지 확인합니다.',
    actionLabel: '일일 근무 현황 열기',
    targetTab: 'today',
    actionType: 'navigate',
  },
  {
    id: 'work_log',
    order: 3,
    title: '일일 업무일지 눌러보기',
    description:
      '본인 소속 팀 탭이 열리고 상용구 버튼과 입력 화면이 편한지 확인합니다.',
    actionLabel: '일일 업무일지 열기',
    targetTab: 'daily_work_log',
    actionType: 'navigate',
  },
  {
    id: 'training_view',
    order: 4,
    title: '필수 교육 · 수료증 화면 보기',
    description:
      '본인의 필수 교육 이수 현황과 수료증 제출 버튼이 잘 보이는지 확인합니다.',
    actionLabel: '필수 교육 현황 열기',
    targetTab: 'training_status',
    actionType: 'navigate',
  },
  {
    id: 'feedback_done',
    order: 5,
    title: '개선 의견 보내기 (또는 "이상 없음" 확인)',
    description:
      '불편한 점을 짧게 남기거나, 문제가 없다면 "이상 없음 · 잘 됩니다"로 제출합니다.',
    actionLabel: '의견 보내기',
    actionType: 'open_feedback',
  },
] as const;

export const ALLOWED_PILOT_STEP_IDS: readonly PilotChecklistStepId[] =
  PILOT_CHECKLIST_STEPS.map((s) => s.id);

export const PILOT_CATEGORY_META: Record<
  PilotFeedbackCategory,
  { label: string; shortLabel: string; hint: string }
> = {
  bug: {
    label: '오류 · 안됨',
    shortLabel: '오류',
    hint: '버튼이 안 눌리거나 에러·데이터 이상이 있을 때',
  },
  ui: {
    label: '화면 · 글자 불편',
    shortLabel: '화면 불편',
    hint: '글자가 작거나 모바일 화면이 잘릴 때',
  },
  feature: {
    label: '기능 추가 · 개선',
    shortLabel: '기능 개선',
    hint: '이런 버튼이나 기능이 있으면 더 편할 것 같을 때',
  },
  ok: {
    label: '이상 없음 · 잘 됩니다',
    shortLabel: '이상 없음',
    hint: '테스트해 보니 문제 없이 잘 동작할 때',
  },
};

export const PILOT_STATUS_META: Record<
  PilotFeedbackStatus,
  { label: string; toneClass: string }
> = {
  open: {
    label: '접수됨',
    toneClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  reviewing: {
    label: '검토·수정중',
    toneClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  resolved: {
    label: '반영 완료',
    toneClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  wontfix: {
    label: '보류·안내',
    toneClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

function formatTimestampText(ts: unknown): string | undefined {
  if (
    ts &&
    typeof ts === 'object' &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    const d = (ts as { toDate: () => Date }).toDate();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(
      2,
      '0'
    )}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return undefined;
}

export function getTodayIsoLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}`;
}

export function generatePilotFeedbackId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `fb_${Date.now().toString(36)}_${rand}`;
}

export function subscribePilotFeedback(
  onData: (items: PilotFeedbackRecord[]) => void
): Unsubscribe {
  const colRef = collection(db, 'pilot_feedback');
  const q = query(colRef, where('date', '>=', '2020-01-01'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => {
        const data = d.data();
        const tsObj = data.createdAt as { toMillis?: () => number } | undefined;
        const createdMs =
          tsObj && typeof tsObj.toMillis === 'function' ? tsObj.toMillis() : 0;

        const rec: PilotFeedbackRecord = {
          feedbackId: String(data.feedbackId ?? d.id),
          category: (data.category as PilotFeedbackCategory) ?? 'feature',
          menuId: String(data.menuId ?? 'today'),
          menuLabel: String(data.menuLabel ?? '포털 전체'),
          deviceType: data.deviceType === 'mobile' ? 'mobile' : 'desktop',
          content: String(data.content ?? ''),
          photoDataUrl: String(data.photoDataUrl ?? ''),
          authorName: String(data.authorName ?? '직원'),
          authorStaffId: String(data.authorStaffId ?? 'admin'),
          date: String(data.date ?? ''),
          status: (data.status as PilotFeedbackStatus) ?? 'open',
          adminReply: String(data.adminReply ?? ''),
          handledBy: String(data.handledBy ?? ''),
          createdAtText: formatTimestampText(data.createdAt),
          updatedAtText: formatTimestampText(data.updatedAt),
        };
        return { rec, createdMs };
      });

      items.sort((a, b) => {
        if (b.rec.date !== a.rec.date) return b.rec.date.localeCompare(a.rec.date);
        return b.createdMs - a.createdMs;
      });

      onData(items.map((x) => x.rec));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'pilot_feedback');
    }
  );
}

export async function createPilotFeedback(input: {
  category: PilotFeedbackCategory;
  menuId: string;
  menuLabel: string;
  deviceType: 'mobile' | 'desktop';
  content: string;
  photoDataUrl?: string;
  authorName: string;
  authorStaffId: string;
  date?: string;
}): Promise<string> {
  const feedbackId = generatePilotFeedbackId();
  const path = `pilot_feedback/${feedbackId}`;
  const cleanContent = input.content.trim().slice(0, 1200);
  if (!cleanContent) {
    throw new Error('의견 내용을 입력해 주세요.');
  }

  const cleanPhoto = (input.photoDataUrl ?? '').trim().slice(0, 220000);
  const safeDate =
    input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
      ? input.date
      : getTodayIsoLocal();
  const safeStaffId =
    input.authorStaffId === 'admin' ||
    /^staff_[a-f0-9]{4,80}$/.test(input.authorStaffId)
      ? input.authorStaffId
      : 'admin';

  try {
    markLocallyCreatedAlertId(feedbackId);
    await setDoc(doc(db, 'pilot_feedback', feedbackId), {
      feedbackId,
      category: input.category,
      menuId: input.menuId.trim().slice(0, 40) || 'today',
      menuLabel: input.menuLabel.trim().slice(0, 60) || '포털 전체',
      deviceType: input.deviceType === 'mobile' ? 'mobile' : 'desktop',
      content: cleanContent,
      photoDataUrl: cleanPhoto,
      authorName: input.authorName.trim().slice(0, 40) || '직원',
      authorStaffId: safeStaffId,
      date: safeDate,
      status: 'open',
      adminReply: '',
      handledBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return feedbackId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
}

export async function updatePilotFeedbackByAdmin(
  feedbackId: string,
  updates: {
    status: PilotFeedbackStatus;
    adminReply: string;
    handledBy: string;
  }
): Promise<void> {
  const path = `pilot_feedback/${feedbackId}`;
  try {
    await updateDoc(doc(db, 'pilot_feedback', feedbackId), {
      status: updates.status,
      adminReply: updates.adminReply.trim().slice(0, 800),
      handledBy: updates.handledBy.trim().slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function deletePilotFeedbackByAdmin(
  feedbackId: string
): Promise<void> {
  const path = `pilot_feedback/${feedbackId}`;
  try {
    await deleteDoc(doc(db, 'pilot_feedback', feedbackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export function subscribeMyPilotChecklist(
  staffId: string | null,
  onData: (record: PilotChecklistRecord | null, existsInDb: boolean) => void
): Unsubscribe {
  if (!staffId || !/^staff_[a-f0-9]{4,80}$/.test(staffId)) {
    onData(null, false);
    return () => {};
  }
  const path = `pilot_checklists/${staffId}`;
  return onSnapshot(
    doc(db, 'pilot_checklists', staffId),
    (snap) => {
      if (!snap.exists()) {
        onData(null, false);
        return;
      }
      const data = snap.data();
      const rawSteps = Array.isArray(data.completedSteps)
        ? (data.completedSteps as unknown[])
            .map((s) => String(s))
            .filter((s): s is PilotChecklistStepId =>
              (ALLOWED_PILOT_STEP_IDS as readonly string[]).includes(s)
            )
        : [];
      const dedupSteps = Array.from(new Set(rawSteps)).slice(0, 5);
      onData(
        {
          staffId: String(data.staffId ?? snap.id),
          staffName: String(data.staffName ?? ''),
          completedSteps: dedupSteps,
          completedCount: dedupSteps.length,
          allCompleted: dedupSteps.length >= 5,
          lastUpdatedDate: String(data.lastUpdatedDate ?? ''),
          updatedAtText: formatTimestampText(data.updatedAt),
        },
        true
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeAllPilotChecklists(
  isMainAdmin: boolean,
  onData: (records: PilotChecklistRecord[]) => void
): Unsubscribe {
  if (!isMainAdmin) {
    onData([]);
    return () => {};
  }
  const colRef = collection(db, 'pilot_checklists');
  return onSnapshot(
    colRef,
    (snapshot) => {
      const list: PilotChecklistRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rawSteps = Array.isArray(data.completedSteps)
          ? (data.completedSteps as unknown[])
              .map((s) => String(s))
              .filter((s): s is PilotChecklistStepId =>
                (ALLOWED_PILOT_STEP_IDS as readonly string[]).includes(s)
              )
          : [];
        const dedupSteps = Array.from(new Set(rawSteps)).slice(0, 5);
        return {
          staffId: String(data.staffId ?? d.id),
          staffName: String(data.staffName ?? ''),
          completedSteps: dedupSteps,
          completedCount: dedupSteps.length,
          allCompleted: dedupSteps.length >= 5,
          lastUpdatedDate: String(data.lastUpdatedDate ?? ''),
          updatedAtText: formatTimestampText(data.updatedAt),
        };
      });

      list.sort((a, b) => {
        if (b.completedCount !== a.completedCount) {
          return b.completedCount - a.completedCount;
        }
        return a.staffName.localeCompare(b.staffName, 'ko');
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'pilot_checklists');
    }
  );
}

export async function saveMyPilotChecklist(
  staffId: string,
  staffName: string,
  completedSteps: PilotChecklistStepId[],
  alreadyExistsInDb: boolean
): Promise<void> {
  if (!/^staff_[a-f0-9]{4,80}$/.test(staffId)) return;
  const path = `pilot_checklists/${staffId}`;
  const cleanSteps = Array.from(
    new Set(
      completedSteps.filter((s): s is PilotChecklistStepId =>
        (ALLOWED_PILOT_STEP_IDS as readonly string[]).includes(s)
      )
    )
  ).slice(0, 5);

  const payloadBase = {
    staffName: staffName.trim().slice(0, 40) || '직원',
    completedSteps: cleanSteps,
    completedCount: cleanSteps.length,
    allCompleted: cleanSteps.length >= 5,
    lastUpdatedDate: getTodayIsoLocal(),
    updatedAt: serverTimestamp(),
  };

  try {
    const docRef = doc(db, 'pilot_checklists', staffId);
    if (alreadyExistsInDb) {
      await updateDoc(docRef, payloadBase);
    } else {
      await setDoc(docRef, {
        staffId,
        ...payloadBase,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      alreadyExistsInDb ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export function downloadPilotFeedbackCsv(items: PilotFeedbackRecord[]): void {
  const header = [
    '접수일',
    '접수시각',
    '처리상태',
    '유형',
    '해당 메뉴',
    '기기',
    '작성자',
    '제보 내용',
    '관리자 답변',
    '처리자',
    '사진첨부여부',
  ];
  const rows = items.map((item) => [
    item.date,
    item.createdAtText ?? '',
    PILOT_STATUS_META[item.status]?.label ?? item.status,
    PILOT_CATEGORY_META[item.category]?.label ?? item.category,
    item.menuLabel,
    item.deviceType === 'mobile' ? '모바일' : 'PC',
    item.authorName,
    item.content,
    item.adminReply,
    item.handledBy,
    item.photoDataUrl ? '있음' : '없음',
  ]);
  const csv = [header, ...rows]
    .map((cols) =>
      cols
        .map((c) => `"${String(c ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`)
        .join(',')
    )
    .join('\n');

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `광주시_시민체육센터_시범운영_의견목록_${getTodayIsoLocal()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
