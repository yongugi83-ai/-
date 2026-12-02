import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CommunityCategory,
  CommunityComment,
  CommunityPostRecord,
  CommunityPostStatus,
  CommunityPriority,
  LostFoundSettingsPayload,
  LostItemPrivateRecord,
  LostItemRecord,
  LostItemStatus,
} from '../types/portal';
import { markLocallyCreatedAlertId } from './alarmSync';

export const COMMUNITY_TEAM_OPTIONS = [
  '전체',
  '미화(남)',
  '미화(여)',
  '시설',
  '전기',
  '안내 데스크',
  '일반',
] as const;

export const LOST_ITEM_LOCATIONS = [
  '테니스장',
  '배드민턴장',
  '탁구장',
  '다목적 체육관',
  '남자 샤워실',
  '여자 샤워실',
  '남자 화장실',
  '여자 화장실',
  '야외 화장실',
  '주차장',
  '기타',
] as const;

export const DEFAULT_LOST_FOUND_SETTINGS: LostFoundSettingsPayload = {
  contactPhone: '031-769-1030',
  retentionDays: 30,
  retentionLabel: '1개월 (30일)',
  pickupLocation: '1층 안내데스크',
  pickupGuide:
    '본인 확인(신분증 지참 또는 물품 특징 확인) 후 안내데스크에서 수령하실 수 있습니다.',
  disposalNotice:
    '보관 기간 경과 시 관련 규정에 따라 폐기 또는 관련기관으로 이관될 수 있습니다.',
  returnedVisibleDays: 7,
};

export const LOST_FOUND_LEGAL_WARNING =
  '본인의 분실물이 아님에도 거짓으로 수령하거나 타인의 유실물을 임의로 소지·처분할 경우, 형법 제347조(사기죄: 10년 이하의 징역 또는 2천만 원 이하의 벌금) 및 형법 제360조(점유이탈물횡령죄: 1년 이하의 징역이나 300만 원 이하의 벌금 또는 과료)에 따라 법적 책임을 질 수 있습니다.';

export function normalizeLostFoundSettings(
  raw?: Partial<LostFoundSettingsPayload> | null
): LostFoundSettingsPayload {
  const daysNum = Number(raw?.retentionDays);
  const retentionDays =
    Number.isFinite(daysNum) && daysNum >= 1 && daysNum <= 365
      ? Math.trunc(daysNum)
      : DEFAULT_LOST_FOUND_SETTINGS.retentionDays;
  const retVisNum = Number(raw?.returnedVisibleDays);
  const returnedVisibleDays =
    Number.isFinite(retVisNum) && retVisNum >= 0 && retVisNum <= 90
      ? Math.trunc(retVisNum)
      : DEFAULT_LOST_FOUND_SETTINGS.returnedVisibleDays;

  const rawDisposal = (raw?.disposalNotice ?? '').trim().slice(0, 300);
  const normalizedDisposal = rawDisposal
    ? rawDisposal.replace('관할 경찰서로 이관', '관련기관으로 이관')
    : DEFAULT_LOST_FOUND_SETTINGS.disposalNotice;

  return {
    contactPhone:
      (raw?.contactPhone ?? '').trim().slice(0, 30) ||
      DEFAULT_LOST_FOUND_SETTINGS.contactPhone,
    retentionDays,
    retentionLabel:
      (raw?.retentionLabel ?? '').trim().slice(0, 40) ||
      formatRetentionLabel(retentionDays),
    pickupLocation:
      (raw?.pickupLocation ?? '').trim().slice(0, 60) ||
      DEFAULT_LOST_FOUND_SETTINGS.pickupLocation,
    pickupGuide:
      (raw?.pickupGuide ?? '').trim().slice(0, 300) ||
      DEFAULT_LOST_FOUND_SETTINGS.pickupGuide,
    disposalNotice: normalizedDisposal,
    returnedVisibleDays,
  };
}

export function formatRetentionLabel(days: number): string {
  const d = Math.max(1, Math.min(365, Math.trunc(days)));
  if (d === 30) return '1개월 (30일)';
  if (d === 60) return '2개월 (60일)';
  if (d === 90) return '3개월 (90일)';
  if (d === 180) return '6개월 (180일)';
  if (d === 365) return '1년 (365일)';
  if (d === 14) return '2주 (14일)';
  if (d === 7) return '1주 (7일)';
  return `${d}일`;
}

export function computeExpiryDateIso(
  foundDate: string,
  retentionDays: number
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(foundDate)) return '';
  const [y, m, d] = foundDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + Math.max(1, Math.trunc(retentionDays)));
  return dt.toISOString().slice(0, 10);
}

export function computeDaysBetweenIso(fromIso: string, toIso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromIso) || !/^\d{4}-\d{2}-\d{2}$/.test(toIso)) {
    return 0;
  }
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

export function getPublicLostFoundUrl(): string {
  if (typeof window === 'undefined') return '/?view=lost';
  const origin = window.location.origin.replace('://ais-dev-', '://ais-pre-');
  return `${origin}/?view=lost`;
}

function formatTimestampText(ts: unknown): string | undefined {
  if (
    ts &&
    typeof ts === 'object' &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    const d = (ts as { toDate: () => Date }).toDate();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes()
    ).padStart(2, '0')}`;
  }
  return undefined;
}

function getNowStampKst(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')} ${String(
    now.getHours()
  ).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

// =============================================================================
// 1. Staff Community Posts (/community_posts)
// =============================================================================

export function generateCommunityPostId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `post_${Date.now().toString(36)}_${rand}`;
}

export function subscribeCommunityPosts(
  onData: (posts: CommunityPostRecord[]) => void
): Unsubscribe {
  const colRef = collection(db, 'community_posts');
  const q = query(colRef, where('date', '>=', '2020-01-01'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => {
        const data = d.data();
        const tsObj = data.createdAt as { toMillis?: () => number } | undefined;
        const createdMs =
          tsObj && typeof tsObj.toMillis === 'function' ? tsObj.toMillis() : 0;

        const rawComments = Array.isArray(data.comments) ? data.comments : [];
        const comments: CommunityComment[] = rawComments
          .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
          .map((c, idx) => ({
            id: String(c.id ?? `c_${idx}`),
            authorName: String(c.authorName ?? ''),
            text: String(c.text ?? ''),
            createdAtText: String(c.createdAtText ?? ''),
          }));

        const rec: CommunityPostRecord = {
          postId: String(data.postId ?? d.id),
          category: (data.category as CommunityCategory) ?? 'handover',
          title: String(data.title ?? ''),
          content: String(data.content ?? ''),
          authorName: String(data.authorName ?? ''),
          targetTeam: String(data.targetTeam ?? ''),
          location: String(data.location ?? ''),
          priority: (data.priority as CommunityPriority) ?? 'normal',
          pinned: Boolean(data.pinned),
          status: (data.status as CommunityPostStatus) ?? 'open',
          resolvedBy: String(data.resolvedBy ?? ''),
          resolvedNote: String(data.resolvedNote ?? ''),
          resolvedPhoto: String(data.resolvedPhoto ?? ''),
          photos: Array.isArray(data.photos)
            ? data.photos.map((p) => String(p ?? '')).filter(Boolean).slice(0, 2)
            : [],
          readBy: Array.isArray(data.readBy)
            ? data.readBy.map((r) => String(r ?? '')).filter(Boolean).slice(0, 60)
            : [],
          comments,
          date: String(data.date ?? ''),
          createdAtText: formatTimestampText(data.createdAt),
          updatedAtText: formatTimestampText(data.updatedAt),
        };
        return { rec, createdMs };
      });

      items.sort((a, b) => {
        if (a.rec.pinned !== b.rec.pinned) return a.rec.pinned ? -1 : 1;
        if (b.rec.date !== a.rec.date) return b.rec.date.localeCompare(a.rec.date);
        return b.createdMs - a.createdMs;
      });

      onData(items.map((x) => x.rec));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'community_posts');
    }
  );
}

export async function createCommunityPost(input: {
  category: CommunityCategory;
  title: string;
  content: string;
  authorName: string;
  targetTeam?: string;
  location?: string;
  priority?: CommunityPriority;
  pinned?: boolean;
  photos?: string[];
  date: string;
}): Promise<string> {
  const postId = generateCommunityPostId();
  const path = `community_posts/${postId}`;
  const cleanTitle = input.title.trim().slice(0, 120);
  const cleanContent = input.content.trim().slice(0, 3000);
  const cleanAuthor = input.authorName.trim().slice(0, 40) || '직원';
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);

  if (!cleanTitle || !cleanContent) {
    throw new Error('제목과 내용을 모두 입력해 주세요.');
  }

  const cleanPhotos = (input.photos ?? [])
    .map((p) => String(p || ''))
    .filter((p) => p.length > 0 && p.length <= 215_000)
    .slice(0, 2);

  try {
    markLocallyCreatedAlertId(postId);
    await setDoc(doc(db, 'community_posts', postId), {
      postId,
      category: input.category,
      title: cleanTitle,
      content: cleanContent,
      authorName: cleanAuthor,
      targetTeam: (input.targetTeam ?? '').trim().slice(0, 30),
      location: (input.location ?? '').trim().slice(0, 60),
      priority: input.priority ?? 'normal',
      pinned: Boolean(input.pinned),
      status: 'open',
      resolvedBy: '',
      resolvedNote: '',
      resolvedPhoto: '',
      photos: cleanPhotos,
      readBy: [cleanAuthor],
      comments: [],
      date: cleanDate,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return postId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCommunityPostRead(
  post: CommunityPostRecord,
  staffName: string
): Promise<void> {
  const cleanName = staffName.trim().slice(0, 40);
  if (!cleanName) return;
  const path = `community_posts/${post.postId}`;
  const exists = post.readBy.includes(cleanName);
  const nextReadBy = exists
    ? post.readBy.filter((n) => n !== cleanName)
    : Array.from(new Set([...post.readBy, cleanName])).slice(0, 60);

  try {
    await updateDoc(doc(db, 'community_posts', post.postId), {
      readBy: nextReadBy,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addCommunityComment(
  post: CommunityPostRecord,
  authorName: string,
  text: string
): Promise<void> {
  const cleanText = text.trim().slice(0, 500);
  const cleanAuthor = authorName.trim().slice(0, 40) || '직원';
  if (!cleanText) return;
  const path = `community_posts/${post.postId}`;

  const nextComment: CommunityComment = {
    id: `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    authorName: cleanAuthor,
    text: cleanText,
    createdAtText: getNowStampKst(),
  };

  const nextComments = [...post.comments, nextComment].slice(-50);

  try {
    await updateDoc(doc(db, 'community_posts', post.postId), {
      comments: nextComments,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function replaceCommunityComments(
  postId: string,
  comments: CommunityComment[]
): Promise<void> {
  const path = `community_posts/${postId}`;
  const cleanComments: CommunityComment[] = comments
    .filter((c) => c && c.text.trim().length > 0)
    .slice(-50)
    .map((c) => ({
      id: String(c.id).slice(0, 40),
      authorName: String(c.authorName || '직원').trim().slice(0, 40),
      text: String(c.text).trim().slice(0, 500),
      createdAtText: String(c.createdAtText || '').slice(0, 32),
    }));

  try {
    await updateDoc(doc(db, 'community_posts', postId), {
      comments: cleanComments,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCommunityPost(
  postId: string,
  input: {
    title: string;
    content: string;
    targetTeam: string;
    location: string;
    priority: CommunityPriority;
    photos: string[];
    // Admin-only full edit fields (only pass when isEditor === true)
    isEditorFullEdit?: boolean;
    category?: CommunityCategory;
    date?: string;
    authorName?: string;
    pinned?: boolean;
    status?: CommunityPostStatus;
    resolvedBy?: string;
    resolvedNote?: string;
    resolvedPhoto?: string;
  }
): Promise<void> {
  const path = `community_posts/${postId}`;
  const cleanTitle = input.title.trim().slice(0, 120);
  const cleanContent = input.content.trim().slice(0, 3000);
  if (!cleanTitle || !cleanContent) {
    throw new Error('제목과 내용을 모두 입력해 주세요.');
  }

  const cleanPhotos = (input.photos ?? [])
    .map((p) => String(p || ''))
    .filter((p) => p.length > 0 && p.length <= 215_000)
    .slice(0, 2);

  const payload: Record<string, unknown> = {
    title: cleanTitle,
    content: cleanContent,
    targetTeam: (input.targetTeam ?? '').trim().slice(0, 30),
    location: (input.location ?? '').trim().slice(0, 60),
    priority: input.priority ?? 'normal',
    photos: cleanPhotos,
    updatedAt: serverTimestamp(),
  };

  if (input.isEditorFullEdit) {
    if (input.category) {
      payload.category = input.category;
    }
    if (input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
      payload.date = input.date;
    }
    if (typeof input.authorName === 'string' && input.authorName.trim()) {
      payload.authorName = input.authorName.trim().slice(0, 40);
    }
    if (typeof input.pinned === 'boolean') {
      payload.pinned = input.pinned;
    }
    if (input.status) {
      payload.status = input.status;
    }
    if (typeof input.resolvedBy === 'string') {
      payload.resolvedBy = input.resolvedBy.trim().slice(0, 40);
    }
    if (typeof input.resolvedNote === 'string') {
      payload.resolvedNote = input.resolvedNote.trim().slice(0, 1000);
    }
    if (typeof input.resolvedPhoto === 'string') {
      payload.resolvedPhoto =
        input.resolvedPhoto.length <= 215_000 ? input.resolvedPhoto : '';
    }
  }

  try {
    await updateDoc(doc(db, 'community_posts', postId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCommunityPostStatus(
  postId: string,
  input: {
    status: CommunityPostStatus;
    resolvedBy: string;
    resolvedNote: string;
    resolvedPhoto?: string;
  }
): Promise<void> {
  const path = `community_posts/${postId}`;
  const cleanPhoto =
    input.resolvedPhoto && input.resolvedPhoto.length <= 215_000
      ? input.resolvedPhoto
      : '';

  try {
    await updateDoc(doc(db, 'community_posts', postId), {
      status: input.status,
      resolvedBy: input.resolvedBy.trim().slice(0, 40),
      resolvedNote: input.resolvedNote.trim().slice(0, 1000),
      resolvedPhoto: cleanPhoto,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleCommunityPostPinned(
  postId: string,
  pinned: boolean
): Promise<void> {
  const path = `community_posts/${postId}`;
  try {
    await updateDoc(doc(db, 'community_posts', postId), {
      pinned: Boolean(pinned),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCommunityPost(postId: string): Promise<void> {
  const path = `community_posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'community_posts', postId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// 2. Lost & Found Catalog (/lost_items + /lost_items_private)
// =============================================================================

export function generateLostItemId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `lost_${Date.now().toString(36)}_${rand}`;
}

export function subscribeLostItems(
  onData: (items: LostItemRecord[]) => void
): Unsubscribe {
  const colRef = collection(db, 'lost_items');
  const q = query(colRef, where('foundDate', '>=', '2020-01-01'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => {
        const data = d.data();
        const tsObj = data.createdAt as { toMillis?: () => number } | undefined;
        const createdMs =
          tsObj && typeof tsObj.toMillis === 'function' ? tsObj.toMillis() : 0;

        const rec: LostItemRecord = {
          itemId: String(data.itemId ?? d.id),
          title: String(data.title ?? ''),
          location: String(data.location ?? '기타'),
          locationDetail: String(data.locationDetail ?? ''),
          foundDate: String(data.foundDate ?? ''),
          storagePlace: String(data.storagePlace ?? '안내데스크'),
          description: String(data.description ?? ''),
          photoDataUrl: String(data.photoDataUrl ?? ''),
          hidePhoto: Boolean(data.hidePhoto),
          isPublic: Boolean(data.isPublic),
          status: (data.status as LostItemStatus) ?? 'stored',
          returnedDate: String(data.returnedDate ?? ''),
          createdAtText: formatTimestampText(data.createdAt),
          updatedAtText: formatTimestampText(data.updatedAt),
        };
        return { rec, createdMs };
      });

      items.sort((a, b) => {
        if (b.rec.foundDate !== a.rec.foundDate) {
          return b.rec.foundDate.localeCompare(a.rec.foundDate);
        }
        return b.createdMs - a.createdMs;
      });

      onData(items.map((x) => x.rec));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'lost_items');
    }
  );
}

export async function fetchLostItemPrivate(
  itemId: string
): Promise<LostItemPrivateRecord | null> {
  const path = `lost_items_private/${itemId}`;
  try {
    const snap = await getDoc(doc(db, 'lost_items_private', itemId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      itemId: String(data.itemId ?? itemId),
      finderName: String(data.finderName ?? ''),
      internalMemo: String(data.internalMemo ?? ''),
      privatePhotoDataUrl: String(data.privatePhotoDataUrl ?? ''),
      claimerName: String(data.claimerName ?? ''),
      claimerContactHint: String(data.claimerContactHint ?? ''),
      handedOverBy: String(data.handedOverBy ?? ''),
      updatedAtText: formatTimestampText(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createLostItem(input: {
  title: string;
  location: string;
  locationDetail?: string;
  foundDate: string;
  storagePlace: string;
  description?: string;
  photoDataUrl?: string;
  hidePhoto: boolean;
  isPublic: boolean;
  finderName: string;
  internalMemo?: string;
}): Promise<string> {
  const itemId = generateLostItemId();
  const path = `lost_items/${itemId}`;
  const cleanTitle = input.title.trim().slice(0, 80);
  const cleanLocation = input.location.trim().slice(0, 40) || '기타';
  const cleanFoundDate = /^\d{4}-\d{2}-\d{2}$/.test(input.foundDate)
    ? input.foundDate
    : new Date().toISOString().slice(0, 10);

  if (!cleanTitle) {
    throw new Error('분실물 품목명을 입력해 주세요.');
  }

  const rawPhoto =
    input.photoDataUrl && input.photoDataUrl.length <= 215_000
      ? input.photoDataUrl
      : '';
  const allowPublicPhoto = !input.hidePhoto && input.isPublic;

  try {
    markLocallyCreatedAlertId(itemId);
    const batch = writeBatch(db);
    batch.set(doc(db, 'lost_items', itemId), {
      itemId,
      title: cleanTitle,
      location: cleanLocation,
      locationDetail: (input.locationDetail ?? '').trim().slice(0, 60),
      foundDate: cleanFoundDate,
      storagePlace: input.storagePlace.trim().slice(0, 40) || '1층 안내데스크',
      description: (input.description ?? '').trim().slice(0, 300),
      photoDataUrl: allowPublicPhoto ? rawPhoto : '',
      hidePhoto: Boolean(input.hidePhoto),
      isPublic: Boolean(input.isPublic),
      status: 'stored',
      returnedDate: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'lost_items_private', itemId), {
      itemId,
      finderName: input.finderName.trim().slice(0, 40),
      internalMemo: (input.internalMemo ?? '').trim().slice(0, 400),
      privatePhotoDataUrl: allowPublicPhoto ? '' : rawPhoto,
      claimerName: '',
      claimerContactHint: '',
      handedOverBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLostItem(
  itemId: string,
  input: {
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
    finderName: string;
    internalMemo: string;
    claimerName: string;
    claimerContactHint: string;
    handedOverBy: string;
    privateExists: boolean;
  }
): Promise<void> {
  const path = `lost_items/${itemId}`;
  const cleanTitle = input.title.trim().slice(0, 80);
  if (!cleanTitle) {
    throw new Error('분실물 품목명을 입력해 주세요.');
  }

  const rawPhoto =
    input.photoDataUrl && input.photoDataUrl.length <= 215_000
      ? input.photoDataUrl
      : '';
  const allowPublicPhoto = !input.hidePhoto && input.isPublic;
  const cleanReturnedDate =
    input.status === 'returned' && /^\d{4}-\d{2}-\d{2}$/.test(input.returnedDate)
      ? input.returnedDate
      : '';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'lost_items', itemId), {
      title: cleanTitle,
      location: input.location.trim().slice(0, 40) || '기타',
      locationDetail: input.locationDetail.trim().slice(0, 60),
      foundDate: /^\d{4}-\d{2}-\d{2}$/.test(input.foundDate)
        ? input.foundDate
        : new Date().toISOString().slice(0, 10),
      storagePlace: input.storagePlace.trim().slice(0, 40) || '1층 안내데스크',
      description: input.description.trim().slice(0, 300),
      photoDataUrl: allowPublicPhoto ? rawPhoto : '',
      hidePhoto: Boolean(input.hidePhoto),
      isPublic: Boolean(input.isPublic),
      status: input.status,
      returnedDate: cleanReturnedDate,
      updatedAt: serverTimestamp(),
    });

    const privRef = doc(db, 'lost_items_private', itemId);
    if (input.privateExists) {
      batch.update(privRef, {
        finderName: input.finderName.trim().slice(0, 40),
        internalMemo: input.internalMemo.trim().slice(0, 400),
        privatePhotoDataUrl: allowPublicPhoto ? '' : rawPhoto,
        claimerName: input.claimerName.trim().slice(0, 40),
        claimerContactHint: input.claimerContactHint.trim().slice(0, 20),
        handedOverBy: input.handedOverBy.trim().slice(0, 40),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(privRef, {
        itemId,
        finderName: input.finderName.trim().slice(0, 40),
        internalMemo: input.internalMemo.trim().slice(0, 400),
        privatePhotoDataUrl: allowPublicPhoto ? '' : rawPhoto,
        claimerName: input.claimerName.trim().slice(0, 40),
        claimerContactHint: input.claimerContactHint.trim().slice(0, 20),
        handedOverBy: input.handedOverBy.trim().slice(0, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLostItem(itemId: string): Promise<void> {
  const path = `lost_items/${itemId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'lost_items_private', itemId));
    batch.delete(doc(db, 'lost_items', itemId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
