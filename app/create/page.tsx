"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { actions, ajo, createdCircleId, getUsdc } from "@/lib/ajo";
import { BLEND_USDC } from "@/lib/config";
import { money, naira, toUnits } from "@/lib/format";
import { useSignIn } from "@/components/SignIn";
import { localName } from "@/lib/wallet";
import { useTx } from "@/components/useTx";
import { Button, Card, Field, Notice, inputCls } from "@/components/ui";

const PERIODS = [
  { secs: 300, label: "Every 5 minutes", note: "for a quick demo" },
  { secs: 86400, label: "Every day", note: "" },
  { secs: 604800, label: "Every week", note: "most common" },
  { secs: 1209600, label: "Every two weeks", note: "" },
  { secs: 2592000, label: "Every month", note: "" },
];

export default function CreatePage() {
  const router = useRouter();
  const { ensureSigner } = useSignIn();
  const tx = useTx();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("20");
  const [period, setPeriod] = useState(604800);
  const [people, setPeople] = useState(5);
  const [peopleText, setPeopleText] = useState("5");
  const setPeopleBoth = (n: number) => {
    const v = Math.min(12, Math.max(2, n));
    setPeople(v);
    setPeopleText(String(v));
  };
  const [deposit, setDeposit] = useState("20");
  const [depositTouched, setDepositTouched] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [earn, setEarn] = useState(false);
  const [apr, setApr] = useState<number | null>(null);
  useEffect(() => {
    ajo.blendReserve().then((r) => setApr(r.apr)).catch(() => setApr(null));
  }, []);
  const unit = "USDC";
  const [short, setShort] = useState<string | null>(null);
  const [topping, setTopping] = useState(false);

  const parsed = useMemo(() => {
    try {
      const a = toUnits(amount || "0");
      const d = toUnits(deposit || "0");
      return { a, d, pot: a * BigInt(people) };
    } catch {
      return null;
    }
  }, [amount, deposit, people]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormErr(null);
    if (!parsed || parsed.a <= 0n) return setFormErr("Enter how much each person pays, like 20.");
    if (name.trim().length > 48) return setFormErr("Keep the name under 48 letters.");
    let signer;
    try {
      signer = await ensureSigner();
    } catch {
      return;
    }
    // check the creator can cover their own deposit before asking for a signature
    setShort(null);
    if (parsed.d > 0n) {
      const have = await ajo.balanceOf(BLEND_USDC, signer.address).catch(() => null);
      if (have !== null && have < parsed.d) {
        setShort(signer.address);
        return setFormErr(`Your deposit is ${money(parsed.d, unit)} but you have ${money(have, unit)}.`);
      }
    }
    const r = await tx.run("Creating your circle", (onStep) =>
      actions.create(signer, { name: name.trim() || "Our Ajo", amount: parsed.a, periodSecs: period, maxMembers: people, deposit: parsed.d, earn, myName: localName(signer.address) }, onStep),
    );
    if (r) {
      window.dispatchEvent(new Event("ajo:refresh"));
      const id = await createdCircleId(r.hash);
      if (id) router.push(`/c/${id}?new=1`);
    }
  }

  return (
    <div className="mx-auto grid max-w-[1120px] gap-10 px-5 py-10 md:grid-cols-[1fr_340px] md:py-16">
      <form onSubmit={submit} className="grid max-w-[640px] gap-7">
        <div>
          <p className="font-mono text-cap uppercase tracking-[0.18em] text-palm">New circle</p>
          <h1 className="mt-2 font-display text-h2 md:text-h1">Set the rules for your Ajo</h1>
          <p className="mt-3 text-ink-soft">You can&apos;t change these after people join, so agree on them with your group first. You join automatically and collect first.</p>
        </div>

        <Field label="Give it a name" htmlFor="name" hint="Something your group will recognise.">
          <input id="name" className={inputCls} placeholder="e.g. Ariaria Market Thursday Ajo" value={name} maxLength={48} onChange={(e) => setName(e.target.value)} />
        </Field>

        <Field label="How much does each person pay each round?" htmlFor="amount" hint={parsed && parsed.a > 0n ? `${naira(parsed.a)} (estimate)` : "In tUSDC, a test dollar."}>
          <div className="relative">
            <input id="amount" inputMode="decimal" className={`${inputCls} pr-20 font-mono`} value={amount} onChange={(e) => {
                const v = e.target.value.replace(/[^\d.]/g, "");
                setAmount(v);
                // a deposit of one payment fully covers one miss: keep them in step until edited
                if (!depositTouched) setDeposit(v);
              }} />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-sm text-ink-soft">{unit}</span>
          </div>
        </Field>

        <fieldset className="grid gap-2">
          <legend className="mb-2 font-medium">How often?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {PERIODS.map((p) => (
              <label key={p.secs} className={`flex min-h-12 cursor-pointer items-center justify-between rounded-ctl border-[1.5px] px-4 py-2 ${period === p.secs ? "border-indigo bg-indigo/5" : "border-line bg-card"}`}>
                <span className="flex items-center gap-3">
                  <input type="radio" name="period" className="accent-[var(--color-indigo)]" checked={period === p.secs} onChange={() => setPeriod(p.secs)} />
                  {p.label}
                </span>
                {p.note && <span className="text-cap text-ink-soft">{p.note}</span>}
              </label>
            ))}
          </div>
        </fieldset>

        <Field label="How many people, including you?" htmlFor="people" hint="Between 2 and 12. Each person collects once.">
          <div className="flex items-center gap-3">
            <button type="button" className="grid size-12 place-items-center rounded-ctl border-[1.5px] border-line bg-card text-lead" onClick={() => setPeopleBoth(people - 1)} aria-label="One fewer person">−</button>
            <input
              id="people"
              inputMode="numeric"
              className={`${inputCls} w-20 text-center font-mono`}
              value={peopleText}
              onChange={(e) => {
                // let people type freely; settle the number when they leave the box
                const t = e.target.value.replace(/\D/g, "").slice(0, 2);
                setPeopleText(t);
                const n = Number(t);
                if (n >= 2 && n <= 12) setPeople(n);
              }}
              onBlur={() => setPeopleBoth(Number(peopleText) || people)}
            />
            <button type="button" className="grid size-12 place-items-center rounded-ctl border-[1.5px] border-line bg-card text-lead" onClick={() => setPeopleBoth(people + 1)} aria-label="One more person">+</button>
          </div>
        </Field>

        <Field label="Security deposit per person" htmlFor="deposit" hint="Taken when someone joins. It covers a missed payment, and comes back at the end. One round's payment is a good amount. Use 0 for none.">
          <div className="relative">
            <input id="deposit" inputMode="decimal" className={`${inputCls} pr-20 font-mono`} value={deposit} onChange={(e) => {
                setDepositTouched(true);
                setDeposit(e.target.value.replace(/[^\d.]/g, ""));
              }} />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-sm text-ink-soft">{unit}</span>
          </div>
        </Field>
        {parsed && parsed.a > 0n && parsed.d < parsed.a && (
          <Notice tone="warn">
            {parsed.d === 0n ? "With no deposit, a missed payment" : `A ${money(parsed.d, unit)} deposit is less than one payment, so a missed payment`} leaves that round&apos;s pot short. Turnpot takes the gap out of the missing person&apos;s own pot later, but if they already collected, it cannot be recovered. A deposit of at least {money(parsed.a, unit)} is safer.
          </Notice>
        )}

        <fieldset className="grid gap-2">
          <legend className="mb-2 font-medium">Let the waiting money earn?</legend>
          <label className={`flex cursor-pointer gap-3 rounded-card border-[1.5px] p-4 ${earn ? "border-leaf bg-leaf/5" : "border-line bg-card"}`}>
            <input type="checkbox" className="mt-1 size-5 accent-[var(--color-leaf)]" checked={earn} onChange={(e) => setEarn(e.target.checked)} />
            <span>
              <span className="font-medium">Earn while you wait</span>
              {apr !== null && <span className="ml-2 rounded-full bg-leaf/10 px-2 py-0.5 font-mono text-cap text-leaf">about {(apr * 100).toFixed(1)}% a year now</span>}
              <span className="mt-1 block text-sm text-ink-soft">
                Deposits and payments sit in Blend, a lending pool on Stellar, until they are paid out. The interest is split equally between everyone at the end. Same test USDC as every circle; nothing extra to get.
              </span>
            </span>
          </label>
        </fieldset>

        {formErr && (
          <Notice tone="error">
            {formErr}
            {short && (
              <button
                type="button"
                className="ml-2 font-medium text-indigo underline underline-offset-4 disabled:opacity-50"
                disabled={topping}
                onClick={async () => {
                  setTopping(true);
                  try {
                    await getUsdc(short);
                    window.dispatchEvent(new Event("ajo:refresh"));
                    setFormErr(null);
                    setShort(null);
                  } catch (e) {
                    setFormErr((e as Error).message);
                  } finally {
                    setTopping(false);
                  }
                }}
              >
                {topping ? "Getting it…" : "Get 100 test USDC"}
              </button>
            )}
          </Notice>
        )}
        <div>
          <Button type="submit" loading={tx.busy} className="w-full sm:w-auto">Create circle and join</Button>
          {tx.view}
        </div>
      </form>

      <aside className="md:sticky md:top-8 md:self-start">
        <Card className="p-5">
          <p className="font-mono text-cap uppercase tracking-[0.16em] text-ink-soft">What everyone signs up for</p>
          <dl className="mt-4 grid gap-3 text-sm">
            <Row k="Pays each round" v={parsed ? money(parsed.a, unit) : "…"} />
            <Row k="Pot each round" v={parsed ? money(parsed.pot, unit) : "…"} strong />
            <Row k="Rounds" v={`${people}, one per person`} />
            <Row k="Deposit" v={parsed ? money(parsed.d, unit) : "…"} />
            <Row k="You need now" v={parsed ? money(parsed.d, unit) : "…"} />
            {earn && apr !== null && parsed && (
              <Row
                k="Rough interest, whole group"
                v={money(
                  BigInt(Math.floor(
                    Number(parsed.d * BigInt(people) + (parsed.a * BigInt(people)) / 2n) * apr * ((people * period) / (365 * 86400)),
                  )),
                  unit,
                )}
              />
            )}
          </dl>
          <p className="mt-4 border-t-[1.5px] border-dashed border-line pt-3 text-cap text-ink-soft">
            {earn
              ? "Test USDC is play money with no value. Interest comes from real borrowers on Blend's test pool; the rate changes all the time."
              : "Test USDC is play money on the Stellar test network, with no value. New accounts get 100 free."}
          </p>
        </Card>
      </aside>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-ink-soft">{k}</dt>
      <dd className={strong ? "font-display text-lead" : "font-mono"}>{v}</dd>
    </div>
  );
}
