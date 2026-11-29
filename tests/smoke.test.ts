/**
 * Phase 2 smoke journey — the full marketplace loop through the real
 * modular SDK against the Firestore emulator, with the production
 * rules enforced at every step:
 *
 *   host creates draft → host submits → admin publishes →
 *   student enquires → host replies → student shares phone →
 *   student reviews (aggregates move) → admin suspends (listing
 *   disappears from public reads)
 *
 * The write shapes mirror exactly what the client libraries send
 * (src/lib/host-listings.ts, src/lib/enquiries.ts, src/lib/reviews.ts,
 * src/lib/admin.ts) — this test is the evidence those shapes and the
 * rules agree.
 *
 * Run with the same emulator recipe as tests/rules.test.ts (see its
 * header): emulator on ::1, relay on 127.0.0.1:8181,
 * FIRESTORE_EMULATOR_HOST=127.0.0.1:8181, proxy vars unset.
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
  increment,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';

type TestFirestore = ReturnType<RulesTestContext['firestore']>;
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8180';
const splitAt = EMULATOR.lastIndexOf(':');
const rawHost = EMULATOR.slice(0, splitAt);
const emulatorPort = EMULATOR.slice(splitAt + 1);
const emulatorHost = rawHost === 'localhost' ? '127.0.0.1' : rawHost;

const TS = Timestamp.fromDate(new Date('2026-11-01T00:00:00Z'));
const LISTING_ID = 'smoke-listing';
const ENQUIRY_ID = `${LISTING_ID}__smoke-student`;

let testEnv: RulesTestEnvironment;
let studentDb: TestFirestore;
let hostDb: TestFirestore;
let adminDb: TestFirestore;
let anonDb: TestFirestore;

function userDoc(role: string, phone?: string) {
  return {
    role,
    displayName: 'Smoke User',
    email: 'smoke@test.local',
    emailVerified: true,
    status: 'active',
    createdAt: TS,
    ...(phone ? { phone } : {}),
  };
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
    .authenticatedContext('smoke-student', { email: 'student@test.local', email_verified: true })
    .firestore();
  hostDb = testEnv
    .authenticatedContext('smoke-host', { email: 'host@test.local', email_verified: true })
    .firestore();
  adminDb = testEnv
    .authenticatedContext('smoke-admin', { email: 'admin@test.local', email_verified: true })
    .firestore();
  anonDb = testEnv.unauthenticatedContext().firestore();

  await testEnv.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/smoke-student'), userDoc('student', '+91 9812345678'));
    await setDoc(doc(db, 'users/smoke-host'), userDoc('host', '+91 9898989898'));
    await setDoc(doc(db, 'users/smoke-admin'), userDoc('admin'));
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('smoke journey: draft → publish → enquiry → reply → review → suspend', () => {
  it('runs the whole loop with rules enforced', async () => {
    /* 1 — host creates a draft (the createHostListing shape) */
    await assertSucceeds(
      setDoc(doc(hostDb, 'listings', LISTING_ID), {
        hostId: 'smoke-host',
        status: 'draft',
        title: 'Smoke PG near Gate 1',
        description: 'A complete smoke-test listing description, long enough for review.',
        type: 'PG',
        gender: 'Co-ed',
        furnishing: 'Semi Furnished',
        occupancy: 2,
        price: 7500,
        deposit: 7500,
        billsIncluded: true,
        bedsAvailable: 4,
        amenities: ['wifi', 'food'],
        area: 'Alpha I',
        location: { lat: 28.4701, lng: 77.4998, geohash: 'ttp1gwcdk' },
        distanceKm: 1.76,
        photos: ['https://example.com/a.jpg', 'https://example.com/b.jpg', 'https://example.com/c.jpg'],
        hostDisplayName: 'Smoke Host',
        hostRole: 'Host',
        hostSince: 2026,
        verified: false,
        reportCount: 0,
        ratingAvg: 0,
        ratingCount: 0,
        ratingSum: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      setDoc(doc(hostDb, 'listings', LISTING_ID, 'private', 'details'), {
        addressLine: 'House 12, Alpha I, Greater Noida',
        hostPhone: '+91 9898989898',
        landmarkNotes: 'Opposite the water tank',
      }),
    );
    // A draft is invisible to the public.
    await assertFails(getDoc(doc(anonDb, 'listings', LISTING_ID)));

    /* 2 — host submits for review */
    await assertSucceeds(
      updateDoc(doc(hostDb, 'listings', LISTING_ID), {
        status: 'pending_review',
        updatedAt: serverTimestamp(),
      }),
    );

    /* 3 — admin publishes (+ audit log entry, as moderateListing does) */
    await assertSucceeds(
      updateDoc(doc(adminDb, 'listings', LISTING_ID), {
        status: 'published',
        publishedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      addDoc(collection(adminDb, 'auditLog'), {
        actorId: 'smoke-admin',
        action: 'listing.publish',
        targetType: 'listing',
        targetId: LISTING_ID,
        createdAt: serverTimestamp(),
      }),
    );
    const publishedSnap = await getDoc(doc(anonDb, 'listings', LISTING_ID));
    expect(publishedSnap.exists()).toBe(true);
    expect(publishedSnap.data()?.status).toBe('published');

    /* 4 — student enquires (the createEnquiry shape: thread doc first,
           then the first message — the message rule's participation
           check reads the thread with get(), which sees pre-batch
           state, so the two writes cannot travel in one batch) */
    await assertSucceeds(
      setDoc(doc(studentDb, 'enquiries', ENQUIRY_ID), {
      listingId: LISTING_ID,
      studentId: 'smoke-student',
      hostId: 'smoke-host',
      status: 'open',
      listingSnapshot: { title: 'Smoke PG near Gate 1', price: 7500, photo: 'https://example.com/a.jpg' },
      studentName: 'Smoke Student',
      hostName: 'Smoke Host',
        studentUnread: 0,
        hostUnread: 1,
        lastMessagePreview: 'Hi! Is a bed free from next month?',
        createdAt: serverTimestamp(),
        lastMessageAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      addDoc(collection(studentDb, 'enquiries', ENQUIRY_ID, 'messages'), {
        senderId: 'smoke-student',
        kind: 'text',
        text: 'Hi! Is a bed free from next month?',
        createdAt: serverTimestamp(),
      }),
    );

    // The participant student can now read the private address.
    await assertSucceeds(getDoc(doc(studentDb, 'listings', LISTING_ID, 'private', 'details')));

    /* 5 — host replies (the sendMessage batch shape; thread responds) */
    const replyBatch = writeBatch(hostDb);
    const replyRef = doc(collection(hostDb, 'enquiries', ENQUIRY_ID, 'messages'));
    replyBatch.set(replyRef, {
      senderId: 'smoke-host',
      kind: 'text',
      text: 'Yes — four beds free. Come by on Saturday?',
      createdAt: serverTimestamp(),
    });
    replyBatch.update(doc(hostDb, 'enquiries', ENQUIRY_ID), {
      lastMessageAt: serverTimestamp(),
      lastMessagePreview: 'Yes — four beds free. Come by on Saturday?',
      studentUnread: increment(1),
      status: 'responded',
    });
    await assertSucceeds(replyBatch.commit());
    const threadSnap = await getDoc(doc(studentDb, 'enquiries', ENQUIRY_ID));
    expect(threadSnap.data()?.status).toBe('responded');
    expect(threadSnap.data()?.studentUnread).toBe(1);

    /* 6 — student shares their phone number in-thread */
    await assertSucceeds(
      addDoc(collection(studentDb, 'enquiries', ENQUIRY_ID, 'messages'), {
        senderId: 'smoke-student',
        kind: 'system',
        systemKind: 'phone_share',
        phone: '+91 9812345678',
        text: 'Smoke Student shared their phone number.',
        createdAt: serverTimestamp(),
      }),
    );

    /* 7 — student reviews; aggregates move in the same transaction
           (the submitReview shape) */
    await assertSucceeds(
      runTransaction(studentDb, async tx => {
        const listingRef = doc(studentDb, 'listings', LISTING_ID);
        const reviewRef = doc(studentDb, 'listings', LISTING_ID, 'reviews', 'smoke-student');
        const listingSnap = await tx.get(listingRef);
        const listing = listingSnap.data() as { ratingCount: number; ratingSum: number };
        const ratingCount = listing.ratingCount + 1;
        const ratingSum = listing.ratingSum + 4;
        tx.set(reviewRef, {
          authorName: 'Smoke Student',
          programme: 'MCA',
          rating: 4,
          text: 'Stayed a month during the smoke test. Honest food, quiet rooms.',
          status: 'published',
          stayVerified: false,
          createdAt: serverTimestamp(),
        });
        tx.update(listingRef, {
          ratingCount,
          ratingSum,
          ratingAvg: Math.round((ratingSum / ratingCount) * 10) / 10,
        });
      }),
    );
    const ratedSnap = await getDoc(doc(anonDb, 'listings', LISTING_ID));
    expect(ratedSnap.data()?.ratingCount).toBe(1);
    expect(ratedSnap.data()?.ratingSum).toBe(4);
    expect(ratedSnap.data()?.ratingAvg).toBe(4);

    /* 8 — admin suspends; the listing leaves public reads at once */
    await assertSucceeds(
      updateDoc(doc(adminDb, 'listings', LISTING_ID), {
        status: 'suspended',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(getDoc(doc(anonDb, 'listings', LISTING_ID)));
  });
});
