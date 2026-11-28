/**
 * Firestore security-rules suite (docs/ARCHITECTURE_V2.md §5.4).
 *
 * Runs against the Firestore emulator — never a live project:
 *
 *   JAVA_HOME=~/workspace/tools/jdk-21.0.13+9 \
 *   ~/workspace/studentstay/tools/node_modules/.bin/firebase emulators:exec \
 *     --only firestore --project demo-studentstay "npm run test:rules"
 *
 * (emulators:exec exports FIRESTORE_EMULATOR_HOST for the child process;
 * the fallback below matches firebase.json when running vitest directly
 * against an already-running emulator.)
 *
 * Sandbox note (this VM only): the sandbox intercepts JVM IPv4 loopback,
 * which breaks the emulator's internal channels when it binds 127.0.0.1
 * (every request returns 503 "Network closed for unknown reason"), and
 * the JS SDK cannot parse a bracketed IPv6 host for gRPC. The working
 * local recipe is: start the emulator bound to ::1 (temp --config with
 * emulators.firestore.host "::1", JAVA_TOOL_OPTIONS pointing at an
 * IPv6 hosts file), run a small Node TCP relay 127.0.0.1:8181 ->
 * [::1]:8180, and run vitest with FIRESTORE_EMULATOR_HOST=127.0.0.1:8181
 * and the proxy env vars unset. Verified 2026-11-28: 19/19 pass in ~7 s.
 */

import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  Timestamp,
} from 'firebase/firestore';

/** The Firestore handle the test contexts hand out (the library's own
 *  type — structurally the modular SDK, but not identical to it). */
type TestFirestore = ReturnType<RulesTestContext['firestore']>;
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8180';
// Split on the LAST colon so bracketed IPv6 hosts ("[::1]:8180") parse.
const splitAt = EMULATOR.lastIndexOf(':');
const rawHost = EMULATOR.slice(0, splitAt);
const emulatorPort = EMULATOR.slice(splitAt + 1);
// emulators:exec exports "localhost", which may resolve to ::1 while the
// emulator binds 127.0.0.1 (firebase.json) — pin the IPv4 loopback.
const emulatorHost = rawHost === 'localhost' ? '127.0.0.1' : rawHost;

let testEnv: RulesTestEnvironment;
let studentDb: TestFirestore;
let student2Db: TestFirestore;
let hostADb: TestFirestore;
let hostBDb: TestFirestore;
let adminDb: TestFirestore;
let anonDb: TestFirestore;

const TS = Timestamp.fromDate(new Date('2026-11-01T00:00:00Z'));

function userDoc(role: string) {
  return {
    role,
    displayName: 'Test User',
    email: 'user@test.local',
    emailVerified: true,
    status: 'active',
    createdAt: TS,
  };
}

function listingDoc(overrides: Record<string, unknown> = {}) {
  return {
    hostId: 'hostA',
    status: 'published',
    title: 'Test PG near Gate 1',
    description: 'A complete, valid listing description used by the rules test suite.',
    type: 'PG',
    gender: 'Co-ed',
    furnishing: 'Semi Furnished',
    occupancy: 2,
    price: 8000,
    amenities: ['wifi', 'food'],
    area: 'Alpha I',
    location: { lat: 28.4701, lng: 77.4998, geohash: 'ttp1gwcdk' },
    distanceKm: 1.76,
    photos: ['https://example.com/a.jpg', 'https://example.com/b.jpg', 'https://example.com/c.jpg'],
    hostDisplayName: 'Host A',
    hostRole: 'PG owner',
    hostSince: 2021,
    ratingAvg: 4.2,
    ratingCount: 10,
    ratingSum: 42,
    verified: false,
    reportCount: 0,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  };
}

/** A draft exactly as the host client would write it (server timestamps). */
function newDraft(hostId: string, overrides: Record<string, unknown> = {}) {
  return listingDoc({
    hostId,
    status: 'draft',
    ratingAvg: 0,
    ratingCount: 0,
    ratingSum: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  });
}

async function seed() {
  await testEnv.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/student1'), userDoc('student'));
    await setDoc(doc(db, 'users/student2'), userDoc('student'));
    await setDoc(doc(db, 'users/hostA'), userDoc('host'));
    await setDoc(doc(db, 'users/hostB'), userDoc('host'));
    await setDoc(doc(db, 'users/admin1'), userDoc('admin'));

    await setDoc(doc(db, 'listings/L-published'), listingDoc());
    await setDoc(doc(db, 'listings/L-pub2'), listingDoc({ title: 'Second published PG' }));
    await setDoc(doc(db, 'listings/L-pub-edit'), listingDoc({ title: 'Editable published PG' }));
    await setDoc(doc(db, 'listings/L-draft'), listingDoc({ status: 'draft' }));
    await setDoc(doc(db, 'listings/L-pending'), listingDoc({ status: 'pending_review' }));

    await setDoc(doc(db, 'listings/L-published/private/details'), {
      addressLine: 'House 12, Alpha I, Greater Noida',
      hostPhone: '+91 9000000000',
      landmarkNotes: 'Opposite the water tank',
    });

    await setDoc(doc(db, 'enquiries/L-published__student1'), {
      listingId: 'L-published',
      studentId: 'student1',
      hostId: 'hostA',
      status: 'open',
      listingSnapshot: { title: 'Test PG near Gate 1', price: 8000, photo: 'https://example.com/a.jpg' },
      createdAt: TS,
      lastMessageAt: TS,
    });
  });
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-studentstay',
    firestore: {
      rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'),
      host: emulatorHost,
      port: Number(emulatorPort),
    },
  });
  studentDb = testEnv
    .authenticatedContext('student1', { email: 'student1@test.local', email_verified: true })
    .firestore();
  student2Db = testEnv
    .authenticatedContext('student2', { email: 'student2@test.local', email_verified: true })
    .firestore();
  hostADb = testEnv
    .authenticatedContext('hostA', { email: 'hosta@test.local', email_verified: true })
    .firestore();
  hostBDb = testEnv
    .authenticatedContext('hostB', { email: 'hostb@test.local', email_verified: true })
    .firestore();
  adminDb = testEnv
    .authenticatedContext('admin1', { email: 'admin@test.local', email_verified: true })
    .firestore();
  anonDb = testEnv.unauthenticatedContext().firestore();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seed();
});

afterAll(async () => {
  await testEnv.cleanup();
});

/* ------------------------------------------------------------------ */

describe('listings: roles and lifecycle', () => {
  it('denies unauthenticated writes', async () => {
    await assertFails(setDoc(doc(anonDb, 'listings/nope'), newDraft('hostA')));
    await assertFails(setDoc(doc(anonDb, 'users/anon'), userDoc('student')));
  });

  it('lets anyone read a published listing, but not a draft', async () => {
    await assertSucceeds(getDoc(doc(anonDb, 'listings/L-published')));
    await assertFails(getDoc(doc(anonDb, 'listings/L-draft')));
  });

  it('denies a student creating a listing', async () => {
    await assertFails(setDoc(doc(studentDb, 'listings/student-listing'), newDraft('student1')));
  });

  it('lets a host create a draft', async () => {
    await assertSucceeds(setDoc(doc(hostADb, 'listings/host-draft'), newDraft('hostA')));
  });

  it('denies a host publishing — neither at create nor by transition', async () => {
    await assertFails(
      setDoc(doc(hostADb, 'listings/host-published'), newDraft('hostA', { status: 'published' })),
    );
    await assertFails(
      updateDoc(doc(hostADb, 'listings/L-draft'), {
        status: 'published',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('lets an admin publish a listing under review', async () => {
    await assertSucceeds(
      updateDoc(doc(adminDb, 'listings/L-pending'), {
        status: 'published',
        publishedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("denies a host editing another host's listing", async () => {
    await assertFails(
      updateDoc(doc(hostBDb, 'listings/L-draft'), {
        title: 'Hijacked title',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('forces substantive edits to a published listing back through review', async () => {
    // Price change while staying published: denied.
    await assertFails(
      updateDoc(doc(hostADb, 'listings/L-pub-edit'), {
        price: 9500,
        updatedAt: serverTimestamp(),
      }),
    );
    // The same change sent to pending_review: allowed.
    await assertSucceeds(
      updateDoc(doc(hostADb, 'listings/L-pub-edit'), {
        price: 9500,
        status: 'pending_review',
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('listings/{id}/private/details', () => {
  const detailsRef = (db: TestFirestore) => doc(db, 'listings/L-published/private/details');

  it('is readable by the owner host', async () => {
    await assertSucceeds(getDoc(detailsRef(hostADb)));
  });

  it('is denied to a stranger', async () => {
    await assertFails(getDoc(detailsRef(student2Db)));
    await assertFails(getDoc(detailsRef(hostBDb)));
    await assertFails(getDoc(detailsRef(anonDb)));
  });

  it('is readable by the enquiry participant', async () => {
    await assertSucceeds(getDoc(detailsRef(studentDb)));
  });
});

describe('listings/{id}/reviews', () => {
  const review = {
    authorName: 'Student One',
    programme: 'MCA',
    rating: 5,
    text: 'Quiet, clean, and the food is honest.',
    status: 'published',
    stayVerified: false,
    createdAt: serverTimestamp(),
  };

  it('requires the review doc id to equal the author uid', async () => {
    await assertFails(
      setDoc(doc(studentDb, 'listings/L-published/reviews/student2'), review),
    );
    await assertSucceeds(
      setDoc(doc(studentDb, 'listings/L-published/reviews/student1'), review),
    );
  });

  it('denies a review on an unpublished listing', async () => {
    await assertFails(
      setDoc(doc(studentDb, 'listings/L-draft/reviews/student1'), review),
    );
  });
});

describe('users', () => {
  it('denies list queries on the users collection — for students and admins alike', async () => {
    await assertFails(getDocs(collection(studentDb, 'users')));
    await assertFails(getDocs(collection(adminDb, 'users')));
  });

  it('denies self-escalation to admin', async () => {
    await assertFails(updateDoc(doc(studentDb, 'users/student1'), { role: 'admin' }));
  });

  it('allows the one documented self-service upgrade: student → host', async () => {
    await assertSucceeds(updateDoc(doc(studentDb, 'users/student1'), { role: 'host' }));
  });

  it("denies reading another user's document (phone lives there)", async () => {
    await assertFails(getDoc(doc(studentDb, 'users/hostA')));
    await assertSucceeds(getDoc(doc(studentDb, 'users/student1')));
  });
});

describe('enquiries', () => {
  const enquiry = {
    listingId: 'L-pub2',
    studentId: 'student1',
    hostId: 'hostA',
    status: 'open',
    listingSnapshot: { title: 'Second published PG', price: 8000, photo: 'https://example.com/a.jpg' },
    createdAt: serverTimestamp(),
    lastMessageAt: serverTimestamp(),
  };

  it('enforces the deterministic id {listingId}__{studentId}', async () => {
    await assertFails(setDoc(doc(studentDb, 'enquiries/some-random-id'), enquiry));
    await assertSucceeds(setDoc(doc(studentDb, 'enquiries/L-pub2__student1'), enquiry));
  });

  it('keeps threads participant-only — even admins cannot read them', async () => {
    await assertSucceeds(getDoc(doc(studentDb, 'enquiries/L-published__student1')));
    await assertSucceeds(getDoc(doc(hostADb, 'enquiries/L-published__student1')));
    await assertFails(getDoc(doc(student2Db, 'enquiries/L-published__student1')));
    await assertFails(getDoc(doc(adminDb, 'enquiries/L-published__student1')));
  });
});
