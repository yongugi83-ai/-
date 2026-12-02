import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

export const DEFAULT_STAFF_PIN = '0000';
const PIN_MIN_LEN = 4;
const PIN_MAX_LEN = 20;
const PBKDF2_ITERATIONS = 100_000;

export interface StaffPinStatusRecord {
  staffId: string;
  staffName: string;
  hasCustomPin: boolean;
  updatedBy: 'self' | 'admin';
  updatedAtText?: string;
}

export interface VerifyStaffPinResult {
  ok: boolean;
  staffId: string;
  staffName: string;
  isDefaultPin: boolean;
  error?: string;
}

export function normalizeStaffName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function toStaffId(staffName: string): string {
  const compact = staffName.replace(/\s+/g, '').trim();
  if (!compact) return '';
  const bytes = new TextEncoder().encode(compact);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  const boundedHex = hex.slice(0, 80);
  if (boundedHex.length < 4) return '';
  return `staff_${boundedHex}`;
}

export async function derivePinHash(
  staffId: string,
  pin: string
): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(`civic-gym-staff-pin-v1:${staffId}`),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const bytes = new Uint8Array(derivedBits);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function toProofId(staffId: string, pinHash: string): string {
  return `${staffId}__${pinHash}`;
}

function formatTimestampKst(ts: unknown): string | undefined {
  if (
    ts &&
    typeof ts === 'object' &&
    'toDate' in ts &&
    typeof (ts as { toDate?: unknown }).toDate === 'function'
  ) {
    const dt = (ts as { toDate: () => Date }).toDate();
    try {
      return new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(dt);
    } catch {
      return dt.toISOString().slice(0, 16).replace('T', ' ');
    }
  }
  return undefined;
}

export async function verifyStaffPin(
  rawStaffName: string,
  rawPin: string
): Promise<VerifyStaffPinResult> {
  const staffName = normalizeStaffName(rawStaffName).slice(0, 40);
  const staffId = toStaffId(staffName);
  const pin = rawPin.trim();

  if (!staffName || !staffId) {
    return {
      ok: false,
      staffId: '',
      staffName: '',
      isDefaultPin: false,
      error: '본인 이름을 선택해 주세요.',
    };
  }

  if (!pin || pin.length < PIN_MIN_LEN || pin.length > PIN_MAX_LEN) {
    return {
      ok: false,
      staffId,
      staffName,
      isDefaultPin: false,
      error: `비밀번호는 ${PIN_MIN_LEN}자 이상 ${PIN_MAX_LEN}자 이하로 입력해 주세요.`,
    };
  }

  try {
    const statusRef = doc(db, 'staff_pin_status', staffId);
    const statusSnap = await getDoc(statusRef);
    const hasCustomPin =
      statusSnap.exists() && statusSnap.data()?.hasCustomPin === true;

    if (!hasCustomPin) {
      if (pin === DEFAULT_STAFF_PIN) {
        return {
          ok: true,
          staffId,
          staffName,
          isDefaultPin: true,
        };
      }
      return {
        ok: false,
        staffId,
        staffName,
        isDefaultPin: true,
        error: '비밀번호가 일치하지 않습니다. 최초 비밀번호는 0000입니다.',
      };
    }

    const pinHash = await derivePinHash(staffId, pin);
    const proofId = toProofId(staffId, pinHash);
    const proofSnap = await getDoc(doc(db, 'staff_pin_proofs', proofId));
    if (proofSnap.exists()) {
      return {
        ok: true,
        staffId,
        staffName,
        isDefaultPin: false,
      };
    }

    return {
      ok: false,
      staffId,
      staffName,
      isDefaultPin: false,
      error:
        '비밀번호가 일치하지 않습니다. 비밀번호를 잊으신 경우 관리자에게 초기화를 요청해 주세요.',
    };
  } catch (error) {
    console.error('Staff PIN verification error:', error);
    return {
      ok: false,
      staffId,
      staffName,
      isDefaultPin: false,
      error: '로그인 확인 중 통신 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
    };
  }
}

export async function changeStaffPin(
  rawStaffName: string,
  rawCurrentPin: string,
  rawNextPin: string
): Promise<{ ok: boolean; error?: string }> {
  const staffName = normalizeStaffName(rawStaffName).slice(0, 40);
  const staffId = toStaffId(staffName);
  const currentPin = rawCurrentPin.trim();
  const nextPin = rawNextPin.trim();

  if (!staffName || !staffId) {
    return { ok: false, error: '유효한 직원 정보가 아닙니다.' };
  }

  if (nextPin.length < PIN_MIN_LEN || nextPin.length > PIN_MAX_LEN) {
    return {
      ok: false,
      error: `새 비밀번호는 ${PIN_MIN_LEN}자 이상 ${PIN_MAX_LEN}자 이하로 입력해 주세요.`,
    };
  }

  if (nextPin === DEFAULT_STAFF_PIN) {
    return {
      ok: false,
      error: '초기 비밀번호(0000)와 다른 새 비밀번호를 입력해 주세요.',
    };
  }

  if (nextPin === currentPin) {
    return {
      ok: false,
      error: '현재 비밀번호와 다른 새 비밀번호를 입력해 주세요.',
    };
  }

  try {
    const statusRef = doc(db, 'staff_pin_status', staffId);
    const statusSnap = await getDoc(statusRef);
    const hasCustomPin =
      statusSnap.exists() && statusSnap.data()?.hasCustomPin === true;

    const newPinHash = await derivePinHash(staffId, nextPin);
    const newProofId = toProofId(staffId, newPinHash);
    const newProofRef = doc(db, 'staff_pin_proofs', newProofId);

    const batch = writeBatch(db);

    if (!hasCustomPin) {
      if (currentPin !== DEFAULT_STAFF_PIN) {
        return {
          ok: false,
          error: '현재 비밀번호가 일치하지 않습니다. (초기 비밀번호: 0000)',
        };
      }

      if (statusSnap.exists()) {
        batch.update(statusRef, {
          staffName,
          hasCustomPin: true,
          updatedBy: 'self',
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(statusRef, {
          staffId,
          staffName,
          hasCustomPin: true,
          updatedBy: 'self',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(newProofRef, {
        proofId: newProofId,
        staffId,
        createdAt: serverTimestamp(),
      });
    } else {
      const oldPinHash = await derivePinHash(staffId, currentPin);
      const oldProofId = toProofId(staffId, oldPinHash);
      const oldProofRef = doc(db, 'staff_pin_proofs', oldProofId);
      const oldProofSnap = await getDoc(oldProofRef);

      if (!oldProofSnap.exists()) {
        return {
          ok: false,
          error: '현재 비밀번호가 일치하지 않습니다.',
        };
      }

      batch.delete(oldProofRef);
      batch.set(newProofRef, {
        proofId: newProofId,
        staffId,
        previousProofId: oldProofId,
        createdAt: serverTimestamp(),
      });
      batch.update(statusRef, {
        staffName,
        hasCustomPin: true,
        updatedBy: 'self',
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { ok: true };
  } catch (error) {
    console.error('Staff PIN change error:', error);
    return {
      ok: false,
      error: '비밀번호 변경 저장 중 오류가 발생했습니다. 다시 시도해 주세요.',
    };
  }
}

export function subscribeAllStaffPinStatuses(
  onUpdate: (statuses: Record<string, StaffPinStatusRecord>) => void
): Unsubscribe {
  const colRef = collection(db, 'staff_pin_status');
  return onSnapshot(
    colRef,
    (snapshot) => {
      const next: Record<string, StaffPinStatusRecord> = {};
      snapshot.docs.forEach((d) => {
        const data = d.data();
        next[d.id] = {
          staffId: String(data.staffId ?? d.id),
          staffName: String(data.staffName ?? ''),
          hasCustomPin: data.hasCustomPin === true,
          updatedBy: data.updatedBy === 'admin' ? 'admin' : 'self',
          updatedAtText: formatTimestampKst(data.updatedAt),
        };
      });
      onUpdate(next);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'staff_pin_status');
    }
  );
}

export async function resetStaffPinByAdmin(rawStaffName: string): Promise<void> {
  const staffName = normalizeStaffName(rawStaffName).slice(0, 40);
  const staffId = toStaffId(staffName);
  if (!staffId) return;

  try {
    const proofsQuery = query(
      collection(db, 'staff_pin_proofs'),
      where('staffId', '==', staffId)
    );
    const proofSnaps = await getDocs(proofsQuery);
    const batch = writeBatch(db);
    proofSnaps.docs.forEach((d) => {
      batch.delete(d.ref);
    });
    batch.delete(doc(db, 'staff_pin_status', staffId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `staff_pin_status/${staffId}`
    );
  }
}
