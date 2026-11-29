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

/**
 * Firebase App Check (reCAPTCHA v3) — docs/ARCHITECTURE_V2.md §6.2.
 *
 * Initialised only when the owner has registered the web app in the
 * Firebase console and published the site key as
 * NEXT_PUBLIC_RECAPTCHA_SITE_KEY (an owner step; the secret key never
 * leaves the console). Without the env var this is a no-op and demo
 * mode is untouched. App Check raises the cost of scripted abuse of
 * Auth/Firestore before the budget layer is even reached; it is a
 * speed bump for bots, not an authorisation boundary — rules are.
 */
if (isFirebaseConfigured && app && typeof window !== 'undefined') {
  const recaptchaSiteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
  if (recaptchaSiteKey) {
    // Lazy import: app-check is browser-only weight and must not enter
    // the server bundle's critical path.
    void import('firebase/app-check')
      .then(({ initializeAppCheck, ReCaptchaV3Provider }) => {
        try {
          initializeAppCheck(app!, {
            provider: new ReCaptchaV3Provider(recaptchaSiteKey),
            isTokenAutoRefreshEnabled: true,
          });
        } catch {
          /* already initialised (HMR / double-mount) — harmless */
        }
      })
      .catch(() => {
        /* App Check is best-effort; the app must run without it */
      });
  }
}

export { app, auth, db };
export { firebaseConfig };
