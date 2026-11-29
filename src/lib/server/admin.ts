/**
 * Server-side Firebase Admin handle — deliberately narrow.
 *
 * Two capabilities, and only two:
 *
 * 1. **ID-token verification** (`verifyIdTokenSafe`). Initialising the
 *    Admin SDK with a project id only is enough to verify a token:
 *    verification checks the signature against Google's public
 *    certificates and the audience claim locally. No service-account
 *    secret is involved, which keeps docs/ARCHITECTURE_V2.md Principle 1
 *    (no privileged credentials in the deployment) intact.
 *
 * 2. **A Firestore handle for the AI gateway's counters/cache**
 *    (`getAdminFirestore`), returned only when the deployment actually
 *    provides credentials (Application Default Credentials via
 *    GOOGLE_APPLICATION_CREDENTIALS / FIREBASE_SERVICE_ACCOUNT_JSON) or
 *    an emulator host. Without them this returns null and the gateway
 *    falls back to its in-memory store — see rate-store.ts for what that
 *    means and why the failure mode stays fail-closed.
 *
 * This module is server-only by construction: it is imported solely from
 * the search server action, the /api/search route handler and tests.
 */

import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const projectId =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
  process.env.FIREBASE_PROJECT_ID ||
  process.env.GCLOUD_PROJECT ||
  undefined;

let app: App | null | undefined;

function adminApp(): App | null {
  if (app !== undefined) return app;
  if (!projectId) {
    app = null;
    return null;
  }
  if (getApps().length) {
    app = getApps()[0];
    return app;
  }
  try {
    const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    app = serviceAccountJson
      ? initializeApp({
          credential: cert(JSON.parse(serviceAccountJson)),
          projectId,
        })
      : initializeApp({ projectId });
  } catch {
    app = null;
  }
  return app;
}

/**
 * Verify a Firebase ID token and return the uid, or null for a missing,
 * malformed or expired token. A null result means "anonymous" — never an
 * exception path (docs/ARCHITECTURE_V2.md §7).
 */
export async function verifyIdTokenSafe(
  token: string | undefined,
): Promise<string | null> {
  if (!token) return null;
  const a = adminApp();
  if (!a) return null;
  try {
    const decoded = await getAuth(a).verifyIdToken(token);
    return decoded.uid;
  } catch {
    return null;
  }
}

/**
 * Firestore for server-side counters/cache, or null when this deployment
 * carries no Admin credentials (the gateway then uses its in-memory
 * store). Emulator runs count as credentialled: the Admin SDK talks to
 * FIRESTORE_EMULATOR_HOST without auth, which is how the gateway's
 * Firestore backend is exercised in tests.
 */
export function getAdminFirestore(): Firestore | null {
  const credentialled = Boolean(
    process.env.FIRESTORE_EMULATOR_HOST ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
  );
  if (!credentialled) return null;
  const a = adminApp();
  if (!a) return null;
  try {
    return getFirestore(a);
  } catch {
    return null;
  }
}
