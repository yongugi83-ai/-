import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  DailyWorkLogRecord,
  WarehouseItemPhotoRecord,
  WarehouseTxnRecord,
  WarehouseTxnType,
  WorkLogRow,
  WorkLogTeamId,
} from '../types/portal';
import { ensureMealRows } from '../data/warehouseAndWorkLogData';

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

export function buildWorkLogDocId(date: string, teamId: WorkLogTeamId): string {
  return `${date}__${teamId}`;
}

function sanitizeWorkLogRows(rows: WorkLogRow[]): WorkLogRow[] {
  return ensureMealRows(rows)
    .slice(0, 24)
    .map((r, idx) => ({
      id: String(r.id || `slot_${idx}`).slice(0, 24),
      timeLabel: String(r.timeLabel || '').trim().slice(0, 24) || `${idx}`,
      content: String(r.content || '').slice(0, 500),
      workers: Array.isArray(r.workers)
        ? Array.from(
            new Set(
              r.workers
                .map((w) => String(w || '').trim().slice(0, 30))
                .filter(Boolean)
            )
          ).slice(0, 12)
        : [],
      isMealRow: Boolean(r.isMealRow),
    }));
}

export function subscribeDailyWorkLog(
  date: string,
  teamId: WorkLogTeamId,
  onData: (record: DailyWorkLogRecord | null, existsInDb: boolean) => void
): Unsubscribe {
  const logId = buildWorkLogDocId(date, teamId);
  const path = `daily_work_logs/${logId}`;
  return onSnapshot(
    doc(db, 'daily_work_logs', logId),
    (snap) => {
      if (!snap.exists()) {
        onData(null, false);
        return;
      }
      const d = snap.data();
      const rawRows = Array.isArray(d.rows) ? (d.rows as WorkLogRow[]) : [];
      onData(
        {
          logId: String(d.logId ?? logId),
          date: String(d.date ?? date),
          teamId: (d.teamId as WorkLogTeamId) ?? teamId,
          title: String(d.title ?? ''),
          isFamilyDay: Boolean(d.isFamilyDay),
          rows: ensureMealRows(rawRows),
          supplyNote: String(d.supplyNote ?? ''),
          updatedByName: String(d.updatedByName ?? ''),
          approvedBy: String(d.approvedBy ?? ''),
          approvedAt: String(d.approvedAt ?? ''),
          updatedAtText: formatTimestampText(d.updatedAt),
        },
        true
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function fetchDailyWorkLogOnce(
  date: string,
  teamId: WorkLogTeamId
): Promise<DailyWorkLogRecord | null> {
  const logId = buildWorkLogDocId(date, teamId);
  const path = `daily_work_logs/${logId}`;
  try {
    const snap = await getDoc(doc(db, 'daily_work_logs', logId));
    if (!snap.exists()) return null;
    const d = snap.data();
    const rawRows = Array.isArray(d.rows) ? (d.rows as WorkLogRow[]) : [];
    return {
      logId: String(d.logId ?? logId),
      date: String(d.date ?? date),
      teamId: (d.teamId as WorkLogTeamId) ?? teamId,
      title: String(d.title ?? ''),
      isFamilyDay: Boolean(d.isFamilyDay),
      rows: ensureMealRows(rawRows),
      supplyNote: String(d.supplyNote ?? ''),
      updatedByName: String(d.updatedByName ?? ''),
      approvedBy: String(d.approvedBy ?? ''),
      approvedAt: String(d.approvedAt ?? ''),
      updatedAtText: formatTimestampText(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveDailyWorkLog(params: {
  date: string;
  teamId: WorkLogTeamId;
  title: string;
  isFamilyDay: boolean;
  rows: WorkLogRow[];
  supplyNote: string;
  updatedByName: string;
  existsInDb: boolean;
}): Promise<void> {
  const logId = buildWorkLogDocId(params.date, params.teamId);
  const path = `daily_work_logs/${logId}`;
  const cleanTitle = params.title.trim().slice(0, 80) || '일일 업무일지';
  const cleanUser = params.updatedByName.trim().slice(0, 40) || '직원';
  const cleanSupplyNote = params.supplyNote.trim().slice(0, 400);
  const cleanRows = sanitizeWorkLogRows(params.rows);

  try {
    const docRef = doc(db, 'daily_work_logs', logId);
    if (params.existsInDb) {
      await updateDoc(docRef, {
        title: cleanTitle,
        isFamilyDay: Boolean(params.isFamilyDay),
        rows: cleanRows,
        supplyNote: cleanSupplyNote,
        updatedByName: cleanUser,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        logId,
        date: params.date,
        teamId: params.teamId,
        title: cleanTitle,
        isFamilyDay: Boolean(params.isFamilyDay),
        rows: cleanRows,
        supplyNote: cleanSupplyNote,
        updatedByName: cleanUser,
        approvedBy: '',
        approvedAt: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      params.existsInDb ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function approveDailyWorkLog(params: {
  date: string;
  teamId: WorkLogTeamId;
  approvedBy: string;
  clearApproval?: boolean;
}): Promise<void> {
  const logId = buildWorkLogDocId(params.date, params.teamId);
  const path = `daily_work_logs/${logId}`;
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')} ${String(
    now.getHours()
  ).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  try {
    await updateDoc(doc(db, 'daily_work_logs', logId), {
      approvedBy: params.clearApproval
        ? ''
        : params.approvedBy.trim().slice(0, 40),
      approvedAt: params.clearApproval ? '' : stamp,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =============================================================================
// Custom Quick-Insert Work Phrases per Team
// =============================================================================

export function subscribeWorkLogPhrases(
  teamId: WorkLogTeamId,
  onData: (phrases: string[] | null, existsInDb: boolean) => void
): Unsubscribe {
  const path = `work_log_phrases/${teamId}`;
  return onSnapshot(
    doc(db, 'work_log_phrases', teamId),
    (snap) => {
      if (!snap.exists()) {
        onData(null, false);
        return;
      }
      const raw = snap.data()?.phrases;
      const phrases = Array.isArray(raw)
        ? raw.map((s) => String(s ?? '')).filter((s) => s.trim().length > 0)
        : [];
      onData(phrases, true);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveWorkLogPhrases(params: {
  teamId: WorkLogTeamId;
  phrases: string[];
  updatedByName: string;
  existsInDb: boolean;
}): Promise<void> {
  const path = `work_log_phrases/${params.teamId}`;
  const cleanPhrases = Array.from(
    new Set(
      params.phrases
        .map((p) => p.trim().slice(0, 200))
        .filter((p) => p.length > 0)
    )
  ).slice(0, 60);
  const cleanUser = params.updatedByName.trim().slice(0, 40) || '직원';

  try {
    const docRef = doc(db, 'work_log_phrases', params.teamId);
    if (params.existsInDb) {
      await updateDoc(docRef, {
        phrases: cleanPhrases,
        updatedByName: cleanUser,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        teamId: params.teamId,
        phrases: cleanPhrases,
        updatedByName: cleanUser,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      params.existsInDb ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

// =============================================================================
// Warehouse Transactions Ledger (5 Warehouses)
// =============================================================================

export function generateTxnId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `txn_${Date.now().toString(36)}_${rand}`;
}

export function subscribeWarehouseTxns(
  onData: (txns: WarehouseTxnRecord[]) => void
): Unsubscribe {
  const colRef = collection(db, 'warehouse_txns');
  const q = query(colRef, where('month', '>=', '2020-01'));
  return onSnapshot(
    q,
    (snapshot) => {
      const withTime = snapshot.docs.map((d) => {
        const data = d.data();
        const tsObj = data.createdAt as { toMillis?: () => number } | undefined;
        const createdMs =
          tsObj && typeof tsObj.toMillis === 'function' ? tsObj.toMillis() : 0;
        const rec: WarehouseTxnRecord = {
          txnId: String(data.txnId ?? d.id),
          date: String(data.date ?? ''),
          month: String(data.month ?? String(data.date ?? '').slice(0, 7)),
          warehouseId: String(data.warehouseId ?? ''),
          itemId: String(data.itemId ?? ''),
          itemName: String(data.itemName ?? ''),
          unit: String(data.unit ?? ''),
          zone: String(data.zone ?? ''),
          type: (data.type as WarehouseTxnType) ?? 'out',
          qty: Number(data.qty ?? 0),
          usagePlace: String(data.usagePlace ?? ''),
          teamId: String(data.teamId ?? ''),
          staffName: String(data.staffName ?? ''),
          note: String(data.note ?? ''),
          cancelled: Boolean(data.cancelled),
          cancelledBy: String(data.cancelledBy ?? ''),
          createdAtText: formatTimestampText(data.createdAt),
        };
        return { rec, createdMs };
      });
      withTime.sort((a, b) => {
        if (b.rec.date !== a.rec.date) return b.rec.date.localeCompare(a.rec.date);
        return b.createdMs - a.createdMs;
      });
      onData(withTime.map((x) => x.rec));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'warehouse_txns');
    }
  );
}

export async function createWarehouseTxn(input: {
  date: string;
  warehouseId: string;
  itemId: string;
  itemName: string;
  unit: string;
  zone: string;
  type: WarehouseTxnType;
  qty: number;
  usagePlace: string;
  teamId?: string;
  staffName: string;
  note?: string;
}): Promise<string> {
  const txnId = generateTxnId();
  const path = `warehouse_txns/${txnId}`;
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);
  const cleanQty = Math.trunc(input.qty);
  if (input.type !== 'adjust' && (cleanQty < 1 || cleanQty > 9999)) {
    throw new Error('수량은 1 이상의 정수로 입력해 주세요.');
  }
  if (input.type === 'adjust' && (cleanQty === 0 || Math.abs(cleanQty) > 9999)) {
    throw new Error('실사 조정 수량이 올바르지 않습니다.');
  }

  try {
    await setDoc(doc(db, 'warehouse_txns', txnId), {
      txnId,
      date: cleanDate,
      month: cleanDate.slice(0, 7),
      warehouseId: input.warehouseId.trim().slice(0, 40),
      itemId: input.itemId.trim().slice(0, 64),
      itemName: input.itemName.trim().slice(0, 80),
      unit: input.unit.trim().slice(0, 20) || '개',
      zone: input.zone.trim().slice(0, 60) || '기본 구역',
      type: input.type,
      qty: cleanQty,
      usagePlace: input.usagePlace.trim().slice(0, 60) || '기타',
      teamId: (input.teamId ?? '').trim().slice(0, 20),
      staffName: input.staffName.trim().slice(0, 40) || '직원',
      note: (input.note ?? '').trim().slice(0, 160),
      cancelled: false,
      cancelledBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return txnId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createBatchInboundTxns(
  entries: Array<{
    date: string;
    warehouseId: string;
    itemId: string;
    itemName: string;
    unit: string;
    zone: string;
    qty: number;
    usagePlace: string;
    staffName: string;
    note?: string;
  }>
): Promise<void> {
  if (entries.length === 0) return;
  const path = 'warehouse_txns (batch inbound)';
  try {
    const batch = writeBatch(db);
    for (const input of entries) {
      const txnId = generateTxnId();
      const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
        ? input.date
        : new Date().toISOString().slice(0, 10);
      const cleanQty = Math.trunc(input.qty);
      if (cleanQty < 1 || cleanQty > 9999) continue;

      batch.set(doc(db, 'warehouse_txns', txnId), {
        txnId,
        date: cleanDate,
        month: cleanDate.slice(0, 7),
        warehouseId: input.warehouseId.trim().slice(0, 40),
        itemId: input.itemId.trim().slice(0, 64),
        itemName: input.itemName.trim().slice(0, 80),
        unit: input.unit.trim().slice(0, 20) || '개',
        zone: input.zone.trim().slice(0, 60) || '기본 구역',
        type: 'in',
        qty: cleanQty,
        usagePlace: input.usagePlace.trim().slice(0, 60) || '정기 구매 입고',
        teamId: '',
        staffName: input.staffName.trim().slice(0, 40) || '관리자',
        note: (input.note ?? '').trim().slice(0, 160),
        cancelled: false,
        cancelledBy: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cancelWarehouseTxn(
  txnId: string,
  cancelledBy: string
): Promise<void> {
  const path = `warehouse_txns/${txnId}`;
  try {
    await updateDoc(doc(db, 'warehouse_txns', txnId), {
      cancelled: true,
      cancelledBy: cancelledBy.trim().slice(0, 40) || '직원',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =============================================================================
// Warehouse Item Reference Photos (/warehouse_item_photos/{itemId})
// =============================================================================

export function subscribeWarehouseItemPhotos(
  onData: (photos: Map<string, WarehouseItemPhotoRecord>) => void
): Unsubscribe {
  const colRef = collection(db, 'warehouse_item_photos');
  const q = query(colRef, where('updatedDate', '>=', '2020-01-01'));
  return onSnapshot(
    q,
    (snapshot) => {
      const map = new Map<string, WarehouseItemPhotoRecord>();
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const itemId = String(data.itemId ?? d.id);
        const photoDataUrl = String(data.photoDataUrl ?? '');
        if (!itemId || !photoDataUrl) return;
        map.set(itemId, {
          itemId,
          warehouseId: String(data.warehouseId ?? ''),
          photoDataUrl,
          updatedDate: String(data.updatedDate ?? ''),
          updatedByName: String(data.updatedByName ?? ''),
        });
      });
      onData(map);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'warehouse_item_photos');
    }
  );
}

export async function saveWarehouseItemPhoto(params: {
  itemId: string;
  warehouseId: string;
  photoDataUrl: string;
  updatedDate: string;
  updatedByName: string;
}): Promise<void> {
  const cleanItemId = params.itemId.trim().slice(0, 64);
  if (!/^[a-zA-Z0-9_-]{2,64}$/.test(cleanItemId)) {
    throw new Error('올바른 물품 ID 형식이 아닙니다.');
  }
  const cleanPhoto = params.photoDataUrl.trim();
  if (!cleanPhoto || cleanPhoto.length > 220_000) {
    throw new Error('물품 사진 용량이 허용 범위를 초과했습니다.');
  }
  const cleanWarehouseId = params.warehouseId.trim().slice(0, 40) || 'wh_sunken_general';
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(params.updatedDate)
    ? params.updatedDate
    : new Date().toISOString().slice(0, 10);
  const cleanUser = params.updatedByName.trim().slice(0, 40) || '관리자';

  const path = `warehouse_item_photos/${cleanItemId}`;
  const docRef = doc(db, 'warehouse_item_photos', cleanItemId);
  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        warehouseId: cleanWarehouseId,
        photoDataUrl: cleanPhoto,
        updatedDate: cleanDate,
        updatedByName: cleanUser,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        itemId: cleanItemId,
        warehouseId: cleanWarehouseId,
        photoDataUrl: cleanPhoto,
        updatedDate: cleanDate,
        updatedByName: cleanUser,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteWarehouseItemPhoto(itemId: string): Promise<void> {
  const cleanItemId = itemId.trim().slice(0, 64);
  if (!/^[a-zA-Z0-9_-]{2,64}$/.test(cleanItemId)) return;
  const path = `warehouse_item_photos/${cleanItemId}`;
  try {
    await deleteDoc(doc(db, 'warehouse_item_photos', cleanItemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
