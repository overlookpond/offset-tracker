"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { supabase } from "@/lib/supabase";

const links = [
  { href: "/", label: "Dashboard" },
  { href: "/transactions", label: "Transactions" },
  { href: "/recurring", label: "Recurring" },
  { href: "/accounts", label: "Accounts" },
  { href: "/categories", label: "Categories" },
  { href: "/buckets", label: "Buckets" },
];

export default function Nav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <>
      <nav className="sticky top-0 z-40 border-b border-border bg-card">
        <div className="max-w-2xl mx-auto px-4">
          <div className="flex items-center h-14 gap-3">

            {/* Logo */}
            <Link href="/" className="flex items-center gap-2.5 shrink-0">
              <div className="w-7 h-7 rounded-[8px] flex items-center justify-center" style={{ background: "linear-gradient(135deg,#6366f1,#8b5cf6)" }}>
                <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 19V10M10 19V5M16 19v-6M22 19V8" />
                </svg>
              </div>
              <span className="font-extrabold text-text text-sm tracking-tight">Offset Tracker</span>
            </Link>

            {/* Desktop nav links */}
            <div className="hidden sm:flex gap-1 flex-1 ml-2">
              {links.map((link) => {
                const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-700 whitespace-nowrap transition-colors font-bold ${
                      active ? "bg-accent text-white" : "text-secondary hover:text-text hover:bg-card2"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </div>

            {/* Desktop sign out */}
            <button
              onClick={() => supabase.auth.signOut()}
              className="hidden sm:flex shrink-0 w-8 h-8 rounded-full bg-card2 items-center justify-center text-subtle hover:text-text transition-colors"
              title="Sign out"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
            </button>

            {/* Mobile: hamburger */}
            <div className="flex sm:hidden items-center flex-1 justify-end">
              <button
                onClick={() => setOpen((v) => !v)}
                className="w-8 h-8 rounded-full bg-card2 flex items-center justify-center text-secondary hover:text-text transition-colors"
                aria-label="Toggle menu"
              >
                {open ? (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                )}
              </button>
            </div>

          </div>
        </div>
      </nav>

      {/* Mobile dropdown menu */}
      {open && (
        <div className="sm:hidden sticky top-14 z-30 bg-card border-b border-border">
          <div className="max-w-2xl mx-auto px-4 py-3 flex flex-col gap-1">
            {links.map((link) => {
              const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className={`px-4 py-2.5 rounded-full text-sm font-bold transition-colors ${
                    active ? "bg-accent text-white" : "text-secondary hover:text-text hover:bg-card2"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
            <button
              onClick={() => { supabase.auth.signOut(); setOpen(false); }}
              className="flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-bold text-subtle hover:text-text hover:bg-card2 transition-colors mt-1 border-t border-border pt-3"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              Sign out
            </button>
          </div>
        </div>
      )}
    </>
  );
}
