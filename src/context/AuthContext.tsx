import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  MAIN_ADMIN_EMAIL,
  OperationType,
} from '../firebase';
import {
  ALL_MENU_PERMISSION_KEYS,
  type AdminRoleLevel,
  type MenuPermissionKey,
  type MenuPermissionMap,
  type SubAdminRecord,
  type UserRole,
} from '../types/portal';
import { changeStaffPin, verifyStaffPin } from '../services/staffPinAuth';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'] as const;

function buildEmptyPermissions(): Record<MenuPermissionKey, boolean> {
  const out = {} as Record<MenuPermissionKey, boolean>;
  for (const key of ALL_MENU_PERMISSION_KEYS) {
    out[key] = false;
  }
  return out;
}

function buildAllPermissions(): Record<MenuPermissionKey, boolean> {
  const out = {} as Record<MenuPermissionKey, boolean>;
  for (const key of ALL_MENU_PERMISSION_KEYS) {
    out[key] = true;
  }
  return out;
}

function sanitizePermissionsMap(raw: unknown): MenuPermissionMap | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  const out: MenuPermissionMap = {};
  for (const key of ALL_MENU_PERMISSION_KEYS) {
    if (typeof record[key] === 'boolean') {
      out[key] = record[key] as boolean;
    }
  }
  return out;
}

function buildFullExplicitPermissions(
  perms: MenuPermissionMap
): Record<MenuPermissionKey, boolean> {
  const out = buildEmptyPermissions();
  for (const key of ALL_MENU_PERMISSION_KEYS) {
    out[key] = Boolean(perms[key]);
  }
  return out;
}

export interface StaffSession {
  staffId: string;
  staffName: string;
  isDefaultPin: boolean;
}

const STAFF_SESSION_STORAGE_KEY = 'civic_gym_staff_session_v1';
const ACTIVE_TAB_STORAGE_KEY = 'civic_gym_active_tab_v1';
const STAFF_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

interface PersistedStaffSession extends StaffSession {
  savedAt: number;
}

function loadPersistedStaffSession(): StaffSession | null {
  if (typeof window === 'undefined') return null;
  const readFrom = (storage: Storage | null): StaffSession | null => {
    if (!storage) return null;
    try {
      const raw = storage.getItem(STAFF_SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<PersistedStaffSession>;
      if (
        typeof parsed.staffId !== 'string' ||
        !parsed.staffId.trim() ||
        typeof parsed.staffName !== 'string' ||
        !parsed.staffName.trim() ||
        typeof parsed.savedAt !== 'number'
      ) {
        storage.removeItem(STAFF_SESSION_STORAGE_KEY);
        return null;
      }
      if (Date.now() - parsed.savedAt > STAFF_SESSION_MAX_AGE_MS) {
        storage.removeItem(STAFF_SESSION_STORAGE_KEY);
        return null;
      }
      return {
        staffId: parsed.staffId,
        staffName: parsed.staffName,
        isDefaultPin: Boolean(parsed.isDefaultPin),
      };
    } catch {
      return null;
    }
  };
  return (
    readFrom(window.localStorage ?? null) ??
    readFrom(window.sessionStorage ?? null)
  );
}

function savePersistedStaffSession(session: StaffSession | null): void {
  if (typeof window === 'undefined') return;
  const payload = session
    ? JSON.stringify({ ...session, savedAt: Date.now() } satisfies PersistedStaffSession)
    : null;
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      if (payload) {
        storage.setItem(STAFF_SESSION_STORAGE_KEY, payload);
      } else {
        storage.removeItem(STAFF_SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }
}

// In-memory only OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedSheetsAccessToken: string | null = null;

interface AuthContextValue {
  user: User | null;
  staffSession: StaffSession | null;
  isAuthenticated: boolean;
  authReady: boolean;
  roleReady: boolean;
  role: UserRole;
  isMainAdmin: boolean;
  isPrimaryMainAdmin: boolean;
  isEditor: boolean;
  canAccessBroadcast: boolean;
  permissions: Record<MenuPermissionKey, boolean>;
  grantedPermissionCount: number;
  hasPermission: (key: MenuPermissionKey) => boolean;
  adminDisplayName: string;
  subAdmins: SubAdminRecord[];
  authError: string | null;
  hasSheetsAccess: boolean;
  getIdToken: () => Promise<string | null>;
  getSheetsAccessToken: () => string | null;
  connectGoogleSheets: () => Promise<string | null>;
  clearSheetsAccessToken: () => void;
  loginWithGoogle: () => Promise<void>;
  loginAsStaff: (
    staffName: string,
    pin: string
  ) => Promise<{ ok: boolean; error?: string }>;
  updateMyStaffPin: (
    currentPin: string,
    nextPin: string
  ) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  grantSubAdmin: (
    email: string,
    name: string,
    note: string,
    broadcastAllowed?: boolean,
    roleLevel?: AdminRoleLevel,
    permissions?: MenuPermissionMap
  ) => Promise<void>;
  saveStaffMenuPermissions: (params: {
    email: string;
    name: string;
    note?: string;
    permissions: MenuPermissionMap;
  }) => Promise<void>;
  updateSubAdminRoleLevel: (
    email: string,
    roleLevel: AdminRoleLevel
  ) => Promise<void>;
  toggleSubAdminActive: (email: string, active: boolean) => Promise<void>;
  toggleSubAdminBroadcast: (
    email: string,
    broadcastAllowed: boolean
  ) => Promise<void>;
  revokeSubAdmin: (email: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [staffSession, setStaffSession] = useState<StaffSession | null>(() =>
    loadPersistedStaffSession()
  );
  const [authReady, setAuthReady] = useState(false);
  const [subAdminChecked, setSubAdminChecked] = useState(false);
  const [isSubAdminActive, setIsSubAdminActive] = useState(false);
  const [isCoMainAdmin, setIsCoMainAdmin] = useState(false);
  const [broadcastAllowed, setBroadcastAllowed] = useState(false);
  const [subAdminPermissions, setSubAdminPermissions] = useState<
    MenuPermissionMap | undefined
  >(undefined);
  const [subAdminDisplayName, setSubAdminDisplayName] = useState('');
  const [subAdmins, setSubAdmins] = useState<SubAdminRecord[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);
  const [hasSheetsAccess, setHasSheetsAccess] = useState<boolean>(
    () => Boolean(cachedSheetsAccessToken)
  );

  const normalizedEmail = (user?.email ?? '').trim().toLowerCase();
  const isVerified = Boolean(user?.emailVerified);
  const isPrimaryMainAdmin =
    isVerified && normalizedEmail === MAIN_ADMIN_EMAIL.toLowerCase();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setIsSubAdminActive(false);
      setIsCoMainAdmin(false);
      setBroadcastAllowed(false);
      setSubAdminPermissions(undefined);
      setSubAdminDisplayName('');
      setSubAdmins([]);
      setSubAdminChecked(false);
      if (nextUser) {
        setStaffSession(null);
        savePersistedStaffSession(null);
        setHasSheetsAccess(Boolean(cachedSheetsAccessToken));
      } else {
        cachedSheetsAccessToken = null;
        setHasSheetsAccess(false);
      }
      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  // Subscribe to the signed-in user's own /subadmins/{email} doc for real-time role & menu permissions
  useEffect(() => {
    if (!authReady || !user || !isVerified || !normalizedEmail) {
      setIsSubAdminActive(false);
      setIsCoMainAdmin(false);
      setBroadcastAllowed(false);
      setSubAdminPermissions(undefined);
      setSubAdminDisplayName('');
      setSubAdminChecked(true);
      return;
    }

    if (isPrimaryMainAdmin) {
      setIsSubAdminActive(false);
      setIsCoMainAdmin(false);
      setBroadcastAllowed(true);
      setSubAdminPermissions(undefined);
      setSubAdminDisplayName('');
      setSubAdminChecked(true);
      return;
    }

    setSubAdminChecked(false);
    const unsub = onSnapshot(
      doc(db, 'subadmins', normalizedEmail),
      (snap) => {
        if (snap.exists() && snap.data()?.active === true) {
          const data = snap.data();
          const isCoMain = data?.roleLevel === 'main_admin';
          const parsedPerms = sanitizePermissionsMap(data?.permissions);
          setIsSubAdminActive(true);
          setIsCoMainAdmin(isCoMain);
          setSubAdminPermissions(isCoMain ? undefined : parsedPerms);
          setBroadcastAllowed(
            isCoMain
              ? true
              : parsedPerms
              ? Boolean(parsedPerms.tennis_broadcast)
              : data?.broadcastAllowed !== false
          );
          setSubAdminDisplayName(typeof data?.name === 'string' ? data.name : '');
        } else {
          setIsSubAdminActive(false);
          setIsCoMainAdmin(false);
          setBroadcastAllowed(false);
          setSubAdminPermissions(undefined);
          setSubAdminDisplayName('');
        }
        setSubAdminChecked(true);
      },
      () => {
        setIsSubAdminActive(false);
        setIsCoMainAdmin(false);
        setBroadcastAllowed(false);
        setSubAdminPermissions(undefined);
        setSubAdminDisplayName('');
        setSubAdminChecked(true);
      }
    );

    return () => unsub();
  }, [authReady, user, isVerified, normalizedEmail, isPrimaryMainAdmin]);

  const roleReady = authReady && subAdminChecked;

  const isMainAdmin = isPrimaryMainAdmin || isCoMainAdmin;

  // Primary & Co-Main Admins subscribe to full /subadmins (Google delegation) list
  useEffect(() => {
    if (!authReady || !isMainAdmin) {
      setSubAdmins([]);
      return;
    }

    const colRef = collection(db, 'subadmins');
    const unsub = onSnapshot(
      colRef,
      (snapshot) => {
        const items: SubAdminRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          const roleLevel: AdminRoleLevel =
            data.roleLevel === 'main_admin' ? 'main_admin' : 'sub_admin';
          const parsedPerms = sanitizePermissionsMap(data.permissions);
          return {
            email: String(data.email ?? d.id),
            name: String(data.name ?? ''),
            note: String(data.note ?? ''),
            grantedBy: String(data.grantedBy ?? MAIN_ADMIN_EMAIL),
            active: Boolean(data.active),
            roleLevel,
            broadcastAllowed:
              roleLevel === 'main_admin'
                ? true
                : parsedPerms
                ? Boolean(parsedPerms.tennis_broadcast)
                : data.broadcastAllowed !== false,
            permissions: roleLevel === 'main_admin' ? undefined : parsedPerms,
          };
        });
        items.sort((a, b) => {
          const rankA = a.roleLevel === 'main_admin' ? 0 : 1;
          const rankB = b.roleLevel === 'main_admin' ? 0 : 1;
          if (rankA !== rankB) return rankA - rankB;
          return a.name.localeCompare(b.name, 'ko');
        });
        setSubAdmins(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'subadmins');
      }
    );

    return () => unsub();
  }, [authReady, isMainAdmin]);

  const permissions: Record<MenuPermissionKey, boolean> = (() => {
    if (isMainAdmin) return buildAllPermissions();
    if (!isSubAdminActive) return buildEmptyPermissions();
    if (subAdminPermissions) {
      return buildFullExplicitPermissions(subAdminPermissions);
    }
    // Legacy sub-admin record without explicit permissions map -> all menu permissions except broadcast respects broadcastAllowed
    const legacy = buildAllPermissions();
    legacy.tennis_broadcast = broadcastAllowed;
    return legacy;
  })();

  const grantedPermissionCount = ALL_MENU_PERMISSION_KEYS.filter(
    (k) => permissions[k]
  ).length;

  const hasPermission = useCallback(
    (key: MenuPermissionKey): boolean => Boolean(permissions[key]),
    [permissions]
  );

  const role: UserRole = isMainAdmin
    ? 'main_admin'
    : isSubAdminActive && grantedPermissionCount > 0
    ? 'sub_admin'
    : 'viewer';

  const isEditor = isMainAdmin || grantedPermissionCount > 0;
  const isAuthenticated = Boolean(user || staffSession);
  const canAccessBroadcast = Boolean(permissions.tennis_broadcast);
  const adminDisplayName =
    subAdminDisplayName ||
    user?.displayName ||
    user?.email ||
    staffSession?.staffName ||
    '';

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return null;
    }
  }, []);

  const getSheetsAccessToken = useCallback((): string | null => {
    return cachedSheetsAccessToken;
  }, []);

  const clearSheetsAccessToken = useCallback(() => {
    cachedSheetsAccessToken = null;
    setHasSheetsAccess(false);
  }, []);

  const loginWithGoogle = async () => {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : '로그인 중 오류가 발생했습니다.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    }
  };

  const connectGoogleSheets = async (): Promise<string | null> => {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      for (const scope of SCOPES) {
        provider.addScope(scope);
      }
      if (user?.email) {
        provider.setCustomParameters({ login_hint: user.email });
      } else {
        provider.setCustomParameters({ prompt: 'select_account' });
      }
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedSheetsAccessToken = credential.accessToken;
        setHasSheetsAccess(true);
        return credential.accessToken;
      }
      return null;
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Google Sheets 연결 중 오류가 발생했습니다.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
      return null;
    }
  };

  const loginAsStaff = useCallback(
    async (
      staffName: string,
      pin: string
    ): Promise<{ ok: boolean; error?: string }> => {
      setAuthError(null);
      const res = await verifyStaffPin(staffName, pin);
      if (res.ok) {
        const nextSession: StaffSession = {
          staffId: res.staffId,
          staffName: res.staffName,
          isDefaultPin: res.isDefaultPin,
        };
        savePersistedStaffSession(nextSession);
        setStaffSession(nextSession);
        return { ok: true };
      }
      return { ok: false, error: res.error };
    },
    []
  );

  const updateMyStaffPin = useCallback(
    async (
      currentPin: string,
      nextPin: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!staffSession) {
        return { ok: false, error: '일반 직원 로그인 상태에서만 변경할 수 있습니다.' };
      }
      const res = await changeStaffPin(
        staffSession.staffName,
        currentPin,
        nextPin
      );
      if (res.ok) {
        setStaffSession((prev) => {
          if (!prev) return prev;
          const updated: StaffSession = { ...prev, isDefaultPin: false };
          savePersistedStaffSession(updated);
          return updated;
        });
      }
      return res;
    },
    [staffSession]
  );

  const logout = async () => {
    setAuthError(null);
    cachedSheetsAccessToken = null;
    setHasSheetsAccess(false);
    savePersistedStaffSession(null);
    setStaffSession(null);
    try {
      window.sessionStorage.removeItem(ACTIVE_TAB_STORAGE_KEY);
      const url = new URL(window.location.href);
      if (url.searchParams.has('tab')) {
        url.searchParams.delete('tab');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // Ignore storage/history cleanup errors
    }
    if (auth.currentUser) {
      await signOut(auth);
    }
  };

  const grantSubAdmin = async (
    email: string,
    name: string,
    note: string,
    allowBroadcast = true,
    roleLevel: AdminRoleLevel = 'sub_admin',
    customPermissions?: MenuPermissionMap
  ) => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim().slice(0, 40);
    const cleanNote = note.trim().slice(0, 120);
    if (!cleanEmail || !cleanName) return;
    if (cleanEmail === MAIN_ADMIN_EMAIL.toLowerCase()) {
      throw new Error('최초 대표 메인 관리자 계정은 별도로 등록할 수 없습니다.');
    }

    const path = `subadmins/${cleanEmail}`;
    try {
      const docPayload: Record<string, unknown> = {
        email: cleanEmail,
        name: cleanName,
        note: cleanNote,
        grantedBy: normalizedEmail || MAIN_ADMIN_EMAIL,
        active: true,
        roleLevel,
        broadcastAllowed:
          roleLevel === 'main_admin'
            ? true
            : customPermissions
            ? Boolean(customPermissions.tennis_broadcast)
            : allowBroadcast,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (roleLevel !== 'main_admin' && customPermissions) {
        docPayload.permissions = buildFullExplicitPermissions(customPermissions);
      }
      await setDoc(doc(db, 'subadmins', cleanEmail), docPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const saveStaffMenuPermissions = async (params: {
    email: string;
    name: string;
    note?: string;
    permissions: MenuPermissionMap;
  }) => {
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanName = params.name.trim().slice(0, 40);
    const cleanNote = (params.note ?? '직원별 권한 위임').trim().slice(0, 120);
    if (!cleanEmail || !cleanName) {
      throw new Error('Google 이메일 주소와 직원 이름이 필요합니다.');
    }
    if (cleanEmail === MAIN_ADMIN_EMAIL.toLowerCase()) {
      throw new Error('최초 대표 메인 관리자 계정은 항상 전체 권한을 보유합니다.');
    }

    const explicitPerms = buildFullExplicitPermissions(params.permissions);
    const hasAnyPerm = ALL_MENU_PERMISSION_KEYS.some((k) => explicitPerms[k]);
    const existing = subAdmins.find(
      (sa) => sa.email.trim().toLowerCase() === cleanEmail
    );

    if (existing?.roleLevel === 'main_admin') {
      throw new Error(
        '공동 메인 관리자 계정은 전체 권한을 보유합니다. 세부 권한을 제한하려면 먼저 권한·부관리자 관리에서 부관리자로 전환해 주세요.'
      );
    }

    const path = `subadmins/${cleanEmail}`;
    try {
      if (existing) {
        await updateDoc(doc(db, 'subadmins', cleanEmail), {
          name: cleanName,
          active: hasAnyPerm,
          roleLevel: 'sub_admin',
          broadcastAllowed: Boolean(explicitPerms.tennis_broadcast),
          permissions: explicitPerms,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'subadmins', cleanEmail), {
          email: cleanEmail,
          name: cleanName,
          note: cleanNote,
          grantedBy: normalizedEmail || MAIN_ADMIN_EMAIL,
          active: hasAnyPerm,
          roleLevel: 'sub_admin',
          broadcastAllowed: Boolean(explicitPerms.tennis_broadcast),
          permissions: explicitPerms,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(
        error,
        existing ? OperationType.UPDATE : OperationType.CREATE,
        path
      );
    }
  };

  const updateSubAdminRoleLevel = async (
    email: string,
    roleLevel: AdminRoleLevel
  ) => {
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail === MAIN_ADMIN_EMAIL.toLowerCase()) return;
    const path = `subadmins/${cleanEmail}`;
    try {
      const patch: Record<string, unknown> = {
        roleLevel,
        updatedAt: serverTimestamp(),
      };
      if (roleLevel === 'main_admin') {
        patch.broadcastAllowed = true;
      }
      await updateDoc(doc(db, 'subadmins', cleanEmail), patch);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const toggleSubAdminActive = async (email: string, active: boolean) => {
    const cleanEmail = email.trim().toLowerCase();
    const path = `subadmins/${cleanEmail}`;
    try {
      await updateDoc(doc(db, 'subadmins', cleanEmail), {
        active,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const toggleSubAdminBroadcast = async (
    email: string,
    allowBroadcast: boolean
  ) => {
    const cleanEmail = email.trim().toLowerCase();
    const path = `subadmins/${cleanEmail}`;
    const existing = subAdmins.find(
      (sa) => sa.email.trim().toLowerCase() === cleanEmail
    );
    try {
      const patch: Record<string, unknown> = {
        broadcastAllowed: allowBroadcast,
        updatedAt: serverTimestamp(),
      };
      if (existing?.permissions) {
        patch.permissions = {
          ...buildFullExplicitPermissions(existing.permissions),
          tennis_broadcast: allowBroadcast,
        };
      }
      await updateDoc(doc(db, 'subadmins', cleanEmail), patch);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const revokeSubAdmin = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const path = `subadmins/${cleanEmail}`;
    try {
      await deleteDoc(doc(db, 'subadmins', cleanEmail));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        staffSession,
        isAuthenticated,
        authReady,
        roleReady,
        role,
        isMainAdmin,
        isPrimaryMainAdmin,
        isEditor,
        canAccessBroadcast,
        permissions,
        grantedPermissionCount,
        hasPermission,
        adminDisplayName,
        subAdmins,
        authError,
        hasSheetsAccess,
        getIdToken,
        getSheetsAccessToken,
        connectGoogleSheets,
        clearSheetsAccessToken,
        loginWithGoogle,
        loginAsStaff,
        updateMyStaffPin,
        logout,
        grantSubAdmin,
        saveStaffMenuPermissions,
        updateSubAdminRoleLevel,
        toggleSubAdminActive,
        toggleSubAdminBroadcast,
        revokeSubAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
