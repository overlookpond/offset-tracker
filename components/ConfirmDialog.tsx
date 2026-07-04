"use client";

import { useEffect } from "react";

interface ConfirmDialogProps {
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * A small alert-style dialog that always floats centered on screen (unlike the
 * bottom-sheet Modal). Used to confirm destructive actions.
 */
export default function ConfirmDialog({
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/66 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative bg-card border border-border rounded-[24px] shadow-2xl w-full max-w-xs p-6 text-center">
        <p className="text-text text-[15px] font-semibold leading-relaxed">{message}</p>
        <div className="flex gap-3 mt-6">
          <button
            onClick={onConfirm}
            className="flex-1 px-4 py-3.5 bg-[#ef4444] text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity"
          >
            {confirmLabel}
          </button>
          <button
            onClick={onCancel}
            className="flex-1 px-4 py-3.5 bg-card2 rounded-full text-[15px] font-bold text-secondary hover:text-text transition-colors"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
