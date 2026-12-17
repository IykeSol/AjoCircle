# AjoCircle design system

Direction: **the esusu card, made digital.** Offline, an Ajo collector keeps a paper card and stamps a box each time you pay. AjoCircle borrows that object: warm paper, indigo ink like adire cloth, rubber-stamp marks for payments, and a ledger feel for numbers. It should feel like something your aunty already trusts, not a crypto dashboard.

Not based on studied reference sites (UXKIN was not connected). Based on the audience and the offline ritual.

## Color

| Token | Light | Role |
|---|---|---|
| `paper` | `#F4EEE2` | page background |
| `card` | `#FFFAF1` | raised surfaces, the esusu card |
| `ink` | `#1C1A16` | body text, headings |
| `ink-soft` | `#5E574B` | secondary text (7.0:1 on paper) |
| `line` | `#DED3C0` | borders, ledger rules |
| `indigo` | `#22306A` | primary: buttons, links, focus ring (adire) |
| `indigo-deep` | `#161F48` | primary hover, dark hero band |
| `palm` | `#D9541E` | accent only: "your turn", countdown, the one thing to look at |
| `leaf` | `#2D7349` | paid / success stamps |
| `ochre` | `#A8701A` | covered by deposit / warning |
| `clay` | `#A9301F` | missed, shortfall, errors |

No gradients. No dark mode for the hackathon; the paper look is the brand.

## Typography

- **Display: Young Serif** (400). Headings and big amounts. Warm, a little chunky, reads like a shop sign.
- **Body: Schibsted Grotesk** (400, 500, 700). Newspaper-born, good at small sizes on cheap phones.
- **Ledger: IBM Plex Mono** (400, 500). Amounts in tables, countdowns, addresses, tx hashes.

Scale (px / line-height): 13/18 caption, 15/22 small, 17/26 body, 20/28 lead, 26/32 h3, 34/40 h2, 46/50 h1, 64/66 hero (desktop only). Body never below 16px on mobile inputs to stop iOS zoom.

## Spacing and layout

4px base: 4, 8, 12, 16, 24, 32, 48, 72, 112. Content width 1120px; reading width 640px. Mobile first, single column under 768px. Sections are left-aligned, not centered stacks.

## Shape and depth

- Radius: 6px inputs and buttons, 14px cards. Stamps are circles.
- One shadow: `0 1px 0 #DED3C0, 0 10px 24px -14px rgba(28,26,22,.25)` (a card resting on a table).
- Cards have a 1px `line` border. Dashed rules (`border-dashed`) separate ledger rows, like a perforated card.

## Components

- **Primary button**: indigo fill, paper text, 48px tall on mobile. Hover: indigo-deep. Focus: 3px palm outline offset 2px. Disabled: line fill, ink-soft text.
- **Secondary button**: transparent, 1.5px ink border. **Quiet button**: underlined text link in indigo.
- **Stamp**: 40px circle, 2px border, rotated -8 to 8 degrees by seat, letter inside. Leaf = paid, ochre = covered, clay = short, dashed line = not yet.
- **Pot ring**: members seated around a circle in payout order; the current recipient's seat is palm.
- **Ledger row**: mono amount right-aligned, dashed bottom rule, tx link as short hash.
- **Inputs**: card fill, 1.5px line border, indigo border on focus, label above in plain words ("How much does each person pay?").
- **Notice**: left 3px bar in the state color, no icons-in-circles.

## Imagery and icons

No stock photos, no emoji. A single adire-style geometric pattern (SVG, indigo on indigo-deep) for the hero band and the empty states. Icons: hand-drawn minimal strokes only where needed (arrow, copy, external link) as inline SVG at 1.75 stroke.

## Copy rules

Plain English a market trader would use. Amounts as "20 tUSDC". Always say tUSDC is a test token with no value. No em dashes anywhere. No crypto words on the landing page (no "wallet", "on-chain", "smart contract" above the fold); explain them lower down.
