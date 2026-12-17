# AjoCircle

**Ajo that keeps its own books.** A rotating savings circle (Ajo, Esusu, Adashi, Susu) on Stellar, built for Stellar Hacks: Full Orbit.

Millions of people in Nigeria and across West Africa save through Ajo: every member pays a fixed amount each week, and each week one member takes the whole pot. It works on trust in the collector, and sometimes the collector disappears. AjoCircle moves the rules into a Soroban smart contract. The pot sits in the contract, the payout order is fixed and public, and a missed payment is covered from that member's deposit and written down for everyone to see.

Members sign up with a **passkey** (fingerprint or face unlock). No seed phrase, no wallet app, and no XLM: AjoCircle pays every network fee.

**Live demo: https://ajocircle-liard.vercel.app** (demo circle: [/c/1](https://ajocircle-liard.vercel.app/c/1))

> Everything runs on **Stellar testnet**. tUSDC is a test token with no value.

## Deployed on testnet

| What | ID |
|---|---|
| Ajo circle contract | [`CDN4Q3KKABSWRAIDNNRMOJK6S4W2ZOANT5QDONXSLX6VQREOBNSG55T3`](https://stellar.expert/explorer/testnet/contract/CDN4Q3KKABSWRAIDNNRMOJK6S4W2ZOANT5QDONXSLX6VQREOBNSG55T3) |
| tUSDC test token (with faucet) | [`CCUSUVGMGLCFHV77ENBDXKF2L3QEFWID5KV4ELKDLKRIIV2IELRFPLWP`](https://stellar.expert/explorer/testnet/contract/CCUSUVGMGLCFHV77ENBDXKF2L3QEFWID5KV4ELKDLKRIIV2IELRFPLWP) |
| Fee sponsor account | [`GDNZFIZXBKDAWVLNFDG6NYNJOLE54T5ABNNYTARNYZMFBDIJUJDN23QQ`](https://stellar.expert/explorer/testnet/account/GDNZFIZXBKDAWVLNFDG6NYNJOLE54T5ABNNYTARNYZMFBDIJUJDN23QQ) |

Real testnet transactions, all fee-sponsored through `/api/relay`:

| Step | Transaction |
|---|---|
| Circle #1 created | [`a3974db1…`](https://stellar.expert/explorer/testnet/tx/a3974db13f4d01a9a9314faada126dc05cf05c466db900708e0fb77e247c65e7) |
| Member joins | [`dce2df7b…`](https://stellar.expert/explorer/testnet/tx/dce2df7b32d731d5e2a85d7b310b44b70e78207c374629afb31e093446ab0276) |
| Circle started | [`d66a22c6…`](https://stellar.expert/explorer/testnet/tx/d66a22c62f487820ae53daac28fcd976cc6cf55fb7f9eef8812285ff34653582) |
| Contribution | [`a3d03194…`](https://stellar.expert/explorer/testnet/tx/a3d03194f42d51e610e07cfdfbbe8776c868973e0c82fdee90929f9b72ab0b86) |
| Round 1 payout | [`d5b87b79…`](https://stellar.expert/explorer/testnet/tx/d5b87b79f3b9557ea398c582735dc049430528b588b838dd296061f57976ed97) |
| Passkey smart account deployed | [`ab4979f2…`](https://stellar.expert/explorer/testnet/tx/ab4979f2419163f84cef98baa28581b6a8885e99c3244197f377855f2ec07e75) |
| Circle #2 created, signed by that passkey | [`30d712bb…`](https://stellar.expert/explorer/testnet/tx/30d712bb96f7a4c087b51c36701c7d8e3a07304af6a824e2765e68667d2e3b3f) |
| Passkey account deployed via the **live Vercel relay** | [`4578646c…`](https://stellar.expert/explorer/testnet/tx/4578646c8bde364e30b58b6525bf8c95b6bdb2db6428b759a03c4e906dfbb3ab) |
| Circle #3 created via the live relay, passkey-signed | [`62ab8354…`](https://stellar.expert/explorer/testnet/tx/62ab8354feb444b0ce51dec28d2420668c172a43e7b54ba4b3821120487751a0) |

## How it works

```mermaid
flowchart LR
  U[Member's phone<br/>passkey or Freighter] -- "1. simulate call<br/>(public RPC)" --> RPC[(Stellar testnet RPC)]
  U -- "2. sign own auth entry only" --> U
  U -- "3. POST {func, auth}" --> R["/api/relay<br/>Vercel function"]
  R -- "4. allow-list check,<br/>re-simulate, sign as source,<br/>pay fee" --> RPC
  RPC --> A[Ajo contract]
  A -- transfer --> T[tUSDC token]
  A -. events .-> RPC
  U -- "reads: state + events" --> RPC
```

- **No backend, no database.** Every screen reads straight from the contract through Stellar's public RPC. Receipts come from contract events.
- **Passkeys.** [smart-account-kit](https://github.com/stellar/smart-account-kit) deploys an OpenZeppelin smart account per user, with the passkey as signer. The WebAuthn signature is checked on-chain by the verifier contract.
- **Sponsored fees.** The browser simulates each call with the sponsor as transaction source, so the only thing the user signs is their own Soroban authorization entry. `/api/relay` speaks the smart-account-kit relayer protocol (`{func, auth}`), so it also deploys new passkey accounts. It:
  - only sponsors calls to the Ajo contract, `faucet` on tUSDC, and deploys of the approved smart-account WASM,
  - rejects any authorization that would come from the sponsor itself (checked before and after simulation),
  - caps the fee at 5 XLM per transaction,
  - rate-limits per IP and per signer (in memory, 12 per minute).
- **Freighter fallback.** People who already use a Stellar wallet can connect Freighter. Their fees are sponsored the same way.

### Contract rules (`contracts/ajo`)

| Function | Who | What |
|---|---|---|
| `create_circle(creator, name, token, amount, period_secs, max_members, deposit)` | creator | Makes a circle and joins the creator as seat 1 (takes their deposit). 2 to 12 members. |
| `join(id, member)` | member | Takes the deposit. Rejects full, started, and duplicate joins. |
| `leave(id, member)` | member | Before start only. Refunds the deposit, reorders seats. |
| `start(id)` | creator | Needs 2+ members. Payout order is join order. |
| `contribute(id, member)` | member | Pays this round. Rejects double payment. |
| `payout(id)` | anyone | Allowed once everyone paid, or the round deadline passed. Unpaid members are charged from their deposit. Pays the pot, advances the round, completes after the last. Can never pay a round twice. |
| `withdraw_deposit(id, member)` | member | After completion, returns what is left of the deposit. |
| `get_circle`, `get_round`, `get_round_status`, `get_member`, `get_members`, `list_circles`, `circles_of`, `circle_count` | anyone | Reads. |

Events: `created`, `joined`, `left`, `started`, `paid`, `missed`, `payout`, `completed`, `withdrew`.

**When a deposit is too small.** If a member misses a round and their remaining deposit is less than the contribution, the contract takes what is left, pays the pot short, marks that member `Short` for the round, and adds the gap to `total_shortfall`. It does not revert. Reverting would freeze the whole circle because of one person, and the people who did pay would never get their turn. The shortfall is visible to every member on the circle page.

Every function that moves money uses `require_auth`. Arithmetic is checked. Storage TTLs are extended on every read and write.

## Status

**Works, verified on testnet**
- Contract with 16 tests (all pass) plus 2 token tests: full happy path over all rounds, double contribution, double payout, non-member, join after start, full and duplicate joins, creator-only start, missed payment covered by deposit, deposit too small (short pot), early payout rejected, deposit withdrawal, leave and refund.
- tUSDC test token with a public `faucet` (500 tUSDC, 5 minute cooldown per address).
- Fee-sponsoring relay: full circle lifecycle run through it by `npm run seed`.
- Passkey smart accounts: account deploy and a passkey-signed `create_circle` through the relay, run by `scripts/passkey-e2e.mjs` with a software authenticator.
- All pages: landing, create, join, circle (pot ring, countdown, the esusu card of every round, actions, receipts), my circles. Mobile-first, checked at 375px.

**Not verified / mocked**
- The real browser passkey prompt (Windows Hello, Face ID, Android) was not clicked through by an automated test, because it needs a human finger. The same kit code path was run end to end with a software authenticator.
- Freighter signing was not tested with the extension installed.
- The naira figure is a fixed-rate estimate (`NEXT_PUBLIC_NGN_PER_USD`, default 1550), labelled as an estimate.
- The relay's rate limit lives in memory, so it resets when the serverless function cold-starts. Fine for a testnet demo, not for production.
- One sponsor account sends every transaction. Under heavy parallel use, sequence-number clashes are retried up to 3 times; a channel-account pool would fix this properly.

**Not built**
- Yield on the waiting pot (Blend). Left out on purpose: the core had to work first, and an honest working core beats a broken extra.
- Receipts older than the RPC's retention window (about 7 days on public testnet) are not shown. The contract state itself is permanent; only the event list ages out.

**Next**
- Blend yield behind a per-circle flag, split equally at the end.
- Reminders (WhatsApp or SMS) before a round's deadline.
- Real testnet USDC from Circle as a token option.

## How to run

Needs Node 22.12+, and for the contracts Rust (with the `wasm32v1-none` target) and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli).

```bash
npm install
cp .env.example .env.local     # then set SPONSOR_SECRET (see below)
npm run dev                    # http://localhost:3000
```

The app defaults to the deployed testnet contracts above, so it reads live data with no config. To **send** transactions, the relay needs a funded testnet key:

```bash
stellar keys generate ajo-sponsor --network testnet --fund
stellar keys show ajo-sponsor     # put this in .env.local as SPONSOR_SECRET
stellar keys address ajo-sponsor  # put this in .env.local as NEXT_PUBLIC_SPONSOR_ADDRESS
```

Environment variables (`.env.example`):

| Name | Side | Notes |
|---|---|---|
| `SPONSOR_SECRET` | server | Testnet-only secret of the fee sponsor. Never commit it. |
| `NEXT_PUBLIC_SPONSOR_ADDRESS` | public | Its public key. |
| `NEXT_PUBLIC_AJO_CONTRACT_ID` | public | Defaults to the deployment above. |
| `NEXT_PUBLIC_TUSDC_CONTRACT_ID` | public | Defaults to the deployment above. |
| `NEXT_PUBLIC_RPC_URL` | public | Defaults to `https://soroban-testnet.stellar.org`. |
| `NEXT_PUBLIC_NGN_PER_USD` | public | Rate for the naira estimate. |

Other commands:

```bash
npm run test:contracts          # cargo test: all contract tests
bash scripts/deploy.sh          # build + deploy both contracts to testnet, writes .env.local
npm run seed                    # with the app running: demo circle through the relay
node scripts/passkey-e2e.mjs    # with the app running: passkey account + signed call
```

`deploy.sh` also pre-pays the contracts' code and instance TTL. Without that, the first user call would have to pay rent on the whole 17 KB wasm (about 115 XLM), far above the relay's fee cap.

### Deploy to Vercel (free Hobby plan)

1. Import the repo in Vercel (framework: Next.js, no settings to change).
2. Add `SPONSOR_SECRET` and `NEXT_PUBLIC_SPONSOR_ADDRESS` as environment variables.
3. Deploy. Passkeys are bound to the domain, so accounts made on localhost will not sign in on the Vercel URL; make a new one there.

## Repo map

```
contracts/ajo      Soroban circle contract + tests
contracts/tusdc    test stablecoin with faucet
app/               Next.js App Router pages, app/api/relay = fee sponsor
lib/ajo.ts         contract reads, writes, events
lib/wallet.tsx     passkey (smart-account-kit) and Freighter signers
components/        UI: pot ring, stamps, esusu card, sign-in sheet
scripts/           deploy.sh, seed.mjs, passkey-e2e.mjs
DESIGN.md          design system (colors, type, components)
```

## Design

The interface is built around the paper esusu card that offline collectors stamp each time you pay: warm paper, adire indigo, rubber stamps for payments, and a ledger for numbers. Type is Young Serif, Schibsted Grotesk and IBM Plex Mono. See `DESIGN.md`.
