"use client";
import { use, useEffect, useState } from "react";
import { ajo, type Passport } from "@/lib/ajo";
import { PassportCard, trustOf } from "@/components/Passport";
import { ButtonLink, Notice, Skeleton } from "@/components/ui";

// Public savings record. Share it before joining a circle with new people.
export default function PassportPage({ params }: { params: Promise<{ addr: string }> }) {
  const { addr } = use(params);
  const [p, setP] = useState<Passport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    ajo.passport(addr).then(setP).catch(() => setErr("That is not a valid Stellar address."));
  }, [addr]);
  return (
    <div className="mx-auto max-w-[640px] px-5 py-10 md:py-16">
      <p className="font-mono text-cap uppercase tracking-[0.18em] text-palm">Savings record</p>
      <h1 className="mt-2 font-display text-h2">Can you trust this saver?</h1>
      <p className="mt-2 text-ink-soft">This record is kept by the Turnpot contract on Stellar. It counts every payment made on time and every miss, across every circle.</p>
      <div className="mt-6">
        {err ? <Notice tone="error">{err}</Notice> : p ? <PassportCard p={p} /> : <Skeleton className="h-64" />}
      </div>
      {p && <p className="mt-4 text-sm">Verdict: <strong>{trustOf(p).label}</strong></p>}
      <ButtonLink href="/create" tone="secondary" className="mt-8">Start a circle</ButtonLink>
    </div>
  );
}
