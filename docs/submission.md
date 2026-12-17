# DoraHacks submission: Turnpot

Copy each block into the matching field on the BUIDL form.

## BUIDL name
Turnpot

## One-line pitch (vision / tagline)
Ajo savings circles that keep their own books: passkey sign-up, zero fees for members, and a Savings Passport that makes trust portable.

## Links
- Live demo: https://turnpot-app.vercel.app
- GitHub: https://github.com/IykeSol/AjoCircle
- Demo video: <paste your YouTube link>
- Ajo contract (testnet): https://stellar.expert/explorer/testnet/contract/CAN7JGKKJ6V7QWDH7CEHCNAPBEM4P67OHVAQXJ5KHSLGGXWLGKX4WIZ3

## Description

**The problem.** Millions of people in Nigeria and across West Africa save through Ajo (also called Esusu, Adashi or Susu). Everyone pays a fixed amount each week, and each week one member takes the whole pot. It works on trust in one collector, and when the collector disappears, so does the money. Existing crypto savings apps ask these users to install a wallet, write down 24 words and buy gas first. They don't.

**What Turnpot does.** The rules of the circle live in a Soroban contract on Stellar. The pot sits in the contract, the payout order is fixed and public, and nobody can run off with it.

- **Sign up with a fingerprint.** Passkey smart accounts (OpenZeppelin, via smart-account-kit). No seed phrase, no app to install.
- **Members never pay fees.** A Vercel function sponsors every transaction. It is allow-listed: it only pays for Turnpot calls and never authorizes anything itself.
- **Missed payments are covered.** Each member puts down a deposit. A miss is paid from it automatically, so the person collecting still gets the full pot. If a deposit runs out, the gap becomes a debt that is taken out of the defaulter's own pot and repaid to whoever was shorted, so missing a round never pays.
- **Savings Passport.** The contract keeps a permanent record per person across every circle: paid on time, missed, circles finished, pots collected, paid for others. Anyone can check a stranger's record before letting them in.
- **Swap turns.** Members can trade payout seats, only if both agree and only for turns not yet started.
- **Pay for someone.** Family abroad can pay a member's share straight into the pot.
- **Earn while you wait.** Opt-in: the circle's money sits in Blend's lending pool between payments and the interest is split equally at the end. Tested against Blend's real testnet pool.
- **Reminders on WhatsApp and SMS.** One tap writes a reminder naming who still owes and when the round closes.
- **Receipts.** Every action links to the public Stellar explorer.

**Built with.** Soroban (Rust, soroban-sdk 30, 30 passing tests), Stellar CLI, OpenZeppelin smart accounts + smart-account-kit, Blend v2 lending pool, @stellar/stellar-sdk 17, Next.js 16 on Vercel (free tier), public Stellar testnet RPC. No database, no separate backend.

**Status.** Live on Stellar testnet with test USDC (no value; new accounts get 100 free). Tested end to end on a real phone with passkeys. Not built yet: fully automatic reminders (needs a paid SMS/WhatsApp service). See "Status" in the README for what is and is not verified.

## Tags / track
Stellar, Soroban, Passkeys, Smart accounts, Fee sponsorship, Financial inclusion, Africa, Savings, ROSCA
