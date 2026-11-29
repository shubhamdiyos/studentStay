/**
 * StudentStay authentication.
 *
 * Two modes, switched by `isFirebaseConfigured` (src/lib/firebase/config.ts):
 *
 * - Configured: Firebase Authentication (e-mail/password + Google). The
 *   first sign-in creates `users/{uid}` in Firestore with role 'student'
 *   (docs/ARCHITECTURE_V2.md §7 — roles are role *documents*, not custom
 *   claims). The profile document is merged into the `User` object the UI
 *   consumes, so role/status/phone come from Firestore, read fresh.
 *
 * - Not configured (demo mode): a local, browser-only fallback so the
 *   site runs end-to-end with no Firebase project. Accounts live in
 *   localStorage on this device only and the UI labels the mode as a
 *   demo. There are no built-in credentials of any kind.
 *
 * Nothing in this module logs e-mail addresses, passwords or sign-in
 * events (THREAT_MODEL standing rule).
 */

import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  GoogleAuthProvider,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from './config';

export type UserRole = 'student' | 'host' | 'moderator' | 'admin';

/** Roles that may work the moderation/reports queues (Phase 4). */
export function canModerate(role: UserRole): boolean {
  return role === 'moderator' || role === 'admin';
}
export type UserStatus = 'active' | 'suspended';

export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  role: UserRole;
  status: UserStatus;
  phone?: string;
  university?: string;
  programme?: string;
  /** Host verification (Phase 4): set by an admin only, after the
   *  verification queue approves the host's request. */
  verifiedHost?: boolean;
  verifiedHostAt?: string | null;
  /** True when this session comes from the local demo fallback. */
  isDemo?: boolean;
}

export interface AuthResult {
  user: User | null;
  error: string | null;
}

/* ------------------------------------------------------------------ */
/* Error mapping — uniform messages, no account enumeration          */
/* (THREAT_MODEL Flow 1).                                            */
/* ------------------------------------------------------------------ */

function friendlyAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid credentials. Please check your email and password and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password is too weak — use at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts in a row. Please wait a little and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled before it finished.';
    case 'auth/network-request-failed':
      return 'Network problem — check your connection and try again.';
    case 'auth/user-disabled':
      return 'This account has been suspended. Please contact the StudentStay team.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

/* ------------------------------------------------------------------ */
/* Profile document (users/{uid})                                    */
/* ------------------------------------------------------------------ */

interface UserDocData {
  role?: UserRole;
  displayName?: string;
  email?: string;
  emailVerified?: boolean;
  status?: UserStatus;
  phone?: string;
  university?: string;
  programme?: string;
  verifiedHost?: boolean;
  verifiedHostAt?: unknown;
}

function mergeUser(fbUser: FirebaseUser, data: UserDocData | null): User {
  return {
    uid: fbUser.uid,
    email: fbUser.email,
    displayName: data?.displayName ?? fbUser.displayName,
    photoURL: fbUser.photoURL,
    emailVerified: fbUser.emailVerified,
    role: data?.role ?? 'student',
    status: data?.status ?? 'active',
    phone: data?.phone,
    university: data?.university,
    programme: data?.programme,
    verifiedHost: data?.verifiedHost ?? false,
    verifiedHostAt:
      data?.verifiedHostAt && typeof data.verifiedHostAt === 'object' && 'toDate' in (data.verifiedHostAt as object)
        ? ((data.verifiedHostAt as { toDate: () => Date }).toDate().toISOString())
        : (data?.verifiedHostAt as string | null | undefined) ?? null,
  };
}

/** Read `users/{uid}`; create it (role 'student') on first sign-in. */
async function ensureUserProfile(fbUser: FirebaseUser, displayNameOverride?: string): Promise<User> {
  if (!db) return mergeUser(fbUser, null);
  const ref = doc(db, 'users', fbUser.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return mergeUser(fbUser, snap.data() as UserDocData);
    }
    const initial: UserDocData & { createdAt: ReturnType<typeof serverTimestamp> } = {
      role: 'student',
      displayName: displayNameOverride ?? fbUser.displayName ?? fbUser.email?.split('@')[0] ?? 'Student',
      email: fbUser.email ?? '',
      emailVerified: fbUser.emailVerified,
      status: 'active',
      createdAt: serverTimestamp(),
    };
    await setDoc(ref, initial);
    return mergeUser(fbUser, initial);
  } catch {
    // Rules or network denied the profile read/write; the auth session
    // itself is valid, so surface the user with default role fields.
    return mergeUser(fbUser, null);
  }
}

/* ------------------------------------------------------------------ */
/* Demo mode (no Firebase project configured)                        */
/* ------------------------------------------------------------------ */

const DEMO_ACCOUNTS_KEY = 'studentstay.demo.accounts';
const DEMO_SESSION_KEY = 'studentstay.demo.session';

interface DemoAccount {
  uid: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  phone?: string;
  university?: string;
  programme?: string;
}

type DemoListener = (user: User | null) => void;
const demoListeners = new Set<DemoListener>();

function demoReadAccounts(): Record<string, DemoAccount> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(DEMO_ACCOUNTS_KEY) ?? '{}') as Record<string, DemoAccount>;
  } catch {
    return {};
  }
}

function demoWriteAccounts(accounts: Record<string, DemoAccount>): void {
  try {
    localStorage.setItem(DEMO_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch { /* private mode — demo accounts simply won't persist */ }
}

function demoToUser(account: DemoAccount): User {
  return {
    uid: account.uid,
    email: account.email,
    displayName: account.name,
    photoURL: `https://picsum.photos/seed/${encodeURIComponent(account.name)}/80/80`,
    emailVerified: true,
    role: account.role,
    status: 'active',
    phone: account.phone,
    university: account.university,
    programme: account.programme,
    isDemo: true,
  };
}

function demoCurrentAccount(): DemoAccount | null {
  if (typeof window === 'undefined') return null;
  try {
    const email = localStorage.getItem(DEMO_SESSION_KEY);
    if (!email) return null;
    return demoReadAccounts()[email] ?? null;
  } catch {
    return null;
  }
}

function demoNotify(): void {
  const account = demoCurrentAccount();
  const user = account ? demoToUser(account) : null;
  demoListeners.forEach(listener => listener(user));
}

function demoSetSession(email: string | null): void {
  try {
    if (email) localStorage.setItem(DEMO_SESSION_KEY, email);
    else localStorage.removeItem(DEMO_SESSION_KEY);
  } catch { /* ignore */ }
  demoNotify();
}

function demoSignUp(name: string, email: string, password: string): AuthResult {
  const key = email.toLowerCase();
  const accounts = demoReadAccounts();
  if (accounts[key]) {
    return { user: null, error: 'An account with this email already exists. Try signing in instead.' };
  }
  const account: DemoAccount = {
    uid: `demo_${Math.abs([...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7))}`,
    name,
    email: key,
    password,
    role: 'student',
  };
  accounts[key] = account;
  demoWriteAccounts(accounts);
  demoSetSession(key);
  return { user: demoToUser(account), error: null };
}

function demoSignIn(email: string, password: string): AuthResult {
  const account = demoReadAccounts()[email.toLowerCase()];
  if (!account || account.password !== password) {
    return { user: null, error: 'Invalid credentials. Please check your email and password and try again.' };
  }
  demoSetSession(account.email);
  return { user: demoToUser(account), error: null };
}

/* ------------------------------------------------------------------ */
/* Public API (same shape the forms have always consumed)            */
/* ------------------------------------------------------------------ */

export const signUpWithEmail = async (
  name: string,
  email: string,
  password: string,
): Promise<AuthResult> => {
  if (!name || !email || !password || password.length < 6) {
    return { user: null, error: 'Please provide your name, a valid email, and a password of at least 6 characters.' };
  }
  if (!isFirebaseConfigured || !auth) return demoSignUp(name, email, password);
  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(credential.user, { displayName: name });
    const user = await ensureUserProfile(credential.user, name);
    return { user, error: null };
  } catch (error) {
    return { user: null, error: friendlyAuthError(error) };
  }
};

export const signInWithEmail = async (email: string, password: string): Promise<AuthResult> => {
  if (!isFirebaseConfigured || !auth) return demoSignIn(email, password);
  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const user = await ensureUserProfile(credential.user);
    return { user, error: null };
  } catch (error) {
    return { user: null, error: friendlyAuthError(error) };
  }
};

export const signInWithGoogle = async (): Promise<AuthResult> => {
  if (!isFirebaseConfigured || !auth) {
    // Demo mode has no Google backend; sign in with a clearly local demo
    // account so the flow can be exercised end-to-end.
    const accounts = demoReadAccounts();
    const email = 'demo.google@studentstay.local';
    if (!accounts[email]) {
      accounts[email] = {
        uid: 'demo_google',
        name: 'Demo Google User',
        email,
        password: '',
        role: 'student',
      };
      demoWriteAccounts(accounts);
    }
    demoSetSession(email);
    return { user: demoToUser(accounts[email]), error: null };
  }
  try {
    const credential = await signInWithPopup(auth, new GoogleAuthProvider());
    const user = await ensureUserProfile(credential.user);
    return { user, error: null };
  } catch (error) {
    return { user: null, error: friendlyAuthError(error) };
  }
};

export const signOutUser = async (): Promise<{ error: string | null }> => {
  if (!isFirebaseConfigured || !auth) {
    demoSetSession(null);
    return { error: null };
  }
  try {
    await signOut(auth);
    return { error: null };
  } catch (error) {
    return { error: friendlyAuthError(error) };
  }
};

/** Firebase's built-in reset flow. The response is identical whether or
 *  not the account exists (no enumeration). */
export const resetPassword = async (email: string): Promise<{ error: string | null }> => {
  if (!email) return { error: 'Enter your email above first, then tap “Forgot password?” again.' };
  if (!isFirebaseConfigured || !auth) {
    // Demo mode has no mailer; respond exactly as the real flow would.
    return { error: null };
  }
  try {
    await sendPasswordResetEmail(auth, email);
    return { error: null };
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';
    // A missing account must look identical to a sent reset.
    if (code === 'auth/user-not-found') return { error: null };
    return { error: friendlyAuthError(error) };
  }
};

export interface ProfileUpdate {
  displayName?: string;
  phone?: string;
  university?: string;
  programme?: string;
}

/** Write profile fields to `users/{uid}` (rules enforce the field mask:
 *  role and status can never change through here). */
export const updateUserProfile = async (
  user: User,
  fields: ProfileUpdate,
): Promise<{ error: string | null }> => {
  const clean: ProfileUpdate = {};
  if (fields.displayName !== undefined) clean.displayName = fields.displayName.trim();
  if (fields.phone !== undefined) clean.phone = fields.phone.trim();
  if (fields.university !== undefined) clean.university = fields.university.trim();
  if (fields.programme !== undefined) clean.programme = fields.programme.trim();

  if (!isFirebaseConfigured || !db) {
    const accounts = demoReadAccounts();
    const account = user.email ? accounts[user.email.toLowerCase()] : undefined;
    if (!account) return { error: 'Your demo session has expired. Please sign in again.' };
    Object.assign(account, {
      name: clean.displayName ?? account.name,
      phone: clean.phone,
      university: clean.university,
      programme: clean.programme,
    });
    demoWriteAccounts(accounts);
    demoNotify();
    return { error: null };
  }
  try {
    await updateDoc(doc(db, 'users', user.uid), { ...clean });
    if (clean.displayName && auth?.currentUser) {
      await updateProfile(auth.currentUser, { displayName: clean.displayName });
    }
    return { error: null };
  } catch {
    return { error: 'Could not save your details. Please try again.' };
  }
};

/** Self-service role upgrade student → host (ARCHITECTURE_V2 §7). The
 *  rules allow exactly this one role transition and no other. */
export const becomeHost = async (user: User): Promise<{ error: string | null }> => {
  if (user.role !== 'student') return { error: 'Only student accounts can become hosts.' };
  if (!isFirebaseConfigured || !db) {
    const accounts = demoReadAccounts();
    const account = user.email ? accounts[user.email.toLowerCase()] : undefined;
    if (!account) return { error: 'Your demo session has expired. Please sign in again.' };
    account.role = 'host';
    demoWriteAccounts(accounts);
    demoNotify();
    return { error: null };
  }
  try {
    await updateDoc(doc(db, 'users', user.uid), { role: 'host' });
    return { error: null };
  } catch {
    return { error: 'Could not upgrade your account. Please try again.' };
  }
};

/** Subscribe to auth state. The callback receives the merged profile
 *  (Firebase Auth user + Firestore role document), or null. */
export const onAuthChanged = (callback: (user: User | null) => void): (() => void) => {
  if (!isFirebaseConfigured || !auth) {
    demoListeners.add(callback);
    // Fire once with the persisted demo session, like the real listener.
    const timer = setTimeout(() => {
      const account = demoCurrentAccount();
      callback(account ? demoToUser(account) : null);
    }, 0);
    return () => {
      clearTimeout(timer);
      demoListeners.delete(callback);
    };
  }
  let profileUnsubscribe: (() => void) | null = null;
  const unsubscribe = onAuthStateChanged(auth, fbUser => {
    profileUnsubscribe?.();
    profileUnsubscribe = null;
    if (!fbUser) {
      callback(null);
      return;
    }
    void ensureUserProfile(fbUser).then(initial => {
      callback(initial);
      // Keep the profile live: role upgrades and profile edits reflect
      // without a reload (the auth listener alone would never refire).
      if (db) {
        profileUnsubscribe = onSnapshot(
          doc(db, 'users', fbUser.uid),
          snap => {
            if (snap.exists()) callback(mergeUser(fbUser, snap.data() as UserDocData));
          },
          () => { /* keep the last known profile on listener errors */ },
        );
      }
    });
  });
  return () => {
    profileUnsubscribe?.();
    unsubscribe();
  };
};
