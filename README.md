# Turnpot

**Your turn at the pot, kept honest.** A rotating savings circle (Ajo, Esusu, Adashi, Susu) on Stellar, built for Stellar Hacks: Full Orbit.

Millions of people in Nigeria and across West Africa save through Ajo: every member pays a fixed amount each week, and each week one member takes the whole pot. It works on trust in the collector, and sometimes the collector disappears. Turnpot moves the rules into a Soroban smart contract. The pot sits in the contract, the payout order is fixed and public, and a missed payment is covered from that member's deposit and written down for everyone to see.

Members sign up with a **passkey** (fingerprint or face unlock). No seed phrase, no wallet app, and no XLM: Turnpot pays every network fee.

**Live demo: https://turnpot-app.vercel.app** (demo circle: [/c/2](https://turnpot-app.vercel.app/c/2), Blend earning circle: [/c/3](https://turnpot-app.vercel.app/c/3), defaulter loses their turn: [/c/1](https://turnpot-app.vercel.app/c/1)). The older address ajocircle-liard.vercel.app serves the same app, but passkeys are tied to the address you signed up on.

> Everything runs on **Stellar testnet**. All money is **test USDC** (Blend's testnet USDC) with no value. New accounts get 100 free.

## Deployed on testnet

| What | ID |
|---|---|
| Ajo circle contract | [`CCNVGZA6OLKRAQBELE7BF7VY7ERLNLQSQN7SHBFPS4DNPYIQ7FR26XOS`](https://stellar.expert/explorer/testnet/contract/CCNVGZA6OLKRAQBELE7BF7VY7ERLNLQSQN7SHBFPS4DNPYIQ7FR26XOS) |
| Test USDC (Blend testnet USDC, used by all circles) | [`CAQCFVLO…RCJU`](https://stellar.expert/explorer/testnet/contract/CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU) |
| tUSDC (our first test token, kept for older circles) | [`CAEZZHMKHKFUJ3HZLMZRGRHEGBX2AYFWD6BTJ6XFIBARMDPMCL4D26PN`](https://stellar.expert/explorer/testnet/contract/CAEZZHMKHKFUJ3HZLMZRGRHEGBX2AYFWD6BTJ6XFIBARMDPMCL4D26PN) |
| Fee sponsor account | [`GDNZFIZXBKDAWVLNFDG6NYNJOLE54T5ABNNYTARNYZMFBDIJUJDN23QQ`](https://stellar.expert/explorer/testnet/account/GDNZFIZXBKDAWVLNFDG6NYNJOLE54T5ABNNYTARNYZMFBDIJUJDN23QQ) |

**Earn while you wait, against Blend's real testnet pool** (`npm run yield:e2e`, run on an earlier contract version with the same vault code):

| Step | Transaction |
|---|---|
| Yield circle created (creator's deposit supplied to Blend) | [`ac9fd1bc…`](https://stellar.expert/explorer/testnet/tx/ac9fd1bcd6d395eeaa5539173bdba4d3b2213112ec6a1f6bdc65286f11ec062a) |
| Contribution supplied to Blend | [`5720d1c1…`](https://stellar.expert/explorer/testnet/tx/5720d1c1ecd147aef5ba43984f95db317f7da00c09339e3a877f3fb10352c454) |
| Round 1 payout (pot withdrawn from Blend, then paid) | [`d0977d08…`](https://stellar.expert/explorer/testnet/tx/d0977d080b610d6d0e96244379c4916bb951acac6ed397f496e724e63c0264a0) |
| Final payout, everything withdrawn, interest split | [`80b5b833…`](https://stellar.expert/explorer/testnet/tx/80b5b83398e0d87d48fcf9f7aae94423e2ee6e4cbe7892f0adce97b1d4949580) |
| Member takes deposit + interest share back | [`36928c5c…`](https://stellar.expert/explorer/testnet/tx/36928c5ca7b5a922a7589a62609fd1656cc8cb44137888fe3398d698da829636) |

Core flow on the previous contract version (same rules, before yield), all fee-sponsored through `/api/relay`:

| Step | Transaction |
|---|---|
| Circle #1 created | [`a95ec503…`](https://stellar.expert/explorer/testnet/tx/a95ec503815ce2d00f07c8b641035370243f2fbf9a541d914c8bc741408e1478) |
| Member joins | [`8810703e…`](https://stellar.expert/explorer/testnet/tx/8810703ef34ae8d97e2b6a597a9f1d828d5c1907aa713ecf53e1e48eceec0824) |
| Circle started | [`8dd2d64e…`](https://stellar.expert/explorer/testnet/tx/8dd2d64e3ed96c82c349d05e95362134d8ab6e0aeba1de149145930a307a54e1) |
| Contribution | [`11bbf989…`](https://stellar.expert/explorer/testnet/tx/11bbf989a1129f32d7afca5a84df07f0789a9c7f6c8e9ffd4e3e7035c26fa50c) |
| Round 1 payout | [`36497c3e…`](https://stellar.expert/explorer/testnet/tx/36497c3ebb5a72db7b4f15dd80281e0d5adca6a8a79e63447fc09439f4b5da7d) |
| Kofi asks Ama to swap turns | [`3e75096b…`](https://stellar.expert/explorer/testnet/tx/3e75096b3f0759995f77e4f20462e4a539c506d3f3e8e584bebb9d7db95d30a5) |
| Ama accepts, seats swap | [`25ab25a7…`](https://stellar.expert/explorer/testnet/tx/25ab25a7990b065cdf3505c2933fed17c53b9f7810b7598f2e74cf3da83b1a83) |
| Ngozi pays Ibrahim's share | [`20266e68…`](https://stellar.expert/explorer/testnet/tx/20266e686135cfb42c51b41e30052d4dc4ee5ae881eaf062f9e1000319d02779) |

Passkey path (first contract version, same relay): smart account deployed through the live Vercel relay [`4578646c…`](https://stellar.expert/explorer/testnet/tx/4578646c8bde364e30b58b6525bf8c95b6bdb2db6428b759a03c4e906dfbb3ab), then a passkey-signed `create_circle` [`62ab8354…`](https://stellar.expert/explorer/testnet/tx/62ab8354feb444b0ce51dec28d2420668c172a43e7b54ba4b3821120487751a0).

## What makes Turnpot different

Saving circles on a blockchain are not a new idea. Turnpot focuses on the parts that make real Ajo hard:

| | What it does | Why it matters |
|---|---|---|
| **Passkeys, no fees** | Sign up with a fingerprint. Turnpot pays every network fee. | Ajo members will not write down 24 words or buy XLM first. |
| **Savings Passport** | The contract keeps a record per person across every circle: paid on time, missed, circles finished, pots collected, paid for others. Public page at `/p/<address>`. | Ajo runs on trust. Now you can check a stranger's record before letting them in. |
| **Swap turns** | A member asks another to trade seats. Happens only if they accept, only for turns not yet started. Past pay stamps move with the person. | School fees, rent and weddings do not wait for your seat number. |
| **Pay for someone** | `contribute_for`: anyone can pay a member's share. The member keeps a clean record; the helper's passport records the help. | Remittances from family abroad go straight into the pot. |
| **Deposit covers misses** | A missed share comes from the member's deposit. If that runs out, the pot is paid short and the shortfall is recorded. | One missing person never freezes everyone else's money. |
| **Earn while you wait** | Opt-in per circle. Deposits and contributions are supplied to Blend's lending pool on Stellar and withdrawn exactly when a payout is due. At the end, all interest is split equally between members. | The pot no longer sits idle for weeks. |
| **Reminders** | One tap writes a WhatsApp or SMS reminder naming who still owes, how much and when the round closes. Calendar reminder too. | Ajo groups already live on WhatsApp. |
| **Installable** | Add Turnpot to your home screen. | Feels like an app. |

## How it works

```mermaid
flowchart LR
  U[Member's phone<br/>passkey or Freighter] -- "1. simulate call<br/>(public RPC)" --> RPC[(Stellar testnet RPC)]
  U -- "2. sign own auth entry only" --> U
  U -- "3. POST {func, auth}" --> R["/api/relay<br/>Vercel function"]
  R -- "4. allow-list check,<br/>re-simulate, sign as source,<br/>pay fee" --> RPC
  RPC --> A[Ajo contract]
  A -- transfer --> T[test USDC]
  A -. earning circles .-> B[Blend pool]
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
| `contribute_for(id, payer, member)` | payer | Pays a member's share for this round. Member gets the on-time credit. |
| `request_swap(id, from, to)` / `accept_swap(id, member, requester)` / `cancel_swap(id, member)` | members | Trade payout seats, only for seats whose turn has not started. |
| `get_passport(address)`, `get_swaps(id)` | anyone | Savings record and open swap requests. |
| `create_circle(..., yield_pool)` | creator | Pass an approved Blend pool to make it an earning circle (token must be that pool's asset). |
| `set_pool(pool, allowed)` / `pool_allowed(pool)` | admin / anyone | Approve Blend pools. Only approved pools can hold circle money. |

### Earn while you wait (Blend)

`contracts/ajo/src/vault.rs` talks to [Blend v2](https://github.com/blend-capital/blend-contracts-v2) pools. For an earning circle every token the contract receives (deposits at join, contributions) is supplied with `submit(Supply)`; the contract pre-authorizes the pool's `transfer` pull with `authorize_as_current_contract`. Right before paying anything out (a pot, a leaver's refund) it withdraws exactly that amount with `submit(Withdraw)`. All circles share one Blend position, so each circle tracks its own bTokens (measured as the position delta on every supply and withdraw). When the last round pays out, the circle's remaining bTokens are withdrawn in two passes (the first accrues interest, the second picks it up), and everything above the members' remaining deposits is **split equally** and added to their deposits. Testnet pool: Blend's `TestnetV2` (`CCEBVDYM…44HGF`), USDC reserve.

Members get Blend's testnet USDC from `/api/usdc` (100 at a time) out of the sponsor's stock. Blend's public testnet faucet gives each account its assets once, so the stock is filled through throwaway helper accounts: `node scripts/fund-usdc.mjs 6` adds about 6,000 USDC, and the app refills itself automatically (`lib/usdcStock.ts`) whenever the stock drops below 300 USDC, or before a gift if the stock cannot cover it. `GET /api/usdc` shows the current stock.

Risk, stated plainly: if Blend froze the pool, an earning circle could not pay out until it unfroze. That is why it is opt-in per circle and pools must be approved.
| `get_circle`, `get_round`, `get_round_status`, `get_member`, `get_members`, `list_circles`, `circles_of`, `circle_count` | anyone | Reads. |

Events: `created`, `joined`, `left`, `started`, `paid`, `paidfor`, `missed`, `payout`, `repaid`, `forfeit`, `refund`, `yield`, `swapask`, `swapped`, `completed`, `withdrew`.

**Defaulting never pays.** Two rules work together:

1. *Skip your own turn and you lose the pot and your deposit.* If the person collecting has not paid in their own round when it ends, they get nothing. Everyone who paid gets their money back, and the skipper's deposit (up to one payment) first clears anything they still owe from earlier rounds, then is shared equally between the people who paid. So the skipper never takes a deposit back like the honest members do. Example: 2 people, 200 a round, 70 deposit. Round 1: both pay, Bola collects 400. Round 2 is Ade's turn but Ade does not pay: Bola gets his 200 back plus Ade's 70 deposit, Ade gets nothing and has no deposit left. Bola ends +270, Ade -270 (proven on testnet with `node scripts/fairness-e2e.mjs`; every case is printed by `cargo test ledger -- --nocapture`).
2. *Miss someone else's round and you repay it from your own pot.* An unpaid share the deposit cannot cover becomes a debt on the member who missed and a credit for the member whose pot was short. If the defaulter catches up and pays on their own turn, the debt comes out of their pot and goes straight to the people they shorted (`defaulter_does_not_profit_deposit_70_share_200`, `recovery_repays_several_people_in_order`).

The one case no contract can recover: someone who collects early and then stops paying has no future pot to take from. Their deposit covers what it can; the rest stays on their public Savings Passport and as "owes" on the circle page. The app defaults the deposit to one full payment and warns when it is smaller.

**When a deposit is too small.** If a member misses a round and their remaining deposit is less than the contribution, the contract takes what is left, pays the pot short, marks that member `Short` for the round, and adds the gap to `total_shortfall`. It does not revert. Reverting would freeze the whole circle because of one person, and the people who did pay would never get their turn. The shortfall is visible to every member on the circle page.

Every function that moves money uses `require_auth`. Arithmetic is checked. Storage TTLs are extended on every read and write.

## Status

**Works, verified on testnet**
- Contract with 31 tests (all pass) plus 2 token tests, including passport history, pay-for-someone, swaps in future rounds (with stamps moving with the person), cancel, and: full happy path over all rounds, double contribution, double payout, non-member, join after start, full and duplicate joins, creator-only start, missed payment covered by deposit, deposit too small (short pot), early payout rejected, deposit withdrawal, leave and refund.
- One money everywhere: test USDC (the asset Blend lends), 100 free at sign-up and on tap from `/api/usdc`, with an automatically refilled stock. The earlier tUSDC token (public `faucet`) is still deployed for circles made before the switch.
- Fee-sponsoring relay: full circle lifecycle run through it by `npm run seed`.
- Swaps and pay-for-someone run on testnet by `npm run seed`.
- Earn while you wait: 4 contract tests with a mock pool (supply, payout withdrawals, missed payment, leaving, equal interest split, approved pools only) plus a full 2-round circle against Blend's real testnet pool (`npm run yield:e2e`).
- WhatsApp and SMS reminder buttons (prepared message; the member taps Send).
- Passkey smart accounts, tested on a real phone by the builder through two full rounds and deposit withdrawal: account deploy and a passkey-signed `create_circle` through the relay, run by `scripts/passkey-e2e.mjs` with a software authenticator.
- All pages: landing, create, join, circle (pot ring, countdown, the esusu card of every round, actions, swaps, pay-for, receipts), my circles with passport, public passport. Mobile-first with a bottom tab bar and a sticky action button, checked at 375px. Installable (web manifest).

**Not verified / mocked**
- Freighter signing was not tested with the extension installed.
- The naira figure is a fixed-rate estimate (`NEXT_PUBLIC_NGN_PER_USD`, default 1550), labelled as an estimate.
- The relay's rate limit lives in memory, so it resets when the serverless function cold-starts. Fine for a testnet demo, not for production.
- One sponsor account sends every transaction. Under heavy parallel use, sequence-number clashes are retried up to 3 times; a channel-account pool would fix this properly.

**Not built**
- Receipts older than the RPC's retention window (about 7 days on public testnet) are not shown. The contract state itself is permanent; only the event list ages out.

**Next**
- Fully automatic reminders (needs a paid SMS/WhatsApp API and members' phone numbers; today members tap Send on a prepared message).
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
npm run test:contracts          # cargo test: all 33 contract tests
bash scripts/deploy.sh          # build + deploy both contracts to testnet, writes .env.local
npm run seed                    # with the app running: demo circle through the relay
node scripts/passkey-e2e.mjs    # with the app running: passkey account + signed call
npm run yield:e2e               # with the app running: earning circle on Blend's real testnet pool
node scripts/fund-usdc.mjs      # stock the sponsor with Blend testnet USDC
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
