/**
 * StudentStay seed import — one-off, operator-run.
 *
 * Run (dry run first, always):
 *   npx tsx scripts/import-seed.ts --dry-run
 *   FIREBASE_SERVICE_ACCOUNT_PATH=/path/outside/repo/key.json npx tsx scripts/import-seed.ts
 *
 * Transforms the bundled seed dataset (src/lib/mock-data.ts — the same 54
 * listings + 10 roommate profiles the demo mode renders) into the
 * Firestore schema of docs/ARCHITECTURE_V2.md §5:
 *
 *   users/seed-host                      the seed host account (role 'host')
 *   listings/{1..54}                     status 'published', deterministic ids
 *   listings/{id}/reviews/seed-reviewer-{id}-{n}
 *   roommateProfiles/{r1..r10}           published, seed: true
 *   meta/stats                           counters
 *
 * Safety properties:
 * - The service-account key path comes from FIREBASE_SERVICE_ACCOUNT_PATH
 *   (or GOOGLE_APPLICATION_CREDENTIALS) and the script REFUSES to run if
 *   the resolved path is inside this repository — keys never live in the
 *   repo (see the history-rewrite note in docs/audit/THREAT_MODEL.md).
 * - Idempotent: every write is a set() on a deterministic id, so a re-run
 *   converges instead of duplicating.
 * - `listings/{id}/private/details` is deliberately NOT created: the seed
 *   dataset contains no precise addresses or phone numbers, and inventing
 *   them would put fake PII behind the enquiry gate.
 */

import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { mockProperties, mockRoommates } from '../src/lib/mock-data';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dryRun = process.argv.includes('--dry-run');

const SEED_HOST_UID = 'seed-host';
const SEED_HOST_EMAIL = 'seed-host@studentstay.local';

/* ------------------------------------------------------------------ */
/* Geohash (standard base32, precision 9 ≈ ±2.4 m cell)               */
/* ------------------------------------------------------------------ */

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

function encodeGeohash(lat: number, lng: number, precision = 9): string {
  let latRange: [number, number] = [-90, 90];
  let lngRange: [number, number] = [-180, 180];
  let hash = '';
  let bit = 0;
  let ch = 0;
  let even = true;
  while (hash.length < precision) {
    const range = even ? lngRange : latRange;
    const value = even ? lng : lat;
    const mid = (range[0] + range[1]) / 2;
    if (value >= mid) {
      ch = (ch << 1) | 1;
      range[0] = mid;
    } else {
      ch = ch << 1;
      range[1] = mid;
    }
    even = !even;
    bit += 1;
    if (bit === 5) {
      hash += BASE32[ch];
      bit = 0;
      ch = 0;
    }
  }
  return hash;
}

/* ------------------------------------------------------------------ */
/* Transform                                                          */
/* ------------------------------------------------------------------ */

type DocMap = Map<string, Record<string, unknown>>;

function buildDocs(now: Date): DocMap {
  const docs: DocMap = new Map();

  docs.set(`users/${SEED_HOST_UID}`, {
    role: 'host',
    displayName: 'StudentStay Seed Host',
    email: SEED_HOST_EMAIL,
    emailVerified: true,
    status: 'active',
    createdAt: now,
  });

  let reviewTotal = 0;
  for (const p of mockProperties) {
    const area = p.location.address.split(',')[0].trim();
    const ratingSum = Math.round(p.rating * p.reviewsCount);
    docs.set(`listings/${p.id}`, {
      hostId: SEED_HOST_UID,
      status: 'published',
      title: p.title,
      description: p.description,
      type: p.type,
      gender: p.gender,
      furnishing: p.furnishing,
      occupancy: p.occupancy,
      price: p.price,
      amenities: p.amenities,
      // Phase 4 geography: every seed listing belongs to the Sharda
      // hub (country IN / INR / en-IN come from the hub registry).
      hubId: 'sharda-greater-noida',
      area,
      location: {
        lat: p.location.lat,
        lng: p.location.lng,
        geohash: encodeGeohash(p.location.lat, p.location.lng),
      },
      // Precomputed in the dataset (haversine from the campus gate);
      // the brief pins the dataset value rather than recomputing here.
      distanceKm: p.distanceToCampusKm,
      photos: p.photos,
      hostDisplayName: p.host.name,
      hostAvatarUrl: `https://picsum.photos/seed/${encodeURIComponent(p.host.name)}/80/80`,
      hostRole: p.host.role,
      hostSince: p.host.since,
      ratingAvg: p.rating,
      ratingCount: p.reviewsCount,
      ratingSum,
      verified: p.verified,
      ...(p.verified ? { verifiedAt: now, verifiedBy: 'seed-import' } : {}),
      reportCount: 0,
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
    });

    p.reviews.forEach((review, i) => {
      reviewTotal += 1;
      docs.set(`listings/${p.id}/reviews/seed-reviewer-${p.id}-${i + 1}`, {
        authorName: review.author,
        programme: review.program,
        rating: review.rating,
        text: review.text,
        stayVerified: false,
        status: 'published',
        seed: true,
        // Dataset review dates are yyyy-mm; the import dates them to the
        // first of that month.
        createdAt: new Date(`${review.date}-01T00:00:00.000Z`),
      });
    });
  }

  for (const r of mockRoommates) {
    docs.set(`roommateProfiles/${r.id}`, {
      displayName: r.name,
      programme: r.program,
      gender: r.gender,
      avatarUrl: r.avatarUrl,
      area: r.area,
      bio: r.bio,
      preferences: { ...r.preferences },
      published: true,
      seed: true,
      updatedAt: now,
    });
  }

  docs.set('meta/stats', {
    publishedCount: mockProperties.length,
    pendingCount: 0,
    openReports: 0,
    usersCount: 1,
  });

  console.log(
    `Transform: ${mockProperties.length} listings, ${reviewTotal} reviews, ` +
      `${mockRoommates.length} roommate profiles, 1 seed host, meta/stats — ${docs.size} documents.`,
  );
  return docs;
}

/* ------------------------------------------------------------------ */
/* Run                                                                */
/* ------------------------------------------------------------------ */

function resolveKeyPath(): string {
  const keyPath =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ?? process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!keyPath) {
    console.error(
      'No service-account key configured. Set FIREBASE_SERVICE_ACCOUNT_PATH to a key file OUTSIDE this repository.',
    );
    process.exit(1);
  }
  const resolved = path.resolve(keyPath);
  if (resolved === repoRoot || resolved.startsWith(repoRoot + path.sep)) {
    console.error(
      `Refusing to run: the service-account key path is inside the repository (${resolved}).\n` +
        'Keys never live in the repo. Move the key outside the tree and point FIREBASE_SERVICE_ACCOUNT_PATH at it.',
    );
    process.exit(1);
  }
  if (!existsSync(resolved)) {
    console.error(`Service-account key not found at ${resolved}.`);
    process.exit(1);
  }
  return resolved;
}

async function main(): Promise<void> {
  const now = new Date();
  const docs = buildDocs(now);

  if (dryRun) {
    const samples = [
      `listings/${mockProperties[0].id}`,
      `listings/${mockProperties[0].id}/reviews/seed-reviewer-${mockProperties[0].id}-1`,
      `roommateProfiles/${mockRoommates[0].id}`,
    ];
    for (const samplePath of samples) {
      const doc = docs.get(samplePath);
      if (doc) {
        console.log(`\n--- ${samplePath} ---`);
        console.log(JSON.stringify(doc, null, 2));
      }
    }
    console.log('\nDry run only — nothing was written, no project was contacted.');
    return;
  }

  let app: App;
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    app = getApps().length
      ? getApps()[0]
      : initializeApp({ projectId: process.env.GCLOUD_PROJECT ?? 'demo-studentstay' });
    console.log(`Emulator mode: ${process.env.FIRESTORE_EMULATOR_HOST}`);
  } else {
    const keyPath = resolveKeyPath();
    app = getApps().length
      ? getApps()[0]
      : initializeApp({ credential: cert(keyPath) });
  }

  // The seed host needs a real Auth user behind the uid, or no client
  // session can ever own the imported listings.
  try {
    const auth = getAuth(app);
    try {
      await auth.getUser(SEED_HOST_UID);
    } catch {
      await auth.createUser({
        uid: SEED_HOST_UID,
        email: SEED_HOST_EMAIL,
        displayName: 'StudentStay Seed Host',
        emailVerified: true,
      });
      console.log('Created Auth user for the seed host.');
    }
  } catch (error) {
    console.warn(
      'Could not ensure the seed-host Auth user (continuing with documents only):',
      error instanceof Error ? error.message : error,
    );
  }

  const db = getFirestore(app);
  const entries = [...docs.entries()];
  const CHUNK = 400;
  for (let i = 0; i < entries.length; i += CHUNK) {
    const batch = db.batch();
    for (const [docPath, data] of entries.slice(i, i + CHUNK)) {
      batch.set(db.doc(docPath), data);
    }
    await batch.commit();
    console.log(`Wrote ${Math.min(i + CHUNK, entries.length)}/${entries.length} documents.`);
  }
  console.log('Seed import complete.');
}

main().catch(error => {
  console.error('Seed import failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
