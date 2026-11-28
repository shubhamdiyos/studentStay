import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

/**
 * Firebase client configuration.
 *
 * Values come from NEXT_PUBLIC_FIREBASE_* environment variables (see
 * .env.example). They are public project identifiers, not secrets, but
 * they stay in env so every deployment points at its own project.
 *
 * `isFirebaseConfigured` is the single switch between the live backend
 * and demo mode: when the env is absent (local development without a
 * project, previews, the offline evaluation harness), `app` / `auth` /
 * `db` are null and the app runs on the bundled seed dataset with a
 * clearly-labelled local demo auth. The deployed site must never break
 * for lack of env — every consumer checks this flag first.
 */
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const REQUIRED_KEYS = ['apiKey', 'authDomain', 'projectId', 'appId'] as const;

/** Placeholder values shipped in .env.example — copying the template
 *  verbatim must still count as "not configured". */
const PLACEHOLDER_VALUES = new Set([
  'your-project-id',
  'your-project.firebaseapp.com',
  'your-project.appspot.com',
]);

export const isFirebaseConfigured: boolean = REQUIRED_KEYS.every(key => {
  const value = firebaseConfig[key];
  return typeof value === 'string' && value.length > 0 && !PLACEHOLDER_VALUES.has(value);
});

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

if (isFirebaseConfigured) {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
}

export { app, auth, db };
export { firebaseConfig };
