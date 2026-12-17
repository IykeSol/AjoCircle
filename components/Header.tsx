"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useWallet } from "@/lib/wallet";
import { ajo } from "@/lib/ajo";
import { money, short } from "@/lib/format";
import { useSignIn } from "./SignIn";
import { Ring } from "./ui";

export function Header() {
  const w = useWallet();
  const { open } = useSignIn();
  const path = usePathname();
  const [bal, setBal] = useState<bigint | null>(null);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    if (!w.address) return setBal(null);
    let live = true;
    const load = () => ajo.balance(w.address!).then((b) => live && setBal(b)).catch(() => {});
    load();
    const t = setInterval(load, 15000);
    window.addEventListener("ajo:refresh", load);
    return () => {
      live = false;
      clearInterval(t);
      window.removeEventListener("ajo:refresh", load);
    };
  }, [w.address]);

  const dark = path === "/";
  return (
    <header className={dark ? "adire text-card" : "border-b border-line bg-paper/90 backdrop-blur"}>
      <div className="mx-auto flex h-16 max-w-[1120px] items-center gap-4 px-5">
        <Link href="/" className="flex items-center gap-2 font-display text-[22px]">
          <Ring className={`size-7 ${dark ? "text-card" : "text-indigo"}`} />
          AjoCircle
        </Link>
        <nav className="ml-auto hidden items-center gap-6 text-sm sm:flex">
          <Link href="/create" className="hover:underline underline-offset-4">Start a circle</Link>
          <Link href="/join" className="hover:underline underline-offset-4">Join with a link</Link>
          <Link href="/me" className="hover:underline underline-offset-4">My circles</Link>
        </nav>
        <div className="relative ml-auto sm:ml-2">
          {!w.ready ? (
            <span className="block h-9 w-24" />
          ) : w.address ? (
            <button
              onClick={() => setMenu((m) => !m)}
              className={`flex items-center gap-2 rounded-full border-[1.5px] px-3 py-1.5 text-sm ${dark ? "border-card/40" : "border-line bg-card"}`}
              aria-expanded={menu}
            >
              <span className="size-2 rounded-full bg-leaf" />
              <span className="font-mono">{short(w.address, 3)}</span>
              {bal !== null && <span className="hidden font-mono text-cap opacity-75 sm:inline">{money(bal)}</span>}
            </button>
          ) : (
            <button
              onClick={open}
              className={`rounded-full border-[1.5px] px-4 py-1.5 text-sm font-medium ${dark ? "border-card/60 hover:bg-card hover:text-indigo-deep" : "border-ink hover:bg-ink hover:text-card"}`}
            >
              Sign in
            </button>
          )}
          {menu && w.address && (
            <div className="absolute right-0 top-12 z-40 w-64 rounded-card border border-line bg-card p-4 text-sm text-ink shadow-rest">
              <p className="text-cap text-ink-soft">{w.kind === "passkey" ? "Passkey account" : "Freighter account"} on testnet</p>
              <p className="mt-1 break-all font-mono text-cap">{w.address}</p>
              {bal !== null && <p className="mt-2 font-mono">{money(bal)}</p>}
              <div className="mt-3 grid gap-2">
                <Link href="/me" onClick={() => setMenu(false)} className="text-indigo underline underline-offset-4">My circles</Link>
                <button className="text-left text-clay underline underline-offset-4" onClick={() => { setMenu(false); w.signOut(); }}>Sign out</button>
              </div>
            </div>
          )}
        </div>
      </div>
      <nav className={`flex gap-5 overflow-x-auto px-5 pb-3 text-sm sm:hidden ${dark ? "" : ""}`}>
        <Link href="/create" className="whitespace-nowrap underline underline-offset-4">Start a circle</Link>
        <Link href="/join" className="whitespace-nowrap underline underline-offset-4">Join with a link</Link>
        <Link href="/me" className="whitespace-nowrap underline underline-offset-4">My circles</Link>
      </nav>
    </header>
  );
}
