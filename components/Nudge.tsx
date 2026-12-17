"use client";
// Reminders where Ajo groups already talk: WhatsApp and SMS.
// Turnpot writes the message (who still owes, how much, when the round closes, the link);
// the member taps Send. Fully automatic SMS/WhatsApp would need paid APIs and members'
// phone numbers, which Turnpot does not collect.

import { countdown } from "@/lib/format";

export function reminderText(p: { name: string; round: number; msLeft: number; amount: string; seats: number[]; url: string }) {
  const when = p.msLeft > 0 ? `closes in ${countdown(p.msLeft)}` : "has closed, the pot can be released now";
  const who = p.seats.length ? `Still to pay ${p.amount}: ${p.seats.map((s) => `seat ${s}`).join(", ")}.` : "Everyone has paid.";
  return `Turnpot reminder for "${p.name}": round ${p.round} ${when}. ${who} Pay here: ${p.url}`;
}

export function Nudge({ text, label = "Remind the group" }: { text: string; label?: string }) {
  const wa = `https://wa.me/?text=${encodeURIComponent(text)}`;
  // iOS uses "&body=", Android accepts "?body="; "?&body=" works on both
  const sms = `sms:?&body=${encodeURIComponent(text)}`;
  return (
    <div className="grid gap-2">
      <p className="text-sm text-ink-soft">{label}: we write the message, you tap send.</p>
      <div className="grid grid-cols-2 gap-2">
        <a href={wa} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-ctl bg-[#1f7a4c] px-3 text-sm font-medium text-card hover:bg-[#17603b]">
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z" strokeLinejoin="round" />
            <path d="M9 9.5c.3 1.8 1.7 3.4 3.6 4.1l1-1 2 .8-.4 1.6c-3.4.2-7-3.2-6.8-6.8l1.6-.4.8 2z" strokeLinejoin="round" />
          </svg>
          WhatsApp
        </a>
        <a href={sms} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-ctl border-[1.5px] border-ink px-3 text-sm font-medium hover:bg-ink hover:text-card">
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <rect x="3" y="5" width="18" height="13" rx="2" />
            <path d="M7 10h10M7 13.5h6" strokeLinecap="round" />
          </svg>
          SMS
        </a>
      </div>
    </div>
  );
}
