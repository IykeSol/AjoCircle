import Link from "next/link";
import { ButtonLink } from "@/components/ui";
import { EsusuCard } from "@/components/EsusuCard";
import { RecentCircles } from "@/components/RecentCircles";
import { AJO_ID, EXPLORER } from "@/lib/config";

const STEPS = [
  {
    n: "01",
    title: "Set the rules once",
    body: "How much each person pays, how often, how many people. Add a small deposit so a missed week never hurts the person collecting.",
  },
  {
    n: "02",
    title: "Send the link to your people",
    body: "Friends open it on their phone and join with a fingerprint or face unlock. No app to install, no password, nothing to pay to sign up.",
  },
  {
    n: "03",
    title: "Everyone pays in, one person collects",
    body: "Each round the whole pot goes to the next person in line. The order is fixed the day the circle starts, and everybody can see it.",
  },
  {
    n: "04",
    title: "The last round closes the book",
    body: "When everyone has collected once, members take their deposits back. Every payment has a receipt anyone can check.",
  },
];

const FEATURES = [
  {
    tag: "PASSPORT",
    title: "A savings record that follows you",
    body: "Every on-time payment and every miss is written to your Savings Passport, across every circle. Before you join a stranger's circle, check theirs. Before they let you in, they can check yours.",
  },
  {
    tag: "SWAP",
    title: "Trade turns when life happens",
    body: "School fees due early? Ask another member to swap seats. If they accept, the order changes for everyone to see, and nobody's money moves.",
  },
  {
    tag: "COVER",
    title: "Pay for someone you love",
    body: "Family abroad can pay a member's share straight into the pot. The member keeps a clean record, and the helper's kindness is on record too.",
  },
  {
    tag: "EARN",
    title: "The waiting pot earns interest",
    body: "Switch on Earn while you wait and the circle's money sits in Blend, a lending pool on Stellar, between payments. At the end the interest is split equally between everyone.",
  },
  {
    tag: "REMIND",
    title: "Reminders on WhatsApp and SMS",
    body: "One tap writes a reminder naming who still owes and when the round closes, ready to send to the group. Add the deadline to your calendar too, and install Turnpot on your home screen.",
  },
];

export default function Home() {
  return (
    <>
      {/* hero */}
      <section className="adire overflow-hidden text-card">
        <div className="mx-auto grid max-w-[1120px] gap-12 px-5 pb-20 pt-10 md:grid-cols-[1.1fr_1fr] md:items-center md:pb-28 md:pt-16">
          <div>
            <p className="font-mono text-cap uppercase tracking-[0.18em] text-card/70">Ajo · Esusu · Adashi · Susu</p>
            <h1 className="mt-4 font-display text-h1 md:text-hero">
              Ajo that keeps its own books.
            </h1>
            <p className="mt-6 max-w-[34ch] text-lead text-card/85">
              Pay in every round. Collect the whole pot when it is your turn. The rules are written into a public program, so nobody can run off with the money.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/create" className="inline-flex min-h-12 items-center rounded-ctl bg-palm px-6 font-medium text-card transition-colors hover:bg-[#b94515]">
                Start a circle
              </Link>
              <ButtonLink href="/join" tone="light">Join with a link</ButtonLink>
            </div>
            <p className="mt-6 text-sm text-card/65">Free to try. Runs on a test network with play money (test USDC).</p>
          </div>
          <EsusuCard />
        </div>
      </section>

      {/* how it works */}
      <section className="mx-auto max-w-[1120px] px-5 py-20 md:py-28">
        <div className="grid gap-10 md:grid-cols-[0.8fr_1.2fr]">
          <div>
            <h2 className="font-display text-h2">The same Ajo your mother ran. Without the notebook.</h2>
            <p className="mt-4 max-w-[46ch] text-ink-soft">
              Offline, everything rests on the collector: their memory, their notebook, their honesty. Here the notebook is shared with everyone in the circle and nobody can tear out a page.
            </p>
          </div>
          <ol className="border-t-[1.5px] border-dashed border-line">
            {STEPS.map((s) => (
              <li key={s.n} className="ledger-rule grid grid-cols-[56px_1fr] gap-4 py-6">
                <span className="font-mono text-sm text-palm">{s.n}</span>
                <div>
                  <h3 className="text-lead font-medium">{s.title}</h3>
                  <p className="mt-1 text-ink-soft">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* the missed payment story */}
      <section className="border-y border-line bg-card">
        <div className="mx-auto grid max-w-[1120px] gap-10 px-5 py-20 md:grid-cols-2 md:items-center">
          <div className="order-2 md:order-1">
            <MissedLedger />
          </div>
          <div className="order-1 md:order-2">
            <p className="font-mono text-cap uppercase tracking-[0.18em] text-ochre">When someone does not pay</p>
            <h2 className="mt-3 font-display text-h2">The person collecting still gets paid.</h2>
            <p className="mt-4 max-w-[46ch] text-ink-soft">
              Everyone puts down a small deposit when they join. If Tunde misses his week, his deposit fills the gap and the miss is written down for the whole circle to see. No chasing, no quarrel at the next meeting.
            </p>
            <p className="mt-4 max-w-[46ch] text-ink-soft">
              If a deposit is too small to cover a miss, the pot is paid short and the shortfall is recorded. The circle keeps moving instead of getting stuck.
            </p>
          </div>
        </div>
      </section>

      {/* what makes it different */}
      <section className="mx-auto max-w-[1120px] px-5 py-20 md:py-28">
        <div className="grid gap-10 md:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="font-mono text-cap uppercase tracking-[0.18em] text-palm">Built for real Ajo life</p>
            <h2 className="mt-3 font-display text-h2">Things your notebook could never do.</h2>
            <p className="mt-4 max-w-[44ch] text-ink-soft">
              Real circles bend: someone needs the money early, a brother abroad pays for his sister, a new person wants in. Turnpot handles that without anyone holding the cash.
            </p>
          </div>
          <ul className="border-t-[1.5px] border-dashed border-line">
            {FEATURES.map((f) => (
              <li key={f.tag} className="ledger-rule grid grid-cols-[88px_1fr] gap-4 py-6">
                <span className="mt-1 h-fit justify-self-start rounded-sm border border-ink/70 px-1.5 py-0.5 font-mono text-[11px] tracking-[0.12em]">{f.tag}</span>
                <div>
                  <h3 className="text-lead font-medium">{f.title}</h3>
                  <p className="mt-1 text-ink-soft">{f.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* live circles */}
      <section className="mx-auto max-w-[1120px] px-5 py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-h2">Circles running right now</h2>
            <p className="mt-2 text-ink-soft">Read straight from the network. Open one to see who has paid.</p>
          </div>
          <ButtonLink href="/create" tone="secondary">Start your own</ButtonLink>
        </div>
        <RecentCircles />
      </section>

      {/* under the hood */}
      <section className="adire text-card">
        <div className="mx-auto max-w-[1120px] px-5 py-20">
          <p className="font-mono text-cap uppercase tracking-[0.18em] text-card/60">For the curious</p>
          <h2 className="mt-3 max-w-[22ch] font-display text-h2">What is actually holding the money</h2>
          <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            <div>
              <dt className="font-medium">A smart contract on Stellar</dt>
              <dd className="mt-1 text-card/75">
                The pot sits in a Soroban contract, not in anyone&apos;s account. It only pays the person whose turn it is, once per round.{" "}
                <a className="underline decoration-dashed underline-offset-4" href={`${EXPLORER}/contract/${AJO_ID}`} target="_blank" rel="noreferrer">Read the contract</a>
              </dd>
            </div>
            <div>
              <dt className="font-medium">Passkeys instead of seed phrases</dt>
              <dd className="mt-1 text-card/75">Your account is a passkey smart wallet. Your phone&apos;s fingerprint or face unlock signs each payment. No 24 secret words to write down and lose.</dd>
            </div>
            <div>
              <dt className="font-medium">Fees are paid for you</dt>
              <dd className="mt-1 text-card/75">Turnpot pays the tiny network fee on every action, so members never need to buy XLM first.</dd>
            </div>
            <div>
              <dt className="font-medium">Receipts anyone can check</dt>
              <dd className="mt-1 text-card/75">Every join, payment, miss and payout links to a public explorer. Screenshots of bank alerts are no longer the proof.</dd>
            </div>
          </dl>
        </div>
      </section>
    </>
  );
}

function MissedLedger() {
  const rows = [
    { who: "Ngozi", what: "Paid", amt: "20.00", tone: "text-leaf" },
    { who: "Ibrahim", what: "Paid", amt: "20.00", tone: "text-leaf" },
    { who: "Tunde", what: "Missed, taken from deposit", amt: "20.00", tone: "text-ochre" },
    { who: "Ama", what: "Paid", amt: "20.00", tone: "text-leaf" },
  ];
  return (
    <div className="rounded-card border border-line bg-paper p-5 shadow-rest">
      <div className="flex items-baseline justify-between">
        <p className="font-display text-lead">Round 4 of 4</p>
        <p className="font-mono text-cap text-ink-soft">example</p>
      </div>
      <ul className="mt-4">
        {rows.map((r) => (
          <li key={r.who} className="ledger-rule flex items-center justify-between gap-3 py-3">
            <span>
              <span className="font-medium">{r.who}</span>
              <span className={`ml-2 text-sm ${r.tone}`}>{r.what}</span>
            </span>
            <span className="font-mono">{r.amt}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm text-ink-soft">Pot to Ama, in full</span>
        <span className="font-display text-h3">80 USDC</span>
      </div>
    </div>
  );
}
