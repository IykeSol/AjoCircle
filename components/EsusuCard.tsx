"use client";
import { useEffect, useState } from "react";
import { PayState } from "@/lib/ajo";
import { Stamp } from "./ui";

// An illustration of the collector's card: rows are people, columns are rounds.
// Stamps land one by one. Names are an example, not real users.
const PEOPLE = ["Ngozi", "Ibrahim", "Tunde", "Ama", "Kofi"];
const PLAN: PayState[][] = [
  [1, 1, 1, 1, 0],
  [1, 1, 1, 1, 0],
  [1, 2, 1, 1, 0],
  [1, 1, 1, 1, 0],
  [1, 1, 1, 0, 0],
];

export function EsusuCard() {
  const [shown, setShown] = useState(0);
  const total = 19;
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(total);
    const t = setInterval(() => setShown((s) => (s >= total + 6 ? 0 : s + 1)), 520);
    return () => clearInterval(t);
  }, []);

  // fill column by column (round by round)
  let k = 0;
  const visible = PLAN.map((row) => row.map(() => false));
  for (let c = 0; c < 5; c++)
    for (let r = 0; r < 5; r++) {
      if (PLAN[r][c] !== PayState.Unpaid) {
        visible[r][c] = k < shown;
        k++;
      }
    }
  const round = Math.min(4, Math.floor(Math.min(shown, total) / 5));

  return (
    <div className="relative mx-auto w-full max-w-[440px] rotate-[1.5deg] text-ink" aria-label="Example of a savings card with stamped payments">
      <div className="absolute -inset-x-3 -bottom-3 top-3 -rotate-[3deg] rounded-card bg-card/20" aria-hidden />
      <div className="relative rounded-card bg-card p-5 shadow-rest sm:p-6">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-mono text-cap uppercase tracking-[0.16em] text-ink-soft">Esusu card · example</p>
            <p className="mt-1 font-display text-h3">Aba Traders</p>
          </div>
          <div className="text-right">
            <p className="font-mono text-cap text-ink-soft">each week</p>
            <p className="font-display text-lead">20 tUSDC</p>
          </div>
        </div>
        <table className="mt-5 w-full border-collapse">
          <thead>
            <tr className="font-mono text-[11px] text-ink-soft">
              <th className="pb-2 text-left font-normal">Member</th>
              {[1, 2, 3, 4, 5].map((n) => (
                <th key={n} className={`pb-2 font-normal ${n - 1 === round ? "text-palm" : ""}`}>W{n}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PEOPLE.map((p, r) => (
              <tr key={p} className="border-t-[1.5px] border-dashed border-line">
                <td className="py-2 pr-2 text-sm">
                  {p}
                  {r === round && <span className="ml-1.5 rounded-sm bg-palm px-1.5 py-0.5 font-mono text-[10px] text-card">collects</span>}
                </td>
                {PLAN[r].map((st, c) => (
                  <td key={c} className="py-2 text-center">
                    <Stamp state={visible[r][c] ? st : PayState.Unpaid} tag="" seed={r * 5 + c} size={30} animate />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 flex items-center gap-4 border-t-[1.5px] border-dashed border-line pt-3 text-cap text-ink-soft">
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-leaf" /> paid</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-ochre" /> covered by deposit</span>
        </p>
      </div>
    </div>
  );
}
