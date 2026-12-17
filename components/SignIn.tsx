"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useWallet } from "@/lib/wallet";
import { actions, type Signer } from "@/lib/ajo";
import { Button, Notice, inputCls } from "./ui";

type Ctx = { ensureSigner: () => Promise<Signer>; open: () => void };
const SheetCtx = createContext<Ctx | null>(null);

export function SignInProvider({ children }: { children: ReactNode }) {
  const w = useWallet();
  const [open, setOpen] = useState(false);
  const waiters = useRef<((s: Signer | null) => void)[]>([]);
  const router = useRouter();
  const path = usePathname();

  // The moment an account exists, get out of the way.
  // Opened by an action (Join, Pay…): close and let that action carry on here.
  // Opened from the Sign in button: go straight to the dashboard.
  useEffect(() => {
    if (!w.signer || !open) return;
    setOpen(false);
    if (waiters.current.length) {
      waiters.current.forEach((f) => f(w.signer));
      waiters.current = [];
    } else if (!path.startsWith("/c/") && path !== "/me") {
      router.push("/me");
    }
  }, [w.signer, open, path, router]);

  const ensureSigner = useCallback(() => {
    if (w.signer) return Promise.resolve(w.signer);
    setOpen(true);
    return new Promise<Signer>((resolve, reject) => {
      waiters.current.push((s) => (s ? resolve(s) : reject(new Error("You need to sign in first."))));
    });
  }, [w.signer]);

  const close = () => {
    setOpen(false);
    waiters.current.forEach((f) => f(null));
    waiters.current = [];
    w.clearError();
  };

  return (
    <SheetCtx.Provider value={{ ensureSigner, open: () => setOpen(true) }}>
      {children}
      {open && <Sheet onClose={close} />}
    </SheetCtx.Provider>
  );
}

export function useSignIn() {
  const v = useContext(SheetCtx);
  if (!v) throw new Error("useSignIn outside provider");
  return v;
}

function Sheet({ onClose }: { onClose: () => void }) {
  const w = useWallet();
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"new" | "back">("new");

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  async function create() {
    try {
      const addr = await w.createPasskey(name.trim());
      // free test money arrives in the background; the header balance refreshes itself
      actions
        .faucet(null, addr)
        .then(() => window.dispatchEvent(new Event("ajo:refresh")))
        .catch(() => {});
    } catch {
      /* error shown from wallet state */
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="signin-title" onClick={onClose}>
      <div className="w-full max-w-md rounded-t-card bg-paper p-6 shadow-rest sm:rounded-card" onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 id="signin-title" className="font-display text-h3">{mode === "new" ? "Make your Ajo account" : "Welcome back"}</h2>
            <p className="mt-1 text-sm text-ink-soft">
              {mode === "new"
                ? "Your phone's fingerprint or face unlock becomes your key. No password, no seed phrase, no fees to pay."
                : "Use the same passkey you made before."}
            </p>
          </div>
          <button onClick={onClose} className="-mr-2 -mt-1 grid size-10 place-items-center rounded-full text-ink-soft hover:bg-line/60" aria-label="Close">
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" /></svg>
          </button>
        </div>

        {mode === "new" ? (
          <div className="grid gap-3">
            <label htmlFor="pk-name" className="font-medium">What should we call you?</label>
            <input id="pk-name" className={inputCls} placeholder="e.g. Ngozi from Aba" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
            <Button onClick={create} loading={!!w.busy} disabled={!!w.busy}>
              {w.busy ?? "Create with passkey"}
            </Button>
            <Button tone="quiet" className="justify-self-start" onClick={() => setMode("back")}>I already have an account</Button>
          </div>
        ) : (
          <div className="grid gap-3">
            <Button onClick={() => w.signInPasskey().catch(() => {})} loading={!!w.busy} disabled={!!w.busy}>
              {w.busy ?? "Sign in with passkey"}
            </Button>
            <Button tone="quiet" className="justify-self-start" onClick={() => setMode("new")}>Make a new account instead</Button>
          </div>
        )}

        {w.error && <div className="mt-4"><Notice tone="error">{w.error}</Notice></div>}

        <div className="mt-6 border-t-[1.5px] border-dashed border-line pt-4 text-sm text-ink-soft">
          Already use a Stellar wallet?{" "}
          <Button tone="quiet" onClick={() => w.connectFreighter().catch(() => {})} disabled={!!w.busy}>Connect Freighter</Button>
          <span className="block pt-1 text-cap">Testnet only. Fees are still paid for you.</span>
        </div>
      </div>
    </div>
  );
}
