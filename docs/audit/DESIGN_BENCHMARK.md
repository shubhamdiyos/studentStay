# StudentStay — Design Benchmark

**Date:** 28 November 2026 · **Captures:** `~/workspace/studentstay/benchmark/`
(outside the repo) — `studentstay-home.png`, `studentstay-property.png`,
`studentstay-map.png`, `studentstay-roommates.png`, desktop 1440×900.
**Benchmark standard:** the Impeccable craft floor
(`~/workspace/custom-skills/impeccable/reference/craft-floor.md`) plus the
detector, applied to StudentStay and to the patterns of Airbnb,
Booking.com, Stanza Living and UniAcco.

## Method — and one honest limitation

StudentStay's pages were captured from a local production build of the
exact deployed commit (`84784c6`, `next build && next start`), because this
environment's Chromium cannot reach the public internet (the egress proxy
refuses browser tunnels, while command-line fetches succeed). The live
site's HTML was fetched and spot-checked — the live homepage carries the
same H1 and markup as the captured build, so the captures represent the
live deployment faithfully.

**Reference-site screenshots could not be produced in this environment**
for the same reason; attempts returned proxy error pages, which were
discarded rather than presented as evidence. The reference critique below
is grounded in the fetched content of those products' public pages
(Stanza Living's city page read in full; UniAcco and Airbnb via their
public search and help surfaces) and in their well-established layout
patterns. Re-capturing the four reference pages from an unrestricted
network is a 15-minute follow-up, flagged in
`docs/audit/IMPLEMENTATION_PLAN.md`.

## Detector findings (Impeccable, against the deployed build)

**5 anti-patterns found, 6 advisory notes.** This is the count that
matters: the current design is *not* detector-clean, and two of the five
findings go to the heart of the "still looks AI-made" complaint.

| # | Finding | Where | Why it reads as machine-made |
|---|---|---|---|
| 1 | **Italic serif display hero** | Home H1, Newsreader italic at 60 px | The detector names this the single most common AI-startup hero treatment of the last two years. Our H1 is exactly that shape. |
| 2 | **Cream palette** | Page ground `rgb(244, 241, 230)` | The detector flags warm cream/paper grounds as the default "tasteful" AI surface — and the craft floor's rule 9 describes this design almost verbatim: cream ground + serif display + muted accent is a named archetype, not a coincidence. The noticeboard concept is sound; its current execution sits inside the archetype it needs to escape. |
| 3 | **Low contrast 3.8:1** | Search input placeholder (`#718379` on `#fbf9f3`) | Fails WCAG AA (needs 4.5:1). Reference products are ruthless about legibility at small sizes. |
| 4 | **Line length ≈ 90 characters** | Hero sub-copy, 2 of 3 lines | Editorial measure is 45–75 characters; 90 reads as unedited generated prose. |
| 5 | **Skipped heading level** | "Browse every stay" (H2) → filter panel "Monthly budget" (H4) | A structural smell screen readers and design systems both trip on. |
| — | 6 advisory notes | Single-word final lines ("yours.", "Sharda.") across headings | Minor; fixed by the measure change in #4. |

Craft-floor rules the current design *passes*, for the record: no
kick/eyebrow labels, no gradient text, no >1 px side borders, no
glassmorphism, no hero-metric template, no icon-tile card grid as page
structure, no modal-first patterns. The bones are disciplined; the skin
is generic.

## Side-by-side: what real accommodation products do that StudentStay doesn't

| Pattern | Reference products | StudentStay today | Gap severity |
|---|---|---|---|
| **Photography leads** | Airbnb cards are ~80 % photograph with an in-card carousel; Booking leads with a 5-image mosaic; UniAcco galleries are the listing. Photography is *of the actual property*. | Cards and the detail gallery exist, but the detail page's lead image for "Lunar Living Suites" is a neon "Hostel" stock photograph that contradicts the listing's own name and type. Every photo in the catalogue is generic stock. | **High** — imagery truthfulness is a trust feature, not decoration. |
| **Map-split search** | Airbnb and Booking search = results list beside a sticky map with price pins; hovering a card highlights its pin. | The map is a separate page, list and map never interact, pins carry no prices — and in production (no Maps key) the page is a text ledger of distances. The ledger is honest and even charming, but it is not a map product. | **High** |
| **Density & scannability** | Airbnb shows a deep grid of compact cards; Booking rows pack price, score, perks and urgency into one scan line; Stanza lists per-property "starts from ₹X/month" with amenity strips. | The home page is airy to a fault: hero + 3 recommendations + a browse grid, with a long filter column. It reads as a brochure for 54 listings rather than a marketplace of them. | Medium |
| **Filter ergonomics** | Booking shows a count beside every facet; Airbnb has a price histogram and a sticky filter bar; both persist filters in the URL. | Sliders (budget range, distance) and chips are genuinely good, but there are no facet counts, no price distribution, no active-filter summary, and filter state is not in the URL, so a filtered view cannot be shared. | Medium |
| **Trust signals with numbers** | Booking: score badge + review count on every row ("8.5 · 1,240 reviews"). Airbnb: "Guest favourite", host years, response rate. Stanza: "No Brokerage", CCTV/biometric entry, KYC — safety is a headline, not a footnote. | A verified tick and a match percentage. Review counts are thin and (being seed data) unearned; safety attributes are buried in the amenity list; there is no verified-*date*, no host tenure, no response behaviour. | **High** |
| **Money transparency** | Booking shows the total with taxes; Stanza foregrounds "no brokerage"; UniAcco runs a price-match guarantee. | Rent per month only. No deposit, no fees, no bills-included line — because the data model lacks the fields (`docs/audit/FEATURE_GAP.md` §2). Design cannot fix a schema gap, but the detail page already has the right vessel (the figures ledger) waiting for the fields. | Medium |
| **Persistent search** | Airbnb keeps search in the header on every page; Booking likewise. | Search exists only in the home hero. From a property page, refining a search means starting over. | Medium |
| **Visit / action pathway** | Stanza puts "schedule a visit" on every property; UniAcco routes to an expert callback. | The enquiry form is a dead end into a mock chat (functional gap, `FEATURE_GAP.md` §5) — and visually it asks for a phone number before it has earned trust. | **High** (mostly functional) |
| **Post-move-in life** | Stanza's resident app (meals, housekeeping, dues) is retention machinery no marketplace rival matches. | Out of scope for v2, but worth naming: StudentStay's roommate matcher is its equivalent differentiator and is currently the *least* productised surface (seed profiles, no contact path). | Low (strategic note) |

## What StudentStay already does better — keep

- **Score breakdowns.** The "Why this ranks here" bars on the detail page
  and the per-factor roommate breakdowns are more transparent than
  anything the four reference products show. This is the brand.
- **The ledger motif.** Dashed rules, mono figures, "counted and checked"
  language — a real identity, distinct from every rival's glossy sameness.
  The fix is to push it further (see below), not to abandon it for a
  generic marketplace skin.
- **Honest empty states.** "No map key, here is the distance ledger
  instead" is the right instinct; production keeps the pattern.

## Elevation moves for the implementation phase

Ordered by impact on the "AI slop" verdict:

1. **Break the cream archetype (detector findings 1–2).** Keep paper as a
   *card* surface, but make deep pine a dominant ground in real bands —
   hero base, section dividers, footer — and let marigold appear at full
   strength in more signal moments. Set the H1 upright (drop the italic),
   tighten its leading, and reserve Newsreader italics for genuine
   editorial moments (testimonial pull-quotes, the verified note). The
   noticeboard survives; the "warm minimal startup" reading does not.
2. **Photography discipline.** 4:3 image-dominant cards with an in-card
   carousel once hosts upload real photos; a 5-image mosaic on the detail
   page; a hard rule that a listing's lead photo must depict that listing
   (enforced socially by the review queue, technically by requiring
   host-uploaded photos for `published` — stock URLs become seed-only).
3. **Map-split search.** A `/search` view: results left, sticky map right
   with price pins (and the distance ledger as the no-key fallback,
   keeping today's honesty). Hover-sync between card and pin.
4. **Trust row on every card.** Verified tick *with its date* ("Verified
   Mar 2026"), review score + count once reviews are real, and a safety
   strip (CCTV · Warden · Biometric) rendered from structured attributes
   on the detail page.
5. **Filter ergonomics.** Facet counts computed from the catalogue, a
   budget histogram on the range slider, active-filter chips with
   clear-all, and filter state in the URL (shareable searches — this also
   fixes the roommate/compare sharing asymmetry).
6. **Legibility fixes (detector 3–5).** Muted text darkened to ≥ 4.5:1 on
   paper (`#718379` → ≈ `#46564c`); hero measure capped ≈ 65 characters;
   heading order repaired (filter sections become H3).
7. **Sticky action card on the detail page.** Rent + deposit +
   bills-included breakdown in the figures ledger style, with "Enquire"
   and (once hosts exist) "Schedule a visit" — the pattern every rival
   uses because it converts.
8. **Density pass on browse.** One more column at wide breakpoints,
   tighter card vertical rhythm, and a compact list view toggle for
   returning users who are comparing prices, not browsing vibes.
