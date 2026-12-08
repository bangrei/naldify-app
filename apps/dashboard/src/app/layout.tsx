import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Naldify",
  description: "Naldify control-plane dashboard (MVP stub)",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <main>
          <header className="app-header">
            <Link href="/" className="brand">
              Naldify
            </Link>
            <nav className="nav">
              <Link href="/sites">Sites</Link>
              <Link href="/login">Login</Link>
            </nav>
          </header>
          {children}
        </main>
      </body>
    </html>
  );
}
