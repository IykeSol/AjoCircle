# AGENTS.md

AjoCircle: Ajo / Esusu rotating savings circle on Stellar testnet. Next.js app + two Soroban contracts.

## Run

- Install: `npm install`
- App: `npm run dev` (http://localhost:3000). Reads work with no env. Writes need `SPONSOR_SECRET` and `NEXT_PUBLIC_SPONSOR_ADDRESS` in `.env.local` (testnet key, see README).
- Type check: `npm run lint`. Build: `npm run build`.
- Contract tests: `npm run test:contracts` (cargo test). On Windows use the `stable-x86_64-pc-windows-gnu` toolchain if MSVC has no Windows SDK.
- Deploy contracts: `bash scripts/deploy.sh` (needs `stellar` CLI; writes `.env.local` and `contracts.testnet.json`).
- With the app running: `npm run seed` (demo circle through the relay), `node scripts/passkey-e2e.mjs` (passkey path).

## Rules

- Testnet only. Never commit `.env.local` or any secret.
- Every write goes through `app/api/relay/route.ts`. Keep its allow-list and the "sponsor never authorizes" checks.
- `@stellar/stellar-sdk` 17 uses the class-based XDR API (`.type`, properties, `toBytes()`), not `.switch()`.
- UI tokens live in `app/globals.css` and `DESIGN.md`. No em dashes in user-facing copy.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes , APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` , verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
