# StudentStay — design system

## The world: the campus noticeboard, v3 (editorial)

StudentStay looks like a well-kept noticeboard crossed with a printed
prospectus — executed now at an editorial standard. Paper washed with
pine, deep pine ink, one marigold signal colour. Pine is a *dominant
ground*, not an accent: the hero, the section bands and the footer sit
on deep pine, and paper is the reading ground between them. Students
meet this product in daylight, often on a phone outside a PG they are
about to visit — so the world is light-first, high-contrast and calm.
The dark theme is the same board after lights-out (deep pine, lamplit
marigold), not a different product.

v3 killed the two treatments that made v2 read as machine-made: the
italic serif hero and the all-cream ground. Display type is set
**upright** everywhere; Newsreader italics survive only where they are
genuinely editorial — testimonial pull-quotes and quoted notes inside
body copy. The paper itself changed: a cool pine wash instead of warm
cream, so the ground comes from the palette's own anchor colour rather
than the default "tasteful" off-white.

Explicitly *not* this world: violet/slate-blue gradients, glassmorphism,
glowing shadows, gradient headline text, stock shadcn grey, italic
display headlines, cream grounds. Those were the template defaults (and
the AI-startup archetypes) this system replaces.

## Tokens

Defined as HSL custom properties in `src/app/globals.css` and consumed
through the standard shadcn token names.

| Token | Light | Role |
|---|---|---|
| `--background` | `148 15% 92%` paper washed with pine | reading ground |
| `--card` | `150 24% 97%` lifted paper | raised surfaces (`.sheet`) |
| `--foreground` | `158 24% 13%` pine ink | text |
| `--primary` | `154 52% 21%` deep pine | actions, key UI, **band ground** (hero, roommate band, footer) |
| `--accent` | `36 95% 42%` marigold | signal only: match scores, best-value marks, the roommate band CTA |
| `--accent-foreground` | `45 55% 9%` ink | text on marigold — **never white** (fails contrast) |
| `--muted-foreground` | `155 14% 31%` | secondary text and placeholders (≥ 4.5:1 on paper) |
| `--border` | `150 12% 76%` | hairlines; dashed variants separate ledger rows |

Dark theme: background `158 28% 8%`, primary becomes a soft leaf
`146 42% 52%` with ink text, marigold brightens to `38 92% 52%`.

## Type

| Voice | Face | Used for |
|---|---|---|
| Display | **Newsreader** (serif, upright; italic only in pull-quotes) | headlines, listing titles, testimonial quotes |
| UI/body | **Public Sans** | everything else |
| Figures | **IBM Plex Mono**, tabular | prices, distances, ratings, scores, coordinates |

The scale has obvious steps: `.display-hero` (clamp 2.6–4.6 rem, −0.03 em
tracking, 1.02 leading) → `.section-title` / `.page-title` (3xl–4xl,
−0.02 em) → card titles (lg–xl) → body. Body measure is capped at
65–75 ch (`.section-lede` 65 ch, `.lede-on-pine` 62 ch). Figures are
data, so figures are mono — a price should read like a ledger entry,
not like marketing copy.

## Composition rules

- Bands carry the rhythm: pine (hero, roommates, footer) alternating
  with paper sections; cards never sit on pine except the search sheet
  in the hero, which is the hero's working centre.
- Cards are paper sheets (`.sheet`): 1px hairline border, one soft
  offset shadow, no hover glow, no scale tricks.
- Ledgers over cards: figures, score breakdowns and the distance table
  are ruled lists with dashed separators.
- Marigold is rationed: if everything is signal, nothing is.
- One motion moment: content rises gently on first view (`rise`,
  exponential ease-out); `prefers-reduced-motion` disables it.
- Browser surfaces are themed too: selection is marigold, scrollbars
  and focus rings are pine, the caret is pine, placeholders are
  full-strength muted ink.
- No eyebrows/kickers above headings, no gradient text, no emoji icons —
  Lucide only, one stroke weight.
- Operate surfaces (dashboard, host, admin, chat) use the same sheet,
  the same `.page-title` head and the same tokens — they are the same
  product, not an admin afterthought.
