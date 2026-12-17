import { NGN_PER_USD, UNIT } from "./config";

export function toUnits(human: string | number): bigint {
  const s = String(human).trim();
  if (!/^\d+(\.\d{0,7})?$/.test(s)) throw new Error("Enter a number like 20 or 12.5");
  const [whole, frac = ""] = s.split(".");
  return BigInt(whole) * UNIT + BigInt((frac + "0000000").slice(0, 7));
}

export function fromUnits(v: bigint | number | string): number {
  return Number(BigInt(v)) / Number(UNIT);
}

export function money(v: bigint | number | string, unit = "tUSDC"): string {
  const n = fromUnits(v);
  const digits = n !== 0 && Math.abs(n) < 0.01 ? 7 : 2;
  return `${n.toLocaleString("en-NG", { maximumFractionDigits: digits })} ${unit}`;
}

export function naira(v: bigint | number | string): string {
  const n = fromUnits(v) * NGN_PER_USD;
  return `about ₦${Math.round(n).toLocaleString("en-NG")}`;
}

export function short(addr: string, n = 4): string {
  if (!addr) return "";
  return `${addr.slice(0, n)}…${addr.slice(-n)}`;
}

export function periodLabel(secs: number): string {
  const map: Record<number, string> = {
    300: "every 5 minutes",
    3600: "every hour",
    86400: "every day",
    604800: "every week",
    1209600: "every two weeks",
    2592000: "every month",
  };
  if (map[secs]) return map[secs];
  if (secs < 3600) return `every ${Math.round(secs / 60)} minutes`;
  if (secs < 86400) return `every ${Math.round(secs / 3600)} hours`;
  return `every ${Math.round(secs / 86400)} days`;
}

export function countdown(msLeft: number): string {
  if (msLeft <= 0) return "0s";
  const s = Math.floor(msLeft / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${sec.toString().padStart(2, "0")}s`;
}

export function initials(seed: string): string {
  // stable 2-letter tag from an address, used on stamps
  const abc = "ABDEFGHKMNPRSTUWY";
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return abc[h % abc.length] + abc[(h >>> 5) % abc.length];
}
