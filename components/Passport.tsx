"use client";
import type { Passport } from "@/lib/ajo";
import { money, short } from "@/lib/format";

export type Trust = { label: string; cls: string; pct: number | null };

/** Plain-language trust label from someone's on-chain record. */
export function trustOf(p: Passport | undefined | null): Trust {
  if (!p) return { label: "…", cls: "text-ink-soft border-line", pct: null };
  const total = p.paid_on_time + p.missed;
  if (total === 0) return { label: "New saver", cls: "text-indigo border-indigo/40", pct: null };
  const pct = Math.round((p.paid_on_time / total) * 100);
  if (pct >= 95) return { label: `Reliable · ${pct}%`, cls: "text-leaf border-leaf/50 bg-leaf/5", pct };
  if (pct >= 80) return { label: `Mostly on time · ${pct}%`, cls: "text-ochre border-ochre/50 bg-ochre/5", pct };
  return { label: `Often misses · ${pct}%`, cls: "text-clay border-clay/50 bg-clay/5", pct };
}

export function TrustChip({ p }: { p: Passport | undefined | null }) {
  const t = trustOf(p);
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-px font-mono text-[10.5px] ${t.cls}`} title={p ? `${p.paid_on_time} paid on time, ${p.missed} missed, ${p.circles_completed} circles finished` : undefined}>
      {t.label}
    </span>
  );
}

/** The full passport: a savings record anyone can check before trusting you. */
export function PassportCard({ p, name }: { p: Passport; name?: string }) {
  const t = trustOf(p);
  const stats: [string, string][] = [
    ["Paid on time", String(p.paid_on_time)],
    ["Missed", String(p.missed)],
    ["Circles finished", `${p.circles_completed} of ${p.circles_joined}`],
    ["Pots collected", String(p.pots_received)],
    ["Paid for others", String(p.paid_for_others)],
    ["Saved in total", money(p.total_saved)],
  ];
  return (
    <div className="relative overflow-hidden rounded-card bg-indigo-deep text-card shadow-rest">
      <div className="adire absolute inset-0 opacity-60" aria-hidden />
      <div className="relative p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-cap uppercase tracking-[0.18em] text-card/60">Savings passport</p>
            <p className="mt-1 font-display text-h3">{name ?? (p.name || short(p.address, 5))}</p>
            <p className="font-mono text-cap text-card/60">{short(p.address, 8)}</p>
          </div>
          <TrustSeal t={t} />
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-dashed border-card/25 pt-4 sm:grid-cols-3">
          {stats.map(([k, v]) => (
            <div key={k}>
              <dt className="text-cap text-card/60">{k}</dt>
              <dd className="font-mono text-lead">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-cap text-card/60">Written by the contract after every payment. Nobody can edit it, including you.</p>
      </div>
    </div>
  );
}

function TrustSeal({ t }: { t: Trust }) {
  const pct = t.pct ?? 0;
  const C = 2 * Math.PI * 26;
  const color = t.pct === null ? "var(--color-card)" : pct >= 95 ? "#7fd3a0" : pct >= 80 ? "#e9b55e" : "#ef8a78";
  return (
    <div className="relative grid size-[68px] shrink-0 place-items-center" aria-label={t.label}>
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90">
        <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,250,241,.18)" strokeWidth="5" />
        <circle cx="32" cy="32" r="26" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(C * pct) / 100} ${C}`} />
      </svg>
      <span className="font-mono text-sm">{t.pct === null ? "new" : `${pct}%`}</span>
    </div>
  );
}
