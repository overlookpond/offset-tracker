"use client";

import { useEffect } from "react";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export default function Modal({ title, onClose, children }: ModalProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/66 backdrop-blur-sm" onClick={onClose} />
      {/* Panel is capped to the viewport and lays out as a column: a fixed header
          plus a scrollable body. When the on-screen keyboard opens, the viewport
          shrinks (viewport meta `interactive-widget` + Android adjustResize), so
          this panel shrinks too and its body scrolls — every field and the save
          button stay reachable above the keyboard. */}
      <div className="relative bg-card border-t border-border rounded-t-[30px] sm:rounded-[24px] sm:border shadow-2xl w-full max-w-md mx-0 sm:mx-4 flex flex-col max-h-full sm:max-h-[90vh] overflow-hidden">
        {/* Fixed header */}
        <div className="px-6 pt-6 shrink-0">
          <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-5 sm:hidden" />
          <div className="flex items-center justify-between">
            <h2 className="text-[22px] font-extrabold text-text uppercase tracking-tight">{title}</h2>
            <button onClick={onClose} className="w-9 h-9 rounded-full bg-card2 flex items-center justify-center text-secondary hover:text-text transition-colors">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
        {/* Scrollable body */}
        <div
          className="px-6 pt-5 overflow-y-auto overscroll-contain"
          style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
