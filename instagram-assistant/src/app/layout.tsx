import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Relay — Instagram Assistant",
  description: "Grounded Instagram DM automation with human escalation",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        <div className="app-shell">
          <aside className="sidebar">
            <Link href="/" className="brand">
              <span className="brand-mark">R</span>
              <span>
                <strong>Relay</strong>
                <small>Instagram assistant</small>
              </span>
            </Link>
            <nav aria-label="Main navigation">
              <Link href="/">Overview</Link>
              <Link href="/inbox">Inbox</Link>
              <Link href="/settings">Settings</Link>
            </nav>
            <div className="sidebar-note">
              <span className="live-dot" />
              Local MVP
              <small>Single operator workspace</small>
            </div>
          </aside>
          <main className="main-content">{children}</main>
        </div>
      </body>
    </html>
  );
}
