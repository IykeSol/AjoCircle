"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ajo, getUsdc, PayState, Status, unitOf, type Circle, type Passport, type Round } from "@/lib/ajo";
import { BLEND_USDC } from "@/lib/config";
import { PassportCard } from "@/components/Passport";
import { countdown, money, short } from "@/lib/format";
import { actions } from "@/lib/ajo";
import { useWallet } from "@/lib/wallet";
import { useSignIn } from "@/components/SignIn";
import { CircleRow } from "@/components/RecentCircles";
import { Button, ButtonLink, Card, Notice, Skeleton } from "@/components/ui";

type Item = { c: Circle; r: Round | null };

export default function MePage() {
  const w = useWallet();
  const { open } = useSignIn();
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pp, setPp] = useState<Passport | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!w.address) return;
    setItems(null);
    ajo.passport(w.address).then(setPp).catch(() => {});
    (async () => {
      try {
        const ids = await ajo.circlesOf(w.address!);
        const list = await Promise.all(
          ids.map(async (id) => {
            const c = await ajo.getCircle(id);
            const r = c.status === Status.Active ? await ajo.getRound(id, c.round) : null;
            return { c, r };
          }),
        );
        setItems(list.reverse());
      } catch (e) {
        setErr(String((e as Error).message || e));
      }
    })();
  }, [w.address]);

  if (!w.ready) return <Wrap><Skeleton className="h-40" /></Wrap>;
  if (!w.address)
    return (
      <Wrap>
        <h1 className="font-display text-h2">Your circles</h1>
        <p className="mt-3 text-ink-soft">Sign in to see the circles you are part of and what you owe this round.</p>
        <Button className="mt-6" onClick={open}>Sign in</Button>
      </Wrap>
    );

  const due = (items ?? []).filter(({ c, r }) => r && r.states[c.members.indexOf(w.address!)] === PayState.Unpaid);
  const collecting = (items ?? []).filter(({ r }) => r && r.recipient === w.address);

  return (
    <Wrap>
      <p className="font-mono text-cap text-ink-soft">{short(w.address, 6)}</p>
      <h1 className="mt-1 font-display text-h2 md:text-h1">Your circles</h1>
      <Balance addr={w.address} />
      {pp && (
        <div className="mt-6">
          <PassportCard p={pp} name="Your passport" />
          <ShareRecord addr={w.address} />
        </div>
      )}
      {err && <div className="mt-6"><Notice tone="error">{err}</Notice></div>}
      {items === null ? (
        <div className="mt-8 grid gap-3"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
      ) : items.length === 0 ? (
        <div className="mt-8 rounded-card border-[1.5px] border-dashed border-line p-8">
          <p className="font-display text-lead">You are not in any circle yet.</p>
          <p className="mt-1 text-ink-soft">Start one for your group, or open the invite link a friend sent you.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <ButtonLink href="/create">Start a circle</ButtonLink>
            <ButtonLink href="/join" tone="secondary">Join with a link</ButtonLink>
          </div>
        </div>
      ) : (
        <>
          {(due.length > 0 || collecting.length > 0) && (
            <section className="mt-8 grid gap-3 sm:grid-cols-2">
              {due.map(({ c, r }) => (
                <Card key={`d${c.id}`} className="border-l-[3px] border-l-palm p-4">
                  <p className="text-cap uppercase tracking-[0.14em] text-palm">To pay</p>
                  <p className="mt-1 font-medium">{c.name}</p>
                  <p className="text-sm text-ink-soft">
                    {money(c.amount, unitOf(c))} for round {c.round + 1} · {Number(r!.deadline) * 1000 - now > 0 ? `${countdown(Number(r!.deadline) * 1000 - now)} left` : "round over"}
                  </p>
                  <Link href={`/c/${c.id}`} className="mt-2 inline-block text-sm text-indigo underline underline-offset-4">Pay now</Link>
                </Card>
              ))}
              {collecting.map(({ c }) => (
                <Card key={`r${c.id}`} className="border-l-[3px] border-l-leaf p-4">
                  <p className="text-cap uppercase tracking-[0.14em] text-leaf">Your turn to collect</p>
                  <p className="mt-1 font-medium">{c.name}</p>
                  <p className="text-sm text-ink-soft">Pot of {money(c.amount * BigInt(c.members.length), unitOf(c))} this round</p>
                  <Link href={`/c/${c.id}`} className="mt-2 inline-block text-sm text-indigo underline underline-offset-4">Open circle</Link>
                </Card>
              ))}
            </section>
          )}
          <h2 className="mt-10 font-display text-h3">All circles</h2>
          <div className="mt-3 border-t-[1.5px] border-dashed border-line">
            {items.map(({ c }) => <CircleRow key={c.id} c={c} />)}
          </div>
        </>
      )}
    </Wrap>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-[860px] px-5 py-10 md:py-16">{children}</div>;
}

function ShareRecord({ addr }: { addr: string }) {
  const [done, setDone] = useState(false);
  const url = typeof window !== "undefined" ? `${window.location.origin}/p/${addr}` : `/p/${addr}`;
  return (
    <button
      className="mt-3 text-sm text-indigo underline underline-offset-4"
      onClick={async () => {
        await navigator.clipboard.writeText(url).catch(() => {});
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
    >
      {done ? "Link copied" : "Copy a link to my savings record"}
    </button>
  );
}

function Balance({ addr }: { addr: string }) {
  const [bal, setBal] = useState<bigint | null>(null);
  const [usdc, setUsdc] = useState<bigint | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => {
      ajo.balance(addr).then((b) => live && setBal(b)).catch(() => {});
      ajo.balanceOf(BLEND_USDC, addr).then((b) => live && setUsdc(b)).catch(() => live && setUsdc(0n));
    };
    load();
    // a new account's free test money lands a few seconds after sign-up
    const t = setInterval(load, 6000);
    window.addEventListener("ajo:refresh", load);
    return () => {
      live = false;
      clearInterval(t);
      window.removeEventListener("ajo:refresh", load);
    };
  }, [addr]);
  async function get(kind: "tusdc" | "usdc") {
    setBusy(kind);
    setMsg(null);
    try {
      if (kind === "tusdc") await actions.faucet(null, addr);
      else await getUsdc(addr);
      window.dispatchEvent(new Event("ajo:refresh"));
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="mt-4 grid gap-2 rounded-card border border-line bg-card px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-sm">
          <span className="text-ink-soft">Test balance </span>
          <span className="font-mono text-ink">{bal === null ? "…" : money(bal)}</span>
        </p>
        <button className="text-sm text-indigo underline underline-offset-4 disabled:opacity-50" disabled={!!busy} onClick={() => get("tusdc")}>
          {busy === "tusdc" ? "Adding…" : "Get 500 test tUSDC"}
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t-[1.5px] border-dashed border-line pt-2">
        <p className="text-sm">
          <span className="text-ink-soft">For earning circles </span>
          <span className="font-mono text-ink">{usdc === null ? "…" : money(usdc, "USDC")}</span>
        </p>
        <button className="text-sm text-indigo underline underline-offset-4 disabled:opacity-50" disabled={!!busy} onClick={() => get("usdc")}>
          {busy === "usdc" ? "Sending…" : "Get 100 test USDC"}
        </button>
      </div>
      {msg && <p className="text-cap text-clay">{msg}</p>}
    </div>
  );
}
