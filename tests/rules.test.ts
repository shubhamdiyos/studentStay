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
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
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

function userDoc(role: string, overrides: Record<string, unknown> = {}) {
  return {
    role,
    displayName: 'Test User',
    email: 'user@test.local',
    emailVerified: true,
    status: 'active',
    createdAt: TS,
    ...overrides,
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
    await setDoc(doc(db, 'users/student1'), userDoc('student', { phone: '+91 9812345678' }));
    await setDoc(doc(db, 'users/student2'), userDoc('student'));
    await setDoc(doc(db, 'users/hostA'), userDoc('host', { phone: '+91 9898989898' }));
    await setDoc(doc(db, 'users/hostB'), userDoc('host'));
    await setDoc(doc(db, 'users/admin1'), userDoc('admin'));
    await setDoc(doc(db, 'users/mod1'), userDoc('moderator'));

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

describe('listings: availability fields (Phase 2)', () => {
  it('lets a host set bedsAvailable / moveInFrom on a draft', async () => {
    await assertSucceeds(
      updateDoc(doc(hostADb, 'listings/L-draft'), {
        bedsAvailable: 3,
        moveInFrom: '2026-12-01',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('lets a host update availability on a published listing without re-review', async () => {
    // Availability is deliberately NOT a substantive field: beds filling
    // up must not pull a live listing back into the moderation queue.
    await assertSucceeds(
      updateDoc(doc(hostADb, 'listings/L-published'), {
        bedsAvailable: 0,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('denies an out-of-range bedsAvailable', async () => {
    await assertFails(
      updateDoc(doc(hostADb, 'listings/L-draft'), {
        bedsAvailable: 9999,
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('reviews: aggregate write path (Phase 2)', () => {
  const review = {
    authorName: 'Student One',
    programme: 'MCA',
    rating: 5,
    text: 'Quiet, clean, and the food is honest.',
    status: 'published',
    stayVerified: false,
    createdAt: serverTimestamp(),
  };
  // Seeded L-published aggregates: ratingAvg 4.2, ratingCount 10, ratingSum 42.

  it('lets an author create a review and adjust the aggregates by its delta in one batch', async () => {
    const batch = writeBatch(studentDb);
    batch.set(doc(studentDb, 'listings/L-published/reviews/student1'), review);
    batch.update(doc(studentDb, 'listings/L-published'), {
      ratingCount: 11,
      ratingSum: 47,
      ratingAvg: 4.3, // 47 / 11 = 4.27…, stored at the displayed 1 d.p.
    });
    await assertSucceeds(batch.commit());
  });

  it('denies an aggregate bump that exceeds the author’s own review delta', async () => {
    const batch = writeBatch(studentDb);
    batch.set(doc(studentDb, 'listings/L-published/reviews/student1'), review);
    batch.update(doc(studentDb, 'listings/L-published'), {
      ratingCount: 15,
      ratingSum: 67,
      ratingAvg: 4.5,
    });
    await assertFails(batch.commit());
  });

  it('denies an aggregate write from a user with no review in the transaction', async () => {
    await assertFails(
      updateDoc(doc(student2Db, 'listings/L-published'), {
        ratingCount: 11,
        ratingSum: 47,
        ratingAvg: 4.3,
      }),
    );
  });

  it('denies an inflated ratingAvg even when count and sum move correctly', async () => {
    const batch = writeBatch(studentDb);
    batch.set(doc(studentDb, 'listings/L-published/reviews/student1'), review);
    batch.update(doc(studentDb, 'listings/L-published'), {
      ratingCount: 11,
      ratingSum: 47,
      ratingAvg: 5.0,
    });
    await assertFails(batch.commit());
  });

  it('lets an author edit their rating with the matching aggregate delta', async () => {
    await testEnv.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'listings/L-published/reviews/student1'), {
        ...review,
        // Inside the 7-day edit window the rules enforce (request.time
        // in the emulator is the real wall clock).
        createdAt: Timestamp.fromDate(new Date(Date.now() - 3600_000)),
      });
      await updateDoc(doc(ctx.firestore(), 'listings/L-published'), {
        ratingCount: 11,
        ratingSum: 47,
        ratingAvg: 4.3,
      });
    });
    const batch = writeBatch(studentDb);
    batch.update(doc(studentDb, 'listings/L-published/reviews/student1'), {
      rating: 3,
      text: 'Revised after a month here.',
      editedAt: serverTimestamp(),
    });
    batch.update(doc(studentDb, 'listings/L-published'), {
      ratingCount: 11,
      ratingSum: 45,
      ratingAvg: 4.1, // 45 / 11 = 4.09…
    });
    await assertSucceeds(batch.commit());
  });
});

describe('messages: phone-share system messages (Phase 2)', () => {
  const thread = 'enquiries/L-published__student1/messages';

  it('lets a participant share the number on their own user document', async () => {
    await assertSucceeds(
      addDoc(collection(studentDb, thread), {
        senderId: 'student1',
        kind: 'system',
        systemKind: 'phone_share',
        phone: '+91 9812345678',
        text: 'Shared their phone number.',
        createdAt: serverTimestamp(),
      }),
    );
  });

  it('denies sharing a number that is not the sender’s own', async () => {
    await assertFails(
      addDoc(collection(studentDb, thread), {
        senderId: 'student1',
        kind: 'system',
        systemKind: 'phone_share',
        phone: '+91 9898989898', // the host's number
        text: 'Shared their phone number.',
        createdAt: serverTimestamp(),
      }),
    );
  });

  it('denies arbitrary client-written system messages', async () => {
    await assertFails(
      addDoc(collection(studentDb, thread), {
        senderId: 'student1',
        kind: 'system',
        text: 'StudentStay: you won a prize.',
        createdAt: serverTimestamp(),
      }),
    );
  });

  it('denies a phone share from a non-participant', async () => {
    await assertFails(
      addDoc(collection(student2Db, thread), {
        senderId: 'student2',
        kind: 'system',
        systemKind: 'phone_share',
        phone: '+91 9812345678',
        text: 'Shared their phone number.',
        createdAt: serverTimestamp(),
      }),
    );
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

/* ------------------------------------------------------------------ */
/* Phase 4: moderator tier, visits, host verification, blocks,        */
/* saved searches, hub field.                                         */
/* ------------------------------------------------------------------ */

describe('phase 4: moderator tier', () => {
  const modDb = () => testEnv.authenticatedContext('mod1', { email: 'mod@test.local', email_verified: true }).firestore();

  it('lets a moderator approve a pending listing', async () => {
    await assertSucceeds(
      updateDoc(doc(modDb(), 'listings/L-pending'), {
        status: 'published',
        publishedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('denies a moderator changing the verified flag', async () => {
    await assertFails(
      updateDoc(doc(modDb(), 'listings/L-published'), {
        verified: true,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('denies a moderator editing listing content', async () => {
    await assertFails(
      updateDoc(doc(modDb(), 'listings/L-pending'), {
        title: 'Moderator rewrite',
        status: 'published',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('denies a moderator suspending a user; an admin can', async () => {
    await assertFails(updateDoc(doc(modDb(), 'users/student1'), { status: 'suspended' }));
    await assertSucceeds(updateDoc(doc(adminDb, 'users/student1'), { status: 'suspended' }));
  });

  it('lets staff read the reports queue but not students', async () => {
    await testEnv.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'reports/R1'), {
        reporterId: 'student2', targetType: 'user', targetId: 'hostA', reason: 'Other',
        status: 'open', createdAt: TS,
      });
    });
    await assertSucceeds(getDocs(collection(modDb(), 'reports')));
    await assertFails(getDocs(collection(studentDb, 'reports')));
  });
});

describe('phase 4: visits', () => {
  const visit = {
    listingId: 'L-published',
    listingTitle: 'Test PG near Gate 1',
    studentId: 'student1',
    hostId: 'hostA',
    status: 'requested',
    date: '2026-12-05',
    windowLabel: 'Sat 11am-1pm',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  it('lets a student request a visit on a published listing', async () => {
    await assertSucceeds(setDoc(doc(studentDb, 'visits/V1'), visit));
  });

  it('denies a visit naming the wrong host', async () => {
    await assertFails(setDoc(doc(studentDb, 'visits/V2'), { ...visit, hostId: 'hostB' }));
  });

  it('denies a visit on a non-published listing', async () => {
    await assertFails(setDoc(doc(studentDb, 'visits/V3'), { ...visit, listingId: 'L-draft' }));
  });

  it('lets the host confirm; the student cannot confirm', async () => {
    await setDoc(doc(studentDb, 'visits/V4'), visit);
    await assertFails(updateDoc(doc(studentDb, 'visits/V4'), { status: 'confirmed', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(hostADb, 'visits/V4'), { status: 'confirmed', updatedAt: serverTimestamp() }));
  });

  it('lets the student cancel before confirmation, not after', async () => {
    await setDoc(doc(studentDb, 'visits/V5'), visit);
    await assertSucceeds(updateDoc(doc(studentDb, 'visits/V5'), { status: 'cancelled', updatedAt: serverTimestamp() }));
    await setDoc(doc(studentDb, 'visits/V6'), visit);
    await updateDoc(doc(hostADb, 'visits/V6'), { status: 'confirmed', updatedAt: serverTimestamp() });
    await assertFails(updateDoc(doc(studentDb, 'visits/V6'), { status: 'cancelled', updatedAt: serverTimestamp() }));
  });

  it('keeps visits participant-only', async () => {
    await setDoc(doc(studentDb, 'visits/V7'), visit);
    await assertSucceeds(getDoc(doc(hostADb, 'visits/V7')));
    await assertFails(getDoc(doc(hostBDb, 'visits/V7')));
    await assertFails(getDoc(doc(student2Db, 'visits/V7')));
  });
});

describe('phase 4: host verification privacy', () => {
  it('keeps the private verification subdoc self + admin only', async () => {
    await assertSucceeds(
      setDoc(doc(hostADb, 'users/hostA/private/verification'), {
        idType: 'Aadhaar', idLast4: '4321', declaration: true, submittedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(getDoc(doc(hostADb, 'users/hostA/private/verification')));
    await assertSucceeds(getDoc(doc(adminDb, 'users/hostA/private/verification')));
    await assertFails(getDoc(doc(hostBDb, 'users/hostA/private/verification')));
    await assertFails(getDoc(doc(studentDb, 'users/hostA/private/verification')));
  });

  it('rejects a full-length ID number in the private subdoc', async () => {
    await assertFails(
      setDoc(doc(hostADb, 'users/hostA/private/verification'), {
        idType: 'Aadhaar', idLast4: '123456789012', declaration: true, submittedAt: serverTimestamp(),
      }),
    );
  });

  it('lets staff reject a verification but only admins approve', async () => {
    const modDb = testEnv.authenticatedContext('mod1', { email: 'mod@test.local', email_verified: true }).firestore();
    await assertSucceeds(
      setDoc(doc(hostADb, 'hostVerifications/hostA'), {
        hostId: 'hostA', hostName: 'Host A', idType: 'Aadhaar', status: 'pending',
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(modDb, 'hostVerifications/hostA'), {
        status: 'approved', decidedBy: 'mod1', decidedAt: serverTimestamp(), updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(adminDb, 'hostVerifications/hostA'), {
        status: 'approved', decidedBy: 'admin1', decidedAt: serverTimestamp(), updatedAt: serverTimestamp(),
      }),
    );
    // Admin approval path also badges the user document.
    await assertSucceeds(
      updateDoc(doc(adminDb, 'users/hostA'), { verifiedHost: true, verifiedHostAt: serverTimestamp() }),
    );
    await assertFails(
      updateDoc(doc(modDb, 'users/hostA'), { verifiedHost: true }),
    );
  });
});

describe('phase 4: blocks stop messages', () => {
  const thread = 'enquiries/L-published__student1/messages';
  const textMsg = (db: TestFirestore, senderId: string) =>
    addDoc(collection(db, thread), {
      senderId, kind: 'text', text: 'Hello, is this available?', createdAt: serverTimestamp(),
    });

  it('denies a sender the other participant has blocked', async () => {
    await assertSucceeds(textMsg(studentDb, 'student1'));
    await assertSucceeds(
      setDoc(doc(hostADb, 'users/hostA/blocks/student1'), { createdAt: serverTimestamp() }),
    );
    await assertFails(textMsg(studentDb, 'student1'));
    // The blocker can still write.
    await assertSucceeds(textMsg(hostADb, 'hostA'));
  });

  it('keeps block lists owner-only', async () => {
    await assertFails(getDoc(doc(studentDb, 'users/hostA/blocks/student1')));
    await assertFails(
      setDoc(doc(studentDb, 'users/hostA/blocks/hostB'), { createdAt: serverTimestamp() }),
    );
  });
});

describe('phase 4: saved searches + hub field', () => {
  it('keeps saved searches owner-only', async () => {
    await assertSucceeds(
      addDoc(collection(studentDb, 'users/student1/savedSearches'), {
        query: 'girls pg with food', baselineIds: ['L-published'], createdAt: serverTimestamp(),
      }),
    );
    await assertFails(getDocs(collection(student2Db, 'users/student1/savedSearches')));
  });

  it('accepts hubId on a host draft', async () => {
    await assertSucceeds(
      setDoc(doc(hostADb, 'listings/L-hub'), newDraft('hostA', { hubId: 'amity-noida' })),
    );
  });
});
