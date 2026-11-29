/**
 * StudentStay seed dataset.
 *
 * A documented, hand-authored seed dataset of student accommodation around
 * Sharda University, Greater Noida (Knowledge Park and the Alpha / Beta /
 * Gamma / Delta / Omega residential sectors). It stands in for the Firestore
 * `properties` collection in local development and in the offline evaluation
 * harness (scripts/evaluate.ts).
 *
 * Properties of the dataset:
 * - 54 listings: PGs, hostels, single rooms, flats and full houses.
 * - `distanceToCampusKm` is NOT hand-written: it is derived from each
 *   listing's coordinates with the haversine formula against the Sharda
 *   University main gate (28.4733, 77.4822), so distance can never drift
 *   out of sync with the map position.
 * - Prices are INR per month. Ratings are the mean of `reviewsCount`
 *   resident ratings; ~18 listings carry full written reviews.
 * - Listing order is deliberately editorial (not sorted by price, rating
 *   or distance) so it can serve as the unranked baseline in evaluation.
 *
 * The 10 roommate profiles at the bottom feed the compatibility matcher in
 * src/lib/roommate.ts.
 */

import type { Property, PropertyReview, RoommateProfile } from './types';

/** Sharda University main gate — the reference point for all distances. */
export const CAMPUS = { lat: 28.4733, lng: 77.4822 };

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(s)) * 100) / 100;
}

/** Canonical amenity ids used across the dataset and the filter UI. */
export const ALL_AMENITIES = [
  'wifi', 'food', 'ac', 'laundry', 'power backup', 'housekeeping', 'gym',
  'parking', 'attached bathroom', 'kitchen', 'study desk', 'cctv',
  'hot water', 'tv', 'balcony', 'fridge',
] as const;

const U = [
  'https://images.unsplash.com/photo-1586214601498-4dbcfd0bf2c8?q=80&w=1600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=1600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1600077625345-f401f4ba2fde?q=80&w=1600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1512918728675-ed5a9ecdebfd?q=80&w=1600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1505691938895-1758d7feb511?q=80&w=1600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1615875605825-5eb9bb5d52ac?q=80&w=1600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1493809842364-78817add7ffb?q=80&w=1600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1596224960249-be974914f8fd?q=80&w=1600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1568605114967-8130f3a36994?q=80&w=1600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?q=80&w=1600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?q=80&w=1600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?q=80&w=1600&auto=format&fit=crop',
];

type Seed = Omit<Property, 'distanceToCampusKm' | 'reviews'> & { reviews?: PropertyReview[] };

const seed = (p: Seed): Property => ({
  ...p,
  reviews: p.reviews ?? [],
  distanceToCampusKm: haversineKm(CAMPUS, p.location),
});

const PG_BASE = ['wifi', 'food', 'laundry', 'power backup', 'cctv', 'hot water'];
const PG_PLUS = [...PG_BASE, 'housekeeping', 'study desk', 'fridge'];

export const mockProperties: Property[] = [
  seed({
    id: '1', title: 'Lunar Living Suites',
    description: 'A spacious, well-furnished 2BHK shared by four students, with a dedicated study corner, modular kitchen and a balcony facing the green. A five-minute walk to the university Gate 1 shuttle stop.',
    photos: [U[6], U[4]], amenities: ['wifi', 'kitchen', 'ac', 'laundry', 'parking', 'balcony', 'fridge', 'tv'],
    price: 15000, location: { address: 'Alpha II, Greater Noida', lat: 28.4701, lng: 77.4998 },
    type: 'Apartment', occupancy: 4, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-08-14', rating: 4.5, reviewsCount: 38,
    host: { name: 'Meera Kapoor', role: 'Flat owner', since: 2022 },
    reviews: [
      { author: 'Ananya S.', program: 'B.Tech CSE', rating: 5, date: '2026-08', text: 'Quiet floor, fast Wi-Fi and the owner actually responds. Our whole group renewed for second year.' },
      { author: 'Rohan V.', program: 'BBA', rating: 4, date: '2026-05', text: 'Great flat, slightly pricey for Alpha II but the study corner setup is worth it during exams.' },
    ],
  }),
  seed({
    id: '2', title: 'Orion Boys Hostel',
    description: 'Secure boys hostel with three meals a day, daily cleaning and 200 Mbps internet. Warden on premises, biometric entry and a common room with TT and carrom.',
    photos: [U[0], U[2]], amenities: [...PG_PLUS, 'cctv', 'tv'],
    price: 8000, location: { address: 'Knowledge Park III, Greater Noida', lat: 28.4655, lng: 77.5001 },
    type: 'Hostel', occupancy: 3, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-09-02', rating: 4.2, reviewsCount: 87,
    host: { name: 'Rakesh Sharma', role: 'Hostel warden', since: 2020 },
    reviews: [
      { author: 'Aditya R.', program: 'B.Tech ECE', rating: 4, date: '2026-09', text: 'Food is better than most PGs nearby. Triple sharing feels fine because the rooms are large.' },
      { author: 'Kunal M.', program: 'MBBS', rating: 4, date: '2026-03', text: 'Strict about entry timings, which my parents like. Wi-Fi holds up on video calls.' },
    ],
  }),
  seed({
    id: '3', title: 'Venus Girls PG',
    description: 'Girls-only PG with double-sharing rooms, home-style food and a lady warden. Two minutes from the campus bus stop, with CCTV on every floor.',
    photos: [U[2]], amenities: [...PG_BASE, 'fridge'],
    price: 6500, location: { address: 'Omega I, Greater Noida', lat: 28.4689, lng: 77.4953 },
    type: 'PG', occupancy: 2, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-09-19', rating: 4.3, reviewsCount: 64,
    host: { name: 'Sunita Devi', role: 'PG owner', since: 2021 },
  }),
  seed({
    id: '4', title: 'Comet Studio Pads',
    description: 'Independent studio with kitchenette and attached bathroom for students who want privacy. Inverter backup, RO water and a quiet lane away from the main road.',
    photos: [U[9], U[3]], amenities: ['wifi', 'kitchen', 'attached bathroom', 'power backup', 'parking', 'fridge', 'ac'],
    price: 12000, location: { address: 'Gamma II, Greater Noida', lat: 28.472, lng: 77.49 },
    type: 'Apartment', occupancy: 1, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-10-05', rating: 4.6, reviewsCount: 29,
    host: { name: 'Farhan Ali', role: 'Flat owner', since: 2023 },
    reviews: [
      { author: 'Ishita G.', program: 'M.Des', rating: 5, date: '2026-07', text: 'Exactly what a final-year student needs — nobody disturbs you, and the kitchenette is genuinely usable.' },
    ],
  }),
  seed({
    id: '5', title: 'Nebula Nook Rooms',
    description: 'Clean single room on a student budget. Shared bathroom and kitchen, fan and a proper study desk. Best suited for someone who mostly needs a quiet place to sleep and study.',
    photos: [U[2]], amenities: ['wifi', 'study desk', 'fridge'],
    price: 4500, location: { address: 'Knowledge Park I, Greater Noida', lat: 28.4752, lng: 77.4858 },
    type: 'Room', occupancy: 1, gender: 'Boys', furnishing: 'Semi Furnished',
    verified: false, rating: 3.9, reviewsCount: 21,
    host: { name: 'Om Prakash', role: 'House owner', since: 2019 },
  }),
  seed({
    id: '6', title: 'Sirius Stays PG',
    description: 'Premium PG with a small gym, recreation room and a silent study lounge. All meals included, rooms cleaned daily, and a strict no-noise policy after 10 pm.',
    photos: [U[5], U[2]], amenities: [...PG_PLUS, 'gym', 'tv'],
    price: 12500, location: { address: 'Alpha I, Greater Noida', lat: 28.4667, lng: 77.4921 },
    type: 'PG', occupancy: 2, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-10-21', rating: 4.7, reviewsCount: 112,
    host: { name: 'Vikram Sethi', role: 'PG owner', since: 2020 },
    reviews: [
      { author: 'Arjun N.', program: 'B.Tech CSE', rating: 5, date: '2026-10', text: 'The study lounge during placement season is a lifesaver. Worth every rupee over the cheaper PGs.' },
      { author: 'Dev P.', program: 'B.Arch', rating: 4, date: '2026-06', text: 'Gym is small but functional. Food repeats on a two-week cycle — acceptable.' },
    ],
  }),
  seed({
    id: '7', title: 'Polaris Group Flats',
    description: 'Compact unfurnished 1BHK for two or three students who want to set up their own space. Close to the Jagat Farm market and the metro feeder bus.',
    photos: [U[6]], amenities: ['parking', 'balcony'],
    price: 9000, location: { address: 'Beta II, Greater Noida', lat: 28.4601, lng: 77.488 },
    type: 'Apartment', occupancy: 3, gender: 'Co-ed', furnishing: 'Unfurnished',
    verified: false, rating: 3.8, reviewsCount: 14,
    host: { name: 'Harish Chandra', role: 'Flat owner', since: 2021 },
  }),
  seed({
    id: '8', title: 'Aurora Girls Home',
    description: 'Comfortable girls PG with balcony rooms, meals and Wi-Fi. Visitor register at the gate, warden on the ground floor and a terrace for evening walks.',
    photos: [U[2], U[4]], amenities: [...PG_BASE, 'balcony', 'housekeeping'],
    price: 9500, location: { address: 'Swarn Nagri, Greater Noida', lat: 28.4588, lng: 77.502 },
    type: 'PG', occupancy: 2, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-11-03', rating: 4.4, reviewsCount: 53,
    host: { name: 'Kavita Rani', role: 'PG owner', since: 2019 },
  }),
  seed({
    id: '9', title: 'Cosmos Co-Living House',
    description: 'Large 3BHK house for a group of five or six — big living room, two bathrooms, a private garden and space for a car. On the university shuttle route.',
    photos: [U[8], U[4]], amenities: ['wifi', 'kitchen', 'laundry', 'parking', 'balcony', 'tv', 'fridge'],
    price: 25000, location: { address: 'Chi IV, Greater Noida', lat: 28.455, lng: 77.51 },
    type: 'House', occupancy: 6, gender: 'Co-ed', furnishing: 'Semi Furnished',
    verified: true, verifiedAt: '2026-11-16', rating: 4.5, reviewsCount: 19,
    host: { name: 'Col. R. S. Bisht (Retd.)', role: 'House owner', since: 2018 },
  }),
  seed({
    id: '10', title: 'Zenith Premium Rooms',
    description: 'High-quality single room with AC, attached bathroom and a wide study table. Daily housekeeping and a quiet, tree-lined residential lane.',
    photos: [U[3]], amenities: ['wifi', 'study desk', 'ac', 'attached bathroom', 'housekeeping', 'fridge'],
    price: 9000, location: { address: 'Delta I, Greater Noida', lat: 28.478, lng: 77.495 },
    type: 'Room', occupancy: 1, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-08-14', rating: 4.6, reviewsCount: 41,
    host: { name: 'Nandini Rao', role: 'House owner', since: 2022 },
    reviews: [
      { author: 'Sara T.', program: 'BDS', rating: 5, date: '2026-08', text: 'Spotless, quiet and the attached bath makes mornings before 8 am lectures painless.' },
    ],
  }),
  seed({
    id: '11', title: 'Celestial View Apartments',
    description: 'High-floor 2BHK in a gated society with a modular kitchen, clubhouse gym and power backup. Best for senior students or interns who can split the rent.',
    photos: [U[4], U[6]], amenities: ['wifi', 'kitchen', 'ac', 'laundry', 'parking', 'gym', 'tv', 'fridge', 'balcony'],
    price: 18000, location: { address: 'Sector 150, Noida', lat: 28.499, lng: 77.43 },
    type: 'Apartment', occupancy: 4, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-09-02', rating: 4.4, reviewsCount: 26,
    host: { name: 'Rajat Malhotra', role: 'Flat owner', since: 2023 },
  }),
  seed({
    id: '12', title: 'Pioneer Executive PG',
    description: 'Top-tier boys PG near the coaching hub — all meals, laundry, high-speed internet and professional security. Single and double rooms available.',
    photos: [U[2]], amenities: [...PG_PLUS, 'ac', 'tv'],
    price: 11000, location: { address: 'Knowledge Park II, Greater Noida', lat: 28.47, lng: 77.49 },
    type: 'PG', occupancy: 2, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-09-19', rating: 4.5, reviewsCount: 78,
    host: { name: 'Sanjay Gupta', role: 'PG owner', since: 2019 },
  }),
  seed({
    id: '13', title: 'Annapurna Girls PG',
    description: 'Homely girls PG run by a family — sattvic food options, washing machine on every floor and a study room that stays open till midnight.',
    photos: [U[2], U[4]], amenities: [...PG_BASE, 'housekeeping', 'study desk'],
    price: 7000, location: { address: 'Gamma I, Greater Noida', lat: 28.469, lng: 77.478 },
    type: 'PG', occupancy: 3, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-10-05', rating: 4.6, reviewsCount: 95,
    host: { name: 'Annapurna Devi', role: 'PG owner', since: 2017 },
    reviews: [
      { author: 'Shreya K.', program: 'B.Pharm', rating: 5, date: '2026-09', text: 'Feels like a hostel run by family. The midnight study room is why most of us stay.' },
      { author: 'Mansi D.', program: 'B.Tech IT', rating: 4, date: '2026-04', text: 'Triple sharing is snug, but the food and safety make up for it.' },
    ],
  }),
  seed({
    id: '14', title: 'Backpacker Student Hostel',
    description: 'Budget hostel with bunk beds, lockers and a big common room. Monthly plans for students, weekly plans for interns. Lively, social atmosphere.',
    photos: [U[0], U[5]], amenities: ['wifi', 'cctv', 'hot water', 'laundry', 'tv', 'fridge'],
    price: 3800, location: { address: 'Kasna, Greater Noida', lat: 28.452, lng: 77.519 },
    type: 'Hostel', occupancy: 4, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: false, rating: 3.7, reviewsCount: 33,
    host: { name: 'Deepak Yadav', role: 'Hostel manager', since: 2021 },
  }),
  seed({
    id: '15', title: 'Ivy League Residency',
    description: 'Premium co-ed residency with single rooms, an in-house cafeteria, shuttle to campus every 30 minutes and a parents guest room facility.',
    photos: [U[3], U[5]], amenities: [...PG_PLUS, 'ac', 'gym', 'tv', 'parking'],
    price: 16000, location: { address: 'Omega II, Greater Noida', lat: 28.465, lng: 77.505 },
    type: 'Hostel', occupancy: 1, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-10-21', rating: 4.8, reviewsCount: 121,
    host: { name: 'Ivy League Hospitality', role: 'Residency operator', since: 2020 },
    reviews: [
      { author: 'Kabir A.', program: 'MBA', rating: 5, date: '2026-10', text: 'Closest thing to a hotel that student budgets allow. Shuttle timing is reliable.' },
      { author: 'Ritika J.', program: 'B.Tech CSE', rating: 5, date: '2026-07', text: 'Single room, cafeteria downstairs, zero maintenance headaches. Renewed twice.' },
    ],
  }),
  seed({
    id: '16', title: 'Shree Balaji Boys PG',
    description: 'No-frills boys PG with filling food and honest pricing. Rooms are basic but the building is well kept and the owner lives on site.',
    photos: [U[11]], amenities: [...PG_BASE],
    price: 5500, location: { address: 'Beta I, Greater Noida', lat: 28.462, lng: 77.4905 },
    type: 'PG', occupancy: 3, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: false, rating: 4.0, reviewsCount: 47,
    host: { name: 'Balaji Prasad', role: 'PG owner', since: 2016 },
  }),
  seed({
    id: '17', title: 'Maple House Girls Residency',
    description: 'Small, quiet girls residency — only 14 rooms. Attached bathrooms, a reading nook and a strict guest policy that residents actually appreciate.',
    photos: [U[2], U[9]], amenities: ['wifi', 'food', 'attached bathroom', 'laundry', 'cctv', 'study desk', 'fridge'],
    price: 10500, location: { address: 'Delta II, Greater Noida', lat: 28.4805, lng: 77.488 },
    type: 'PG', occupancy: 1, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-11-03', rating: 4.7, reviewsCount: 36,
    host: { name: 'Grace Mathew', role: 'Residency owner', since: 2021 },
    reviews: [
      { author: 'Anjali P.', program: 'B.Sc Nursing', rating: 5, date: '2026-06', text: 'Fourteen rooms means everyone knows everyone. It feels safe in a way big hostels do not.' },
    ],
  }),
  seed({
    id: '18', title: 'Metro View Studio',
    description: 'Compact studio near Pari Chowk metro with a fold-out bed, work desk and kitchenette. Ideal for interns and final-year students on placement.',
    photos: [U[9], U[6]], amenities: ['wifi', 'ac', 'kitchen', 'fridge', 'tv', 'power backup'],
    price: 13500, location: { address: 'Pari Chowk, Greater Noida', lat: 28.4615, lng: 77.501 },
    type: 'Apartment', occupancy: 1, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-11-16', rating: 4.3, reviewsCount: 22,
    host: { name: 'Imran Sheikh', role: 'Flat owner', since: 2022 },
  }),
  seed({
    id: '19', title: 'Scholars Den Boys Hostel',
    description: 'Study-first boys hostel: library room with individual lamps, no TV in rooms, and a warden who enforces quiet hours. Popular with GATE and UPSC aspirants.',
    photos: [U[5]], amenities: ['wifi', 'food', 'study desk', 'cctv', 'power backup', 'laundry', 'fridge'],
    price: 7500, location: { address: 'Knowledge Park II, Greater Noida', lat: 28.4712, lng: 77.4878 },
    type: 'Hostel', occupancy: 2, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-08-14', rating: 4.5, reviewsCount: 69,
    host: { name: 'Prof. K. L. Verma', role: 'Hostel warden', since: 2018 },
  }),
  seed({
    id: '20', title: 'Green Acre Family PG (Girls)',
    description: 'Girls PG inside a family home — two floors let out, meals with the family kitchen, and a garden sit-out. Only six residents at a time.',
    photos: [U[8]], amenities: ['wifi', 'food', 'laundry', 'hot water', 'fridge', 'balcony'],
    price: 8000, location: { address: 'Gamma II, Greater Noida', lat: 28.4735, lng: 77.4935 },
    type: 'PG', occupancy: 2, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: false, rating: 4.4, reviewsCount: 12,
    host: { name: 'Pushpa Singh', role: 'Home stay host', since: 2020 },
  }),
  seed({
    id: '21', title: 'Quantum Quarters Co-Living',
    description: 'Modern co-living with private pods, a co-working lounge, gaming corner and app-based laundry. Aimed at senior students and young researchers.',
    photos: [U[5], U[9]], amenities: ['wifi', 'ac', 'gym', 'laundry', 'housekeeping', 'tv', 'fridge', 'study desk'],
    price: 14000, location: { address: 'Knowledge Park III, Greater Noida', lat: 28.4745, lng: 77.497 },
    type: 'Hostel', occupancy: 1, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-09-02', rating: 4.6, reviewsCount: 58,
    host: { name: 'Quantum Living LLP', role: 'Co-living operator', since: 2022 },
  }),
  seed({
    id: '22', title: 'Budget Nest Rooms',
    description: 'The cheapest decent single rooms near campus. Shared kitchen, coin laundry in the basement and a caretaker who keeps the place orderly.',
    photos: [U[2]], amenities: ['wifi', 'fridge', 'cctv'],
    price: 3900, location: { address: 'Knowledge Park I, Greater Noida', lat: 28.4768, lng: 77.4835 },
    type: 'Room', occupancy: 1, gender: 'Boys', furnishing: 'Semi Furnished',
    verified: false, rating: 3.6, reviewsCount: 28,
    host: { name: 'Ramesh Chand', role: 'House owner', since: 2015 },
  }),
  seed({
    id: '23', title: 'Lotus Residency Girls Hostel',
    description: 'Large girls hostel with a mess hall, infirmary room and transport desk. Four-sharing economy rooms and two-sharing comfort rooms in the same block.',
    photos: [U[7], U[2]], amenities: [...PG_PLUS, 'cctv', 'tv'],
    price: 6800, location: { address: 'Alpha II, Greater Noida', lat: 28.4695, lng: 77.5015 },
    type: 'Hostel', occupancy: 4, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-09-19', rating: 4.1, reviewsCount: 103,
    host: { name: 'Lotus Education Trust', role: 'Hostel operator', since: 2017 },
  }),
  seed({
    id: '24', title: 'The Reading Room Flats',
    description: 'Two quiet 1BHK flats above a bookshop, let only to postgraduate and research students. Thick walls, big windows and a landlord who values silence.',
    photos: [U[11], U[6]], amenities: ['wifi', 'kitchen', 'study desk', 'fridge', 'balcony', 'power backup'],
    price: 11500, location: { address: 'Jagat Farm, Greater Noida', lat: 28.489, lng: 77.512 },
    type: 'Apartment', occupancy: 2, gender: 'Co-ed', furnishing: 'Semi Furnished',
    verified: true, verifiedAt: '2026-10-05', rating: 4.7, reviewsCount: 17,
    host: { name: 'S. Krishnan', role: 'Flat owner', since: 2019 },
    reviews: [
      { author: 'Meera J.', program: 'PhD Scholar', rating: 5, date: '2026-05', text: 'As a research scholar I needed quiet more than amenities. This is the quietest flat near campus.' },
    ],
  }),
  seed({
    id: '25', title: 'Sunrise Boys PG',
    description: 'Sunny corner rooms, a terrace for drying clothes and morning chai included. Double and triple sharing, five minutes by e-rickshaw to Gate 2.',
    photos: [U[11], U[4]], amenities: [...PG_BASE, 'balcony'],
    price: 6000, location: { address: 'Delta I, Greater Noida', lat: 28.4795, lng: 77.4975 },
    type: 'PG', occupancy: 3, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: false, rating: 4.1, reviewsCount: 39,
    host: { name: 'Suraj Bhan', role: 'PG owner', since: 2018 },
  }),
  seed({
    id: '26', title: 'Casa Serena Girls PG',
    description: 'Boutique girls PG with pastel interiors, a small library corner and yoga on the terrace twice a week. Double sharing only, limited seats.',
    photos: [U[9], U[3]], amenities: ['wifi', 'food', 'ac', 'laundry', 'housekeeping', 'cctv', 'balcony', 'fridge'],
    price: 11800, location: { address: 'Alpha I, Greater Noida', lat: 28.4655, lng: 77.4945 },
    type: 'PG', occupancy: 2, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-10-21', rating: 4.8, reviewsCount: 44,
    host: { name: 'Serena D’Souza', role: 'PG owner', since: 2021 },
    reviews: [
      { author: 'Kavya R.', program: 'B.Des', rating: 5, date: '2026-09', text: 'Beautiful, calm and well run. The waitlist exists for a reason.' },
    ],
  }),
  seed({
    id: '27', title: 'Highway Residency (Boys)',
    description: 'Big boys residency on the expressway service lane — best for students with their own vehicle. Ample parking, a dhaba next door and 24×7 security.',
    photos: [U[7]], amenities: ['wifi', 'food', 'parking', 'cctv', 'power backup', 'tv', 'laundry'],
    price: 7200, location: { address: 'Kasna, Greater Noida', lat: 28.4505, lng: 77.5155 },
    type: 'Hostel', occupancy: 3, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: false, rating: 3.8, reviewsCount: 51,
    host: { name: 'Chaudhary Estates', role: 'Residency operator', since: 2016 },
  }),
  seed({
    id: '28', title: 'Kamla Nagar Girls PG',
    description: 'Friendly girls PG with a cook who takes requests, a washing area on the terrace and rooms that get plenty of morning light.',
    photos: [U[2]], amenities: [...PG_BASE, 'housekeeping', 'balcony'],
    price: 7500, location: { address: 'Beta II, Greater Noida', lat: 28.459, lng: 77.486 },
    type: 'PG', occupancy: 2, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-11-03', rating: 4.3, reviewsCount: 48,
    host: { name: 'Kamla Devi', role: 'PG owner', since: 2018 },
  }),
  seed({
    id: '29', title: 'Focus Point Boys PG',
    description: 'Small boys PG popular with final-year students — individual study tables, LAN ports in every room and a no-party building policy.',
    photos: [U[5]], amenities: ['wifi', 'food', 'study desk', 'power backup', 'cctv', 'laundry', 'fridge'],
    price: 8200, location: { address: 'Knowledge Park III, Greater Noida', lat: 28.4738, lng: 77.4985 },
    type: 'PG', occupancy: 2, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-11-16', rating: 4.4, reviewsCount: 37,
    host: { name: 'Naveen Tyagi', role: 'PG owner', since: 2020 },
  }),
  seed({
    id: '30', title: 'Willow Creek Rooms',
    description: 'Single rooms in a leafy lane with a shared kitchen garden. The owner, a retired teacher, keeps the house quiet and the rent steady.',
    photos: [U[9], U[8]], amenities: ['wifi', 'kitchen', 'study desk', 'fridge', 'balcony'],
    price: 6800, location: { address: 'Gamma I, Greater Noida', lat: 28.4678, lng: 77.4765 },
    type: 'Room', occupancy: 1, gender: 'Girls', furnishing: 'Semi Furnished',
    verified: true, verifiedAt: '2026-08-14', rating: 4.5, reviewsCount: 15,
    host: { name: 'Mrs. E. Thomas', role: 'House owner', since: 2017 },
  }),
  seed({
    id: '31', title: 'Urban Hive Co-Living',
    description: 'Co-living block with double-sharing smart rooms, fingerprint locks, a rooftop café and weekly community dinners. Bills and Wi-Fi bundled.',
    photos: [U[5]], amenities: ['wifi', 'food', 'ac', 'housekeeping', 'laundry', 'gym', 'tv', 'fridge', 'cctv'],
    price: 13000, location: { address: 'Alpha II, Greater Noida', lat: 28.4718, lng: 77.5025 },
    type: 'Hostel', occupancy: 2, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-09-02', rating: 4.5, reviewsCount: 66,
    host: { name: 'Urban Hive Stays', role: 'Co-living operator', since: 2021 },
  }),
  seed({
    id: '32', title: 'Peepal Tree House',
    description: 'Independent 2BHK house under a peepal tree with a veranda, borewell + municipal water and space for two-wheelers. Suited to a group of four.',
    photos: [U[8], U[6]], amenities: ['wifi', 'kitchen', 'parking', 'balcony', 'fridge', 'tv'],
    price: 17000, location: { address: 'Swarn Nagri, Greater Noida', lat: 28.4575, lng: 77.5045 },
    type: 'House', occupancy: 4, gender: 'Boys', furnishing: 'Semi Furnished',
    verified: false, rating: 4.2, reviewsCount: 11,
    host: { name: 'Gajendra Singh', role: 'House owner', since: 2015 },
  }),
  seed({
    id: '33', title: 'Aashirwad Boys PG',
    description: 'Long-running boys PG known for generous food portions. Rooms are simple; the mess hall doubles as a study hall after dinner.',
    photos: [U[11]], amenities: [...PG_BASE, 'tv'],
    price: 5800, location: { address: 'Omega I, Greater Noida', lat: 28.4675, lng: 77.4938 },
    type: 'PG', occupancy: 3, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: false, rating: 4.0, reviewsCount: 72,
    host: { name: 'Ramashish Yadav', role: 'PG owner', since: 2014 },
  }),
  seed({
    id: '34', title: 'The Quiet Corner Rooms',
    description: 'Two single rooms on the top floor of a family house, away from the road. Made for students who study late and sleep in silence.',
    photos: [U[9], U[2]], amenities: ['wifi', 'study desk', 'fridge', 'power backup'],
    price: 7200, location: { address: 'Delta II, Greater Noida', lat: 28.4818, lng: 77.4905 },
    type: 'Room', occupancy: 1, gender: 'Co-ed', furnishing: 'Semi Furnished',
    verified: true, verifiedAt: '2026-09-19', rating: 4.6, reviewsCount: 13,
    host: { name: 'Farida Khan', role: 'House owner', since: 2020 },
    reviews: [
      { author: 'Nikhil B.', program: 'M.Tech', rating: 5, date: '2026-08', text: 'Top floor, no through-traffic, and the family downstairs is respectful of study hours.' },
    ],
  }),
  seed({
    id: '35', title: 'Springfield Student Suites',
    description: 'Serviced student suites with weekly deep cleaning, a pantry on each floor and single rooms with attached baths. Premium but predictable.',
    photos: [U[3], U[5]], amenities: ['wifi', 'food', 'ac', 'attached bathroom', 'housekeeping', 'laundry', 'gym', 'fridge', 'cctv'],
    price: 17500, location: { address: 'Knowledge Park II, Greater Noida', lat: 28.4688, lng: 77.4915 },
    type: 'Apartment', occupancy: 1, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-10-05', rating: 4.7, reviewsCount: 49,
    host: { name: 'Springfield Living', role: 'Suites operator', since: 2022 },
  }),
  seed({
    id: '36', title: 'Ganga View Girls Hostel',
    description: 'Girls hostel with a strict visitor policy, an in-house tutor room for first-years and a mess that serves regional thalis on Sundays.',
    photos: [U[2]], amenities: [...PG_PLUS, 'cctv'],
    price: 7200, location: { address: 'Pari Chowk, Greater Noida', lat: 28.463, lng: 77.5035 },
    type: 'Hostel', occupancy: 3, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-10-21', rating: 4.2, reviewsCount: 88,
    host: { name: 'Ganga Charitable Trust', role: 'Hostel operator', since: 2016 },
  }),
  seed({
    id: '37', title: 'Brick Lane Rooms',
    description: 'Basic double-sharing rooms above a row of cafés — noisy in the evening, unbeatable for food options and late-night printing shops.',
    photos: [U[2]], amenities: ['wifi', 'fridge', 'cctv', 'power backup'],
    price: 5000, location: { address: 'Jagat Farm, Greater Noida', lat: 28.4875, lng: 77.5105 },
    type: 'Room', occupancy: 2, gender: 'Boys', furnishing: 'Semi Furnished',
    verified: false, rating: 3.7, reviewsCount: 31,
    host: { name: 'Mohd. Salim', role: 'House owner', since: 2017 },
  }),
  seed({
    id: '38', title: 'Harmony Homes PG (Co-ed)',
    description: 'One of the few genuinely co-ed PGs near campus, with separate floors, a shared dining hall and a community manager who organises roommate matching.',
    photos: [U[5], U[4]], amenities: [...PG_PLUS, 'tv', 'balcony'],
    price: 9800, location: { address: 'Gamma II, Greater Noida', lat: 28.4705, lng: 77.4875 },
    type: 'PG', occupancy: 2, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-11-03', rating: 4.4, reviewsCount: 57,
    host: { name: 'Harmony Homes', role: 'PG operator', since: 2020 },
  }),
  seed({
    id: '39', title: 'Scholar\'s Attic',
    description: 'A single attic room with a sloped ceiling, a big desk and a skylight. Not luxurious, but full of character and completely private.',
    photos: [U[9]], amenities: ['wifi', 'study desk', 'fridge'],
    price: 5500, location: { address: 'Alpha I, Greater Noida', lat: 28.4648, lng: 77.4908 },
    type: 'Room', occupancy: 1, gender: 'Co-ed', furnishing: 'Semi Furnished',
    verified: false, rating: 4.3, reviewsCount: 9,
    host: { name: 'D. Bhattacharya', role: 'House owner', since: 2019 },
  }),
  seed({
    id: '40', title: 'Northgate Boys Residency',
    description: 'Large, efficiently run boys residency near Gate 3. Canteen, salon and stationery shop inside the compound; rooms in two and three sharing.',
    photos: [U[7], U[2]], amenities: ['wifi', 'food', 'laundry', 'cctv', 'power backup', 'tv', 'fridge', 'parking'],
    price: 8400, location: { address: 'Knowledge Park I, Greater Noida', lat: 28.4775, lng: 77.4872 },
    type: 'PG', occupancy: 3, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-11-16', rating: 4.3, reviewsCount: 96,
    host: { name: 'Northgate Living', role: 'Residency operator', since: 2018 },
  }),
  seed({
    id: '41', title: 'Jasmine Court Girls PG',
    description: 'Bright girls PG with a courtyard full of plants, RO drinking water and a caretaker couple. Rooms fill fast at the start of term.',
    photos: [U[2]], amenities: [...PG_BASE, 'housekeeping', 'balcony', 'fridge'],
    price: 8800, location: { address: 'Delta I, Greater Noida', lat: 28.4765, lng: 77.4932 },
    type: 'PG', occupancy: 2, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-08-14', rating: 4.5, reviewsCount: 43,
    host: { name: 'Jasmine Kaur', role: 'PG owner', since: 2020 },
  }),
  seed({
    id: '42', title: 'Metro Nest 1BHK',
    description: 'A neat 1BHK in a low-rise block, five minutes from the metro. Semi-furnished with a bed, wardrobe and a kitchen counter — bring your own desk.',
    photos: [U[9], U[6]], amenities: ['wifi', 'kitchen', 'parking', 'fridge', 'power backup'],
    price: 10500, location: { address: 'Pari Chowk, Greater Noida', lat: 28.4602, lng: 77.4992 },
    type: 'Apartment', occupancy: 2, gender: 'Co-ed', furnishing: 'Semi Furnished',
    verified: false, rating: 4.1, reviewsCount: 18,
    host: { name: 'Ashok Nagar', role: 'Flat owner', since: 2021 },
  }),
  seed({
    id: '43', title: 'The Banyan House',
    description: 'Heritage-style 3BHK with high ceilings and a courtyard, let to a group of six postgraduates. Cook available on a separate monthly arrangement.',
    photos: [U[8]], amenities: ['wifi', 'kitchen', 'laundry', 'parking', 'balcony', 'fridge', 'tv'],
    price: 21000, location: { address: 'Chi IV, Greater Noida', lat: 28.4538, lng: 77.5125 },
    type: 'House', occupancy: 6, gender: 'Co-ed', furnishing: 'Semi Furnished',
    verified: true, verifiedAt: '2026-09-02', rating: 4.6, reviewsCount: 14,
    host: { name: 'Indu Malhotra', role: 'House owner', since: 2016 },
  }),
  seed({
    id: '44', title: 'Pocket PG (Boys)',
    description: 'Four-sharing rooms at a student-first price. You give up space, not basics: food, Wi-Fi, laundry and power backup are all included.',
    photos: [U[2]], amenities: [...PG_BASE],
    price: 4200, location: { address: 'Beta I, Greater Noida', lat: 28.4635, lng: 77.4928 },
    type: 'PG', occupancy: 4, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: false, rating: 3.8, reviewsCount: 59,
    host: { name: 'Yogesh Kumar', role: 'PG owner', since: 2019 },
  }),
  seed({
    id: '45', title: 'Fernweh Girls Rooms',
    description: 'Two single rooms in a designer home, let to women researchers and senior students. Includes a shared study with a whiteboard wall.',
    photos: [U[5], U[9]], amenities: ['wifi', 'kitchen', 'study desk', 'attached bathroom', 'fridge', 'balcony'],
    price: 11000, location: { address: 'Delta II, Greater Noida', lat: 28.4828, lng: 77.4862 },
    type: 'Room', occupancy: 1, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-09-19', rating: 4.8, reviewsCount: 16,
    host: { name: 'Ritu Malhotra', role: 'House owner', since: 2021 },
    reviews: [
      { author: 'Farah N.', program: 'PhD Scholar', rating: 5, date: '2026-07', text: 'The whiteboard study alone sold it. Two of us finished our thesis chapters here.' },
    ],
  }),
  seed({
    id: '46', title: 'Campus Edge Studio Loft',
    description: 'Loft-style studio literally across the road from Gate 1. Premium rent for a zero commute — popular with students on hospital rotations.',
    photos: [U[9], U[3]], amenities: ['wifi', 'ac', 'kitchen', 'attached bathroom', 'fridge', 'tv', 'power backup'],
    price: 15500, location: { address: 'Knowledge Park I, Greater Noida', lat: 28.4741, lng: 77.4838 },
    type: 'Apartment', occupancy: 1, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-10-05', rating: 4.6, reviewsCount: 24,
    host: { name: 'Campus Edge LLP', role: 'Flat operator', since: 2022 },
  }),
  seed({
    id: '47', title: 'Vidya Niketan Boys Hostel',
    description: 'Traditional boys hostel with a big dining hall, evening doubt-clearing sessions by senior residents and very reasonable term fees.',
    photos: [U[7]], amenities: ['wifi', 'food', 'laundry', 'cctv', 'hot water', 'study desk'],
    price: 6600, location: { address: 'Omega I, Greater Noida', lat: 28.4702, lng: 77.4968 },
    type: 'Hostel', occupancy: 3, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: false, rating: 4.0, reviewsCount: 74,
    host: { name: 'Vidya Niketan Trust', role: 'Hostel operator', since: 2013 },
  }),
  seed({
    id: '48', title: 'Amber Rooms for Girls',
    description: 'Warm, well-lit single and double rooms with a shared kitchen where residents cook together. A short cycle ride to campus.',
    photos: [U[2], U[4]], amenities: ['wifi', 'kitchen', 'laundry', 'fridge', 'balcony', 'cctv'],
    price: 7800, location: { address: 'Gamma I, Greater Noida', lat: 28.4662, lng: 77.4795 },
    type: 'Room', occupancy: 2, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-10-21', rating: 4.4, reviewsCount: 27,
    host: { name: 'Amber Qureshi', role: 'House owner', since: 2020 },
  }),
  seed({
    id: '49', title: 'Skyline 3BHK Group Flat',
    description: 'Top-floor 3BHK with a terrace, split three ways between six students. Society pool and gym included in maintenance.',
    photos: [U[4], U[1]], amenities: ['wifi', 'kitchen', 'ac', 'gym', 'parking', 'balcony', 'fridge', 'tv', 'laundry'],
    price: 24000, location: { address: 'Sector 150, Noida', lat: 28.4975, lng: 77.4325 },
    type: 'Apartment', occupancy: 6, gender: 'Co-ed', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-11-03', rating: 4.3, reviewsCount: 21,
    host: { name: 'Skyline Estates', role: 'Flat operator', since: 2021 },
  }),
  seed({
    id: '50', title: 'Hibiscus Girls PG',
    description: 'Mid-range girls PG with a dependable cook, weekly room cleaning and a parents waiting lounge. Double and triple sharing.',
    photos: [U[2], U[4]], amenities: [...PG_BASE, 'housekeeping'],
    price: 8200, location: { address: 'Alpha II, Greater Noida', lat: 28.4682, lng: 77.4982 },
    type: 'PG', occupancy: 3, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-11-16', rating: 4.2, reviewsCount: 61,
    host: { name: 'Shakuntala Devi', role: 'PG owner', since: 2017 },
  }),
  seed({
    id: '51', title: 'Engineer\'s Den (Boys PG)',
    description: 'PG full of engineering students — spare tools in the common room, a whiteboard for group study and tolerance for late-night project work.',
    photos: [U[11], U[5]], amenities: ['wifi', 'food', 'study desk', 'power backup', 'laundry', 'fridge', 'tv'],
    price: 7800, location: { address: 'Knowledge Park III, Greater Noida', lat: 28.4762, lng: 77.4995 },
    type: 'PG', occupancy: 2, gender: 'Boys', furnishing: 'Fully Furnished',
    verified: false, rating: 4.2, reviewsCount: 45,
    host: { name: 'Er. S. P. Singh', role: 'PG owner', since: 2018 },
  }),
  seed({
    id: '52', title: 'Courtyard Single Rooms',
    description: 'Single rooms arranged around a shaded courtyard with a hand pump and guava trees. Old-school, calm and very fairly priced.',
    photos: [U[2], U[8]], amenities: ['wifi', 'fridge', 'hot water'],
    price: 4800, location: { address: 'Kasna, Greater Noida', lat: 28.4542, lng: 77.5215 },
    type: 'Room', occupancy: 1, gender: 'Boys', furnishing: 'Semi Furnished',
    verified: false, rating: 3.9, reviewsCount: 17,
    host: { name: 'Bhola Ram', role: 'House owner', since: 2012 },
  }),
  seed({
    id: '53', title: 'Nova Nest Girls Residency',
    description: 'New-build girls residency with app-based meal booking, study pods on each floor and biometric access. Opened in 2025, everything still new.',
    photos: [U[5], U[2]], amenities: ['wifi', 'food', 'ac', 'housekeeping', 'laundry', 'cctv', 'study desk', 'fridge', 'gym'],
    price: 12500, location: { address: 'Knowledge Park II, Greater Noida', lat: 28.4728, lng: 77.4885 },
    type: 'PG', occupancy: 2, gender: 'Girls', furnishing: 'Fully Furnished',
    verified: true, verifiedAt: '2026-08-14', rating: 4.7, reviewsCount: 33,
    host: { name: 'Nova Nest Living', role: 'Residency operator', since: 2024 },
    reviews: [
      { author: 'Tanvi S.', program: 'B.Tech AI', rating: 5, date: '2026-10', text: 'Study pods on every floor mean you always find a quiet seat. Meal booking app actually works.' },
    ],
  }),
  seed({
    id: '54', title: 'The Professor\'s House',
    description: 'A retired professor lets two rooms in his house to postgraduate students. Library access included; conversations over tea, priceless.',
    photos: [U[11], U[9]], amenities: ['wifi', 'kitchen', 'study desk', 'fridge', 'balcony', 'hot water'],
    price: 8500, location: { address: 'Delta I, Greater Noida', lat: 28.4798, lng: 77.4928 },
    type: 'Room', occupancy: 1, gender: 'Co-ed', furnishing: 'Semi Furnished',
    verified: true, verifiedAt: '2026-09-02', rating: 4.9, reviewsCount: 8,
    host: { name: 'Prof. A. K. Srivastava', role: 'House owner', since: 2015 },
    reviews: [
      { author: 'Vivek D.', program: 'M.Sc Physics', rating: 5, date: '2026-04', text: 'Two rooms, one library, endless tea and advice. The best decision of my masters.' },
    ],
  }),
];

/* ------------------------------------------------------------------ */
/* Roommate profiles — seed data for the compatibility matcher         */
/* ------------------------------------------------------------------ */

const avatar = (seedName: string) => `https://picsum.photos/seed/roomie-${seedName}/160/160`;

export const mockRoommates: RoommateProfile[] = [
  {
    id: 'r1', name: 'Ananya Sharma', program: 'B.Tech CSE, 2nd year', gender: 'Female',
    avatarUrl: avatar('ananya'), area: 'Knowledge Park III',
    bio: 'Library person, early lectures, looking for a calm double-sharing near Gate 1. I cook simple veg food on weekends.',
    preferences: { budgetMax: 8000, sleepSchedule: 'Early riser', foodPreference: 'Vegetarian', studyHabits: 'Library regular', cleanliness: 'Spotless', guestsPolicy: 'Occasional guests' },
  },
  {
    id: 'r2', name: 'Rohan Mehta', program: 'B.Tech ECE, 3rd year', gender: 'Male',
    avatarUrl: avatar('rohan'), area: 'Alpha I',
    bio: 'Night-owl coder, mostly at the lab or with headphones on. Fine with guests if we plan it. Non-veg on Sundays.',
    preferences: { budgetMax: 10000, sleepSchedule: 'Night owl', foodPreference: 'Non-vegetarian', studyHabits: 'Music on', cleanliness: 'Moderate', guestsPolicy: 'Guests welcome' },
  },
  {
    id: 'r3', name: 'Priya Nair', program: 'MBBS, 1st year', gender: 'Female',
    avatarUrl: avatar('priya'), area: 'Delta I',
    bio: 'Anatomy keeps me busy; I study in the room and need quiet after 10. Vegetarian, tidy, early sleeper.',
    preferences: { budgetMax: 9000, sleepSchedule: 'Early riser', foodPreference: 'Vegetarian', studyHabits: 'Quiet room', cleanliness: 'Spotless', guestsPolicy: 'No guests' },
  },
  {
    id: 'r4', name: 'Arjun Patel', program: 'MBA, 1st year', gender: 'Male',
    avatarUrl: avatar('arjun'), area: 'Omega II',
    bio: 'Group-study person, case competitions every month. Flexible about food and sleep, not about a messy kitchen.',
    preferences: { budgetMax: 12000, sleepSchedule: 'Flexible', foodPreference: 'No preference', studyHabits: 'Group study', cleanliness: 'Moderate', guestsPolicy: 'Occasional guests' },
  },
  {
    id: 'r5', name: 'Sana Khan', program: 'B.Des, 2nd year', gender: 'Female',
    avatarUrl: avatar('sana'), area: 'Gamma II',
    bio: 'Studio work means odd hours and music while I sketch. Eggetarian, relaxed about guests, keeps her side tidy.',
    preferences: { budgetMax: 9500, sleepSchedule: 'Night owl', foodPreference: 'Eggetarian', studyHabits: 'Music on', cleanliness: 'Moderate', guestsPolicy: 'Guests welcome' },
  },
  {
    id: 'r6', name: 'Vikram Reddy', program: 'M.Tech CSE, 1st year', gender: 'Male',
    avatarUrl: avatar('vikram'), area: 'Knowledge Park II',
    bio: 'Research scholar schedule — library till late, up by nine. Vegetarian, wants a quiet, clean room near campus.',
    preferences: { budgetMax: 8500, sleepSchedule: 'Flexible', foodPreference: 'Vegetarian', studyHabits: 'Library regular', cleanliness: 'Spotless', guestsPolicy: 'No guests' },
  },
  {
    id: 'r7', name: 'Ishita Bose', program: 'B.Pharm, 3rd year', gender: 'Female',
    avatarUrl: avatar('ishita'), area: 'Alpha II',
    bio: 'Early riser, group study before exams, solo library otherwise. No strong food preference; occasional guests with notice.',
    preferences: { budgetMax: 7500, sleepSchedule: 'Early riser', foodPreference: 'No preference', studyHabits: 'Group study', cleanliness: 'Moderate', guestsPolicy: 'Occasional guests' },
  },
  {
    id: 'r8', name: 'Kabir Malhotra', program: 'BBA, 2nd year', gender: 'Male',
    avatarUrl: avatar('kabir'), area: 'Pari Chowk',
    bio: 'Social, sporty, out most evenings. Sleeps late, eats everything, happy to host friends on weekends.',
    preferences: { budgetMax: 11000, sleepSchedule: 'Night owl', foodPreference: 'Non-vegetarian', studyHabits: 'Group study', cleanliness: 'Relaxed', guestsPolicy: 'Guests welcome' },
  },
  {
    id: 'r9', name: 'Meera Joshi', program: 'PhD Scholar, Biotechnology', gender: 'Female',
    avatarUrl: avatar('meera'), area: 'Delta II',
    bio: 'Lab hours are long; I need a quiet single or a like-minded double. Vegetarian, very tidy, no overnight guests.',
    preferences: { budgetMax: 10500, sleepSchedule: 'Early riser', foodPreference: 'Vegetarian', studyHabits: 'Quiet room', cleanliness: 'Spotless', guestsPolicy: 'No guests' },
  },
  {
    id: 'r10', name: 'Aditya Singh', program: 'B.Tech IT, 1st year', gender: 'Male',
    avatarUrl: avatar('aditya'), area: 'Beta I',
    bio: 'First year, first time away from home. Flexible about most things, learning to cook, budget matters most.',
    preferences: { budgetMax: 6000, sleepSchedule: 'Flexible', foodPreference: 'Eggetarian', studyHabits: 'Library regular', cleanliness: 'Relaxed', guestsPolicy: 'Occasional guests' },
  },
];

/**
 * Backwards-compatible export used by the previous home page: the seed
 * listings with light editorial highlights attached. New code should use
 * `mockProperties` plus the ranking engine instead.
 */
export const mockPropertiesWithAiFeatures: Property[] = mockProperties.map((prop, index) => ({
  ...prop,
  aiHighlights:
    index % 4 === 0
      ? ['Great study environment', 'Quiet area', 'High-speed WiFi']
      : index % 4 === 1
        ? ['Close to dining options', 'Recently renovated', 'Secure building']
        : index % 4 === 2
          ? ['Popular choice', 'Near campus shuttle', 'Laundry included']
          : ['Budget friendly', 'Well maintained', 'Good sunlight'],
  isAiPowered: index < 5,
}));
