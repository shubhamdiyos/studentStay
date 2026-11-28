# StudentStay — design system

## The world: the campus noticeboard

StudentStay looks like a well-kept noticeboard crossed with a printed
prospectus: warm paper, deep pine ink, one marigold signal colour.
Students meet this product in daylight, often on a phone outside a PG
they are about to visit — so the world is light-first, high-contrast and
calm. The dark theme is the same board after lights-out (deep pine,
lamplit marigold), not a different product.

Explicitly *not* this world: violet/slate-blue gradients, glassmorphism,
glowing shadows, gradient headline text, stock shadcn grey. Those were
the template defaults this system replaces.

## Tokens

Defined as HSL custom properties in `src/app/globals.css` and consumed
through the standard shadcn token names.

| Token | Light | Role |
|---|---|---|
| `--background` | `44 41% 93%` warm paper | page ground |
| `--card` | `45 52% 97%` lighter paper | raised surfaces |
| `--foreground` | `158 24% 13%` pine ink | text |
| `--primary` | `154 52% 21%` deep pine | actions, key UI |
| `--accent` | `36 95% 42%` marigold | signal only: match scores, best-value marks, the roommate band CTA |
| `--accent-foreground` | `45 55% 9%` ink | text on marigold — **never white** (fails contrast) |
| `--muted-foreground` | `155 13% 35%` | secondary text (≥ 4.5:1 on paper) |
| `--border` | `40 22% 79%` | hairlines; dashed variants separate ledger rows |

Dark theme: background `158 28% 8%`, primary becomes a soft leaf
`146 42% 52%` with ink text, marigold brightens to `38 92% 52%`.

## Type

| Voice | Face | Used for |
|---|---|---|
| Display | **Newsreader** (serif, incl. italic) | headlines, listing titles, testimonial quotes |
| UI/body | **Public Sans** | everything else |
| Figures | **IBM Plex Mono**, tabular | prices, distances, ratings, scores, coordinates |

Figures are data, so figures are mono — a price should read like a
ledger entry, not like marketing copy.

## Composition rules

- Cards are paper sheets: 1px hairline border, one soft offset shadow,
  no hover glow, no scale tricks.
- Ledgers over cards: figures, score breakdowns and the distance table
  are ruled lists with dashed separators.
- Marigold is rationed: if everything is signal, nothing is.
- One motion moment: content rises gently on first view (`rise`,
  exponential ease-out); `prefers-reduced-motion` disables it.
- Browser surfaces are themed too: selection is marigold, scrollbars and
  focus rings are pine.
- No eyebrows/kickers above headings, no gradient text, no emoji icons —
  Lucide only, one stroke weight.
