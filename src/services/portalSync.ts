import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  InstructorContact,
  StaffContactInfo,
  UserRole,
} from '../types/portal';

export type PortalModuleId =
  | 'work_schedule'
  | 'shift_rules'
  | 'court_daily'
  | 'facility_events'
  | 'tennis_broadcast'
  | 'student_workers'
  | 'complaints'
  | 'training_status'
  | 'warehouse_catalog'
  | 'lost_found_settings'
  | 'pilot_settings'
  | 'alarm_settings';

export interface PortalModuleMeta {
  existsInDb: boolean;
  updatedByEmail?: string;
  updatedAtText?: string;
}

export function subscribePortalModule<T>(
  moduleId: PortalModuleId,
  onData: (payload: T | null, meta: PortalModuleMeta) => void
): Unsubscribe {
  const path = `portal_modules/${moduleId}`;
  return onSnapshot(
    doc(db, 'portal_modules', moduleId),
    (snap) => {
      if (!snap.exists()) {
        onData(null, { existsInDb: false });
        return;
      }
      const data = snap.data();
      const ts = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
      const updatedAtText = ts
        ? `${ts.getFullYear()}-${String(ts.getMonth() + 1).padStart(2, '0')}-${String(
            ts.getDate()
          ).padStart(2, '0')} ${String(ts.getHours()).padStart(2, '0')}:${String(
            ts.getMinutes()
          ).padStart(2, '0')}`
        : undefined;

      onData((data.payload as T) ?? null, {
        existsInDb: true,
        updatedByEmail: data.updatedByEmail ? String(data.updatedByEmail) : undefined,
        updatedAtText,
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function savePortalModule<T extends object>(
  moduleId: PortalModuleId,
  title: string,
  payload: T,
  userEmail: string,
  role: UserRole,
  alreadyExistsInDb: boolean
): Promise<void> {
  const canWrite = role === 'main_admin' || role === 'sub_admin';
  if (!canWrite) {
    throw new Error('편집 권한이 없습니다. 승인된 관리자 계정으로 로그인해 주세요.');
  }

  const path = `portal_modules/${moduleId}`;
  try {
    const docRef = doc(db, 'portal_modules', moduleId);
    if (alreadyExistsInDb) {
      await setDoc(
        docRef,
        {
          title: title.slice(0, 80),
          payload,
          updatedByEmail: userEmail,
          updatedByRole: role,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await setDoc(docRef, {
        moduleId,
        title: title.slice(0, 80),
        payload,
        updatedByEmail: userEmail,
        updatedByRole: role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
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

export function subscribeInstructorContacts(
  isEditor: boolean,
  onData: (contacts: InstructorContact[] | null, existsInDb: boolean) => void
): Unsubscribe {
  if (!isEditor) {
    onData(null, false);
    return () => {};
  }

  const path = 'admin_contacts/instructors';
  return onSnapshot(
    doc(db, 'admin_contacts', 'instructors'),
    (snap) => {
      if (!snap.exists()) {
        onData(null, false);
        return;
      }
      const items = (snap.data()?.items as InstructorContact[]) ?? [];
      onData(items, true);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveInstructorContacts(
  items: InstructorContact[],
  userEmail: string,
  alreadyExists: boolean
): Promise<void> {
  const path = 'admin_contacts/instructors';
  try {
    const docRef = doc(db, 'admin_contacts', 'instructors');
    if (alreadyExists) {
      await setDoc(
        docRef,
        {
          items: items.slice(0, 100),
          updatedByEmail: userEmail,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await setDoc(docRef, {
        contactDocId: 'instructors',
        items: items.slice(0, 100),
        updatedByEmail: userEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      alreadyExists ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export function subscribeStaffContacts(
  canReadStaffContacts: boolean,
  onData: (contacts: StaffContactInfo[] | null, existsInDb: boolean) => void
): Unsubscribe {
  if (!canReadStaffContacts) {
    onData(null, false);
    return () => {};
  }

  const path = 'admin_contacts/staff';
  return onSnapshot(
    doc(db, 'admin_contacts', 'staff'),
    (snap) => {
      if (!snap.exists()) {
        onData([], false);
        return;
      }
      const items = (snap.data()?.items as StaffContactInfo[]) ?? [];
      onData(items, true);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveStaffContacts(
  items: StaffContactInfo[],
  userEmail: string,
  alreadyExists: boolean
): Promise<void> {
  const path = 'admin_contacts/staff';
  const sanitized = items.slice(0, 150).map((item) => ({
    name: String(item.name ?? '').trim().slice(0, 40),
    phone: String(item.phone ?? '').trim().slice(0, 30),
    email: String(item.email ?? '').trim().slice(0, 100),
  }));
  try {
    const docRef = doc(db, 'admin_contacts', 'staff');
    if (alreadyExists) {
      await setDoc(
        docRef,
        {
          items: sanitized,
          updatedByEmail: userEmail,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await setDoc(docRef, {
        contactDocId: 'staff',
        items: sanitized,
        updatedByEmail: userEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      alreadyExists ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}
