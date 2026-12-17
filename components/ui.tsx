"use client";
import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { EXPLORER } from "@/lib/config";
import { PayState } from "@/lib/ajo";
import { short } from "@/lib/format";

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "primary" | "secondary" | "palm" | "quiet";
  loading?: boolean;
};

export function Button({ tone = "primary", loading, className = "", children, disabled, ...rest }: BtnProps) {
  const base =
    "inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-ctl font-medium text-base transition-colors disabled:cursor-not-allowed";
  const tones = {
    primary: "bg-indigo text-card hover:bg-indigo-deep disabled:bg-line disabled:text-ink-soft",
    palm: "bg-palm text-card hover:bg-[#b94515] disabled:bg-line disabled:text-ink-soft",
    secondary: "border-[1.5px] border-ink text-ink hover:bg-ink hover:text-card disabled:border-line disabled:text-ink-soft disabled:hover:bg-transparent",
    quiet: "min-h-0 px-0 text-indigo underline underline-offset-4 decoration-[1.5px] hover:decoration-palm",
  };
  return (
    <button className={`${base} ${tones[tone]} ${className}`} disabled={disabled || loading} {...rest}>
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function ButtonLink({ href, tone = "primary", children, className = "" }: { href: string; tone?: "primary" | "secondary" | "light"; children: ReactNode; className?: string }) {
  const tones = {
    primary: "bg-indigo text-card hover:bg-indigo-deep",
    secondary: "border-[1.5px] border-ink text-ink hover:bg-ink hover:text-card",
    light: "border-[1.5px] border-card/70 text-card hover:bg-card hover:text-indigo-deep",
  };
  return (
    <Link href={href} className={`inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-ctl font-medium transition-colors ${tones[tone]} ${className}`}>
      {children}
    </Link>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg className={`size-4 animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

const STAMP: Record<PayState, { label: string; cls: string }> = {
  [PayState.Unpaid]: { label: "Not yet", cls: "border-dashed border-line text-ink-soft/60" },
  [PayState.Paid]: { label: "Paid", cls: "border-leaf text-leaf bg-leaf/5" },
  [PayState.Covered]: { label: "Covered by deposit", cls: "border-ochre text-ochre bg-ochre/5" },
  [PayState.Short]: { label: "Missed, pot paid short", cls: "border-clay text-clay bg-clay/5" },
  [PayState.Missed]: { label: "Missed on their own turn: lost the pot and deposit", cls: "border-dashed border-clay text-clay" },
};

/** A rubber-stamp mark, like the collector's card. */
export function Stamp({ state, tag, seed = 0, size = 40, animate = false }: { state: PayState; tag: string; seed?: number; size?: number; animate?: boolean }) {
  const s = STAMP[state];
  const rot = ((seed * 37) % 17) - 8;
  return (
    <span
      title={s.label}
      aria-label={s.label}
      style={{ width: size, height: size, ["--r" as string]: `${rot}deg`, transform: `rotate(${rot}deg)` }}
      className={`inline-grid place-items-center rounded-full border-2 font-mono text-[11px] font-medium tracking-wider ${s.cls} ${animate && state !== PayState.Unpaid ? "stamp-in" : ""}`}
    >
      {state === PayState.Paid ? (
        <svg viewBox="0 0 24 24" className="size-[55%]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12.5l4.2 4L19 7" />
        </svg>
      ) : state === PayState.Covered ? (
        "DEP"
      ) : state === PayState.Short ? (
        "!"
      ) : state === PayState.Missed ? (
        "✕"
      ) : (
        tag
      )}
    </span>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "ok"; children: ReactNode }) {
  const bar = { info: "border-indigo", warn: "border-ochre", error: "border-clay", ok: "border-leaf" }[tone];
  return <div className={`border-l-[3px] ${bar} bg-card px-4 py-3 text-sm rounded-r-ctl`} role={tone === "error" ? "alert" : "status"}>{children}</div>;
}

export function TxLink({ hash, children }: { hash: string; children?: ReactNode }) {
  return (
    <a href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer" className="font-mono text-sm text-indigo underline decoration-dashed underline-offset-4 hover:decoration-palm">
      {children ?? short(hash, 6)}
      <ExternalIcon />
    </a>
  );
}

export function AddrLink({ addr, me }: { addr: string; me?: boolean }) {
  const path = addr.startsWith("C") ? "contract" : "account";
  return (
    <a href={`${EXPLORER}/${path}/${addr}`} target="_blank" rel="noreferrer" className="font-mono text-sm hover:text-indigo">
      {me ? "You" : short(addr, 4)}
    </a>
  );
}

export function ExternalIcon() {
  return (
    <svg viewBox="0 0 24 24" className="ml-1 inline size-3.5 -translate-y-px" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor: string }) {
  return (
    <div className="grid gap-2">
      <label htmlFor={htmlFor} className="font-medium">{label}</label>
      {children}
      {hint && <p className="text-sm text-ink-soft">{hint}</p>}
    </div>
  );
}

export const inputCls =
  "w-full min-h-12 rounded-ctl border-[1.5px] border-line bg-card px-4 text-base outline-none transition-colors focus:border-indigo placeholder:text-ink-soft/50";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-card border border-line bg-card shadow-rest ${className}`}>{children}</div>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-ctl bg-line/60 ${className}`} />;
}

export function Ring({ className = "" }: { className?: string }) {
  // the Turnpot mark: seats around a pot
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeDasharray="4.2 2.6" />
      <circle cx="16" cy="6" r="3.2" fill="var(--color-palm)" />
      <circle cx="16" cy="16" r="3" fill="currentColor" />
    </svg>
  );
}
