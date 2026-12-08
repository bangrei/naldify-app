import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import "./globals.css";

export const metadata: Metadata = {
  title: "Naldify",
  description: "Naldify control-plane dashboard",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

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
              {session ? (
                <>
                  <span className="meta">{session.login}</span>
                  <Link href="/api/auth/logout">Logout</Link>
                </>
              ) : (
                <Link href="/login">Login</Link>
              )}
            </nav>
          </header>
          {children}
        </main>
      </body>
    </html>
  );
}
