import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Schibsted_Grotesk, Young_Serif } from "next/font/google";
import "./globals.css";
import { WalletProvider } from "@/lib/wallet";
import { SignInProvider } from "@/components/SignIn";
import { Header } from "@/components/Header";
import { BottomNav } from "@/components/BottomNav";
import { AJO_ID, BLEND_USDC, EXPLORER } from "@/lib/config";

const display = Young_Serif({ weight: "400", subsets: ["latin"], variable: "--font-young-serif", display: "swap" });
const sans = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-schibsted", display: "swap" });
const mono = IBM_Plex_Mono({ weight: ["400", "500"], subsets: ["latin"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Turnpot: your turn at the pot, kept honest",
  description:
    "A rotating savings circle (Ajo, Esusu) where the rules live in a public program on Stellar. Sign up with a passkey, pay in each round, take the pot on your turn.",
  applicationName: "Turnpot",
  appleWebApp: { capable: true, title: "Turnpot", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#161f48", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body className="min-h-dvh pb-[calc(60px+env(safe-area-inset-bottom))] antialiased sm:pb-0">
        <WalletProvider>
          <SignInProvider>
            <Header />
            <main>{children}</main>
            <footer className="mt-24 border-t border-line">
              <div className="mx-auto grid max-w-[1120px] gap-3 px-5 py-8 text-sm text-ink-soft sm:grid-cols-[1fr_auto]">
                <p>
                  Turnpot runs on Stellar <strong className="font-medium text-ink">testnet</strong>. Test USDC is play money with no value. Built for Stellar Hacks: Full Orbit.
                </p>
                <p className="font-mono text-cap">
                  <a className="underline decoration-dashed underline-offset-4" href={`${EXPLORER}/contract/${AJO_ID}`} target="_blank" rel="noreferrer">Circle contract</a>
                  {"  ·  "}
                  <a className="underline decoration-dashed underline-offset-4" href={`${EXPLORER}/contract/${BLEND_USDC}`} target="_blank" rel="noreferrer">Test USDC</a>
                </p>
              </div>
            </footer>
            <BottomNav />
          </SignInProvider>
        </WalletProvider>
      </body>
    </html>
  );
}
