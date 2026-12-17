"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ajo, Status, unitOf, type Circle } from "@/lib/ajo";
import { money, periodLabel } from "@/lib/format";
import { Notice, Skeleton } from "./ui";

export const STATUS_WORD: Record<Status, string> = {
  [Status.Open]: "Taking members",
  [Status.Active]: "Running",
  [Status.Completed]: "Finished",
};
export const STATUS_CLS: Record<Status, string> = {
  [Status.Open]: "text-indigo border-indigo",
  [Status.Active]: "text-palm border-palm",
  [Status.Completed]: "text-leaf border-leaf",
};

export function CircleRow({ c }: { c: Circle }) {
  return (
    <Link href={`/c/${c.id}`} className="group ledger-rule grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-4 hover:bg-card/60 sm:grid-cols-[60px_1fr_auto_auto_auto]">
      <span className="hidden font-mono text-sm text-ink-soft sm:block">#{c.id}</span>
      <span>
        <span className="font-medium group-hover:underline underline-offset-4">{c.name || `Circle #${c.id}`}</span>
        <span className="block text-sm text-ink-soft">
          {money(c.amount, unitOf(c))} {periodLabel(Number(c.period_secs))} · {c.members.length} of {c.max_members} people
        </span>
      </span>
      <span className="hidden sm:block">
        {c.yield_pool && <span className="rounded-full border border-leaf/50 px-2.5 py-0.5 font-mono text-[11px] text-leaf">Earning</span>}
      </span>
      <span className={`hidden rounded-full border px-2.5 py-0.5 font-mono text-[11px] sm:inline ${STATUS_CLS[c.status]}`}>
        {STATUS_WORD[c.status]}
      </span>
      <span className="font-mono text-sm text-ink" aria-hidden>→</span>
    </Link>
  );
}

export function RecentCircles() {
  const [list, setList] = useState<Circle[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    ajo.listCircles(0, 6).then(setList).catch((e) => setErr(String(e?.message || e)));
  }, []);

  if (err) return <div className="mt-8"><Notice tone="error">Could not reach the Stellar testnet just now. Refresh in a moment.</Notice></div>;
  if (!list)
    return (
      <div className="mt-8 grid gap-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}
      </div>
    );
  if (list.length === 0)
    return (
      <div className="mt-8 rounded-card border-[1.5px] border-dashed border-line p-8 text-center">
        <p className="font-display text-lead">No circles yet.</p>
        <p className="mt-1 text-ink-soft">Be the first. It takes about a minute.</p>
      </div>
    );
  return <div className="mt-8 border-t-[1.5px] border-dashed border-line">{list.map((c) => <CircleRow key={c.id} c={c} />)}</div>;
}
