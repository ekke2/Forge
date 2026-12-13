# Forge design system: "The Workshop"

Forge should feel like a place where software is built with intention: a quiet, well-ordered
workspace for developers. It should be warm and understated, precise in its hierarchy, and never
decorative for the sake of it.

This document records the decisions behind the redesign. The implementation lives in
`app/globals.css` (tokens), `tailwind.config.ts` (token wiring), `components/ui/*` (primitives)
and `components/brand/logo.tsx` (brand signature).

## Brand signature

- The existing **F.** mark is kept unchanged: a geometric F, plus a diamond spark that forms the
  full stop. Only its colouring changes.
- In the product it sits in a compact clay chip (`ForgeChip`): a subtly rounded square in muted
  clay `#B77B55`, with the F in warm ivory `#F7F3EA` and the spark in graphite `#2B2F2B`. The
  two tones keep the "F." reading as two parts, as in the original mark.
- `Logo` is the chip followed by the "Forge" wordmark in Geist Semibold with tight tracking
  (−0.025em). Sizes `xs`, `sm`, `md` and `lg` keep the chip-to-wordmark spacing and the optical
  alignment consistent.
- The favicon (`app/icon.svg`, `public/favicon.svg`) and the Open Graph image use the same chip.

## Colour

Warm light mode is the default. Dark mode is a complementary warm graphite, not an inversion.
All tokens are HSL channels, so Tailwind alpha modifiers work (`bg-clay/10`).

| Role | Token | Light | Dark | Use |
|---|---|---|---|---|
| Background | `background` | ivory `#F4F1E9` | `#181A17` | App canvas |
| Paper | `card`, `popover` | `#FAF8F3` | `#1F211E` | Lists, panels, menus |
| Soft surface | `surface`, `muted` | `#EAE6DC` | `#262825` | Wells, column backgrounds, chips |
| Sidebar | `sidebar` | `#EAE5DA` | `#151714` | Navigation rail |
| Text | `foreground` | graphite `#292D29` | `#E8E4DA` | Primary text |
| Secondary text | `muted-foreground` | `#66645B` (5.4:1) | `#A39F94` | Descriptions, metadata |
| Tertiary text | `subtle` | stone | stone | Timestamps, counters, hints |
| Primary action | `primary` | graphite | ivory | Main buttons |
| Brand accent | `clay` / `clay-soft` | `#9E6745` / `#B77B55` | `#CB8F68` | Brand, active nav icon, focus ring, "in progress" |
| Success | `success` | forest `#4F6A4C` | `#8DAA88` | Open, passing, done |
| Warning | `warning` | ochre `#8A6A28` | `#D1AE65` | In review, needs attention |
| Danger | `destructive` | brick `#A6493A` | `#DB8170` | Errors, closed PRs, deletions |
| Info | `info` | steel `#4E6680` | `#8EA9C4` | Merged, closed issues, medium priority |
| Lines | `border` / `border-strong` | `#DCD6C9` / darker | — | Hairlines, hover borders |

Rules:

- Clay is the only brand colour, and it is used sparingly: the logo chip, the active navigation
  icon, active tab underlines, the focus ring, selections and the "In Progress" state. It is
  never used for large fills.
- Primary buttons are graphite (ivory in dark mode). There is one primary action per view.
- Status always pairs a colour with an icon or label; colour is never the only signal.
- `clay` (text) and `clay-soft` (fill) are separate tokens so clay text keeps AA contrast on
  ivory.
- There are no gradients, no neon and no purple.

## Typography

| Family | Token | Role |
|---|---|---|
| **Geist** | `font-sans` | All interface text |
| **Geist Mono** | `font-mono` | Issue and PR numbers, SHAs, branches, repo names, eyebrows, counters |
| **Instrument Serif** | `font-display` | Marketing, auth and onboarding headlines only |

Hierarchy:

- Marketing display: serif, 44–76px, tracking −0.01em, with italic clay for emphasis.
- Page title (app): 15px semibold, −0.01em. Detail titles: 24px semibold, −0.02em.
- Section label (`.eyebrow`): mono, 10.5–11px, uppercase, +0.08em tracking.
- Body: 13.5–14px. Metadata: 11–12px, often mono.
- Buttons and navigation: 13–13.5px medium.

## Shape, depth, motion

- Radius base is 6px (`rounded-md`). Lists and panels use 8px (`rounded-lg`), dialogs and
  marketing frames 10px (`rounded-xl`), and chips and badges 4px. Large pill shapes are not
  used, except for labels and avatars.
- Shadows are warm and minimal: `shadow-xs` (a one-pixel lift for lists and inputs), `sm`, `md`
  (menus and featured cards) and `lg` (dialogs and the product preview).
- Elevation runs from the canvas (`background`) to paper (`card`) to popover.
- Transitions are 150ms ease-out on colour, border and shadow. Buttons press with a 1px
  translate. All motion is reduced under `prefers-reduced-motion`.
- Focus: a 2px clay ring with offset on buttons and links; inputs get a clay border plus a soft
  3px clay halo.

## Layout and components

- **App shell:** a 248px sidebar containing the brand signature, a project switcher (with a mono
  monogram), the ⌘K search and grouped navigation. The active item is a raised paper pill with
  a clay icon. On mobile, a top bar shows the brand, the project name and search, and the
  navigation sits in a sheet.
- **Page header:** sticky and translucent, with a 15px title, a muted description and actions
  on the right. Tabs inside it use a clay underline.
- **Detail bar:** a sticky breadcrumb (`Issues / #123`) with a "View on GitHub" link.
- **Lists:** `.list-surface` gives a paper surface with hairline rows, row hover and focus
  states, mono numbers and right-aligned mono timestamps. The design prefers lists to cards.
- **Board:** soft-surface columns with a coloured status dot and a mono count chip, and paper
  cards that lift on hover. On mobile the columns scroll horizontally with snap points.
- **Metrics:** one bordered strip with hairline dividers, rather than four separate cards.
- **Badges:** 4px chips with a 10% tint and a coloured label.
- **Tooltips:** inverted (graphite on ivory) for contrast.
- **Empty states:** dashed outline, a small icon tile, one sentence and one action.
- **Errors:** a warm ochre tint with the technical detail in mono.

## Breakpoints

These are the Tailwind defaults: `sm` 640, `md` 768 (the sidebar appears), `lg` 1024 (the
detail sidebars appear), `xl` 1280 (the board shows four columns).

## Accessibility

- Text tokens meet WCAG AA on their intended surfaces. Muted text is at least 4.5:1, and clay
  text uses the darker `clay` token.
- Every interactive element has a visible keyboard focus state. Navigation uses
  `aria-current`.
- Pages use semantic landmarks (`header`, `nav`, `main`, `aside`) and labelled sections.
