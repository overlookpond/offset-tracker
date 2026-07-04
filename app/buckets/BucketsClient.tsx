"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase, type Category, type Transaction } from "@/lib/supabase";
import {
  getBuckets, addBucket, updateBucket, deleteBucket,
  calcBucketSpend, recentMonths, BUCKET_COLORS,
  type Bucket,
} from "@/lib/buckets";
import Modal from "@/components/Modal";

const fmt = (n: number) =>
  new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: 2 }).format(n);

function ProgressBar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  const over = max > 0 && value > max;
  return (
    <div className="w-full bg-card2 rounded-full h-2 mt-2">
      <div
        className="h-2 rounded-full transition-all"
        style={{ width: `${pct}%`, backgroundColor: over ? "#ef4444" : color }}
      />
    </div>
  );
}

type FormState = {
  name: string;
  amount: string;
  color: string;
  categoryIds: string[];
};

const emptyForm = (): FormState => ({
  name: "",
  amount: "",
  color: BUCKET_COLORS[0],
  categoryIds: [],
});

const inputCls = "w-full bg-[#0e0f17] border border-border rounded-[16px] px-4 py-3.5 text-[15px] font-semibold text-text placeholder-dim focus:outline-none focus:border-accent";
const labelCls = "block text-xs font-semibold text-secondary mb-2";

export default function BucketsClient() {
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<Bucket | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Bucket | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Bucket | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const now = new Date();
  const thisYear = now.getFullYear();
  const thisMonth = now.getMonth();

  const load = useCallback(async () => {
    const [{ data: cats }, { data: txns }] = await Promise.all([
      supabase.from("categories").select("*").order("name"),
      supabase.from("transactions").select("*"),
    ]);
    setCategories((cats ?? []) as Category[]);
    setTransactions((txns ?? []) as Transaction[]);
    setBuckets(getBuckets());
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const refresh = () => setBuckets(getBuckets());

  const handleSave = () => {
    if (!form.name.trim()) { setError("Name is required."); return; }
    const amount = parseFloat(form.amount);
    if (isNaN(amount) || amount <= 0) { setError("Enter a valid budget amount."); return; }
    setError("");
    setSaving(true);
    if (editTarget) {
      updateBucket(editTarget.id, { name: form.name.trim(), amount, color: form.color, categoryIds: form.categoryIds });
    } else {
      addBucket({ name: form.name.trim(), amount, color: form.color, categoryIds: form.categoryIds });
    }
    refresh();
    setSaving(false);
    setShowForm(false);
    setEditTarget(null);
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    deleteBucket(deleteTarget.id);
    refresh();
    setDeleteTarget(null);
  };

  const openCreate = () => {
    setEditTarget(null);
    setForm(emptyForm());
    setError("");
    setCatPickerOpen(false);
    setShowForm(true);
  };

  const openEdit = (b: Bucket) => {
    setEditTarget(b);
    setForm({ name: b.name, amount: String(b.amount), color: b.color, categoryIds: [...b.categoryIds] });
    setError("");
    setCatPickerOpen(false);
    setShowForm(true);
  };

  const toggleCategory = (id: string) => {
    setForm((f) => ({
      ...f,
      categoryIds: f.categoryIds.includes(id)
        ? f.categoryIds.filter((c) => c !== id)
        : [...f.categoryIds, id],
    }));
  };

  const expenseCategories = categories.filter((c) => c.type !== "income");

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-[28px] font-extrabold text-text uppercase tracking-tight">Buckets</h1>
        <button
          onClick={openCreate}
          className="flex items-center gap-1.5 px-4 py-2.5 bg-accent text-white rounded-full text-sm font-bold hover:opacity-90 transition-opacity"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.6}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Add
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="bg-card border border-border rounded-[22px] h-28 animate-pulse" />
          ))}
        </div>
      ) : buckets.length === 0 ? (
        <div className="bg-card border border-border rounded-[22px] p-12 text-center">
          <p className="text-subtle text-sm">No buckets yet</p>
          <button onClick={openCreate} className="mt-3 text-nav text-sm font-bold hover:underline">Create one</button>
        </div>
      ) : (
        <div className="space-y-3">
          {buckets.map((b) => {
            const spent = calcBucketSpend(b, transactions, thisYear, thisMonth);
            const pct = b.amount > 0 ? (spent / b.amount) * 100 : 0;
            const over = spent > b.amount;
            const assignedCats = categories.filter((c) => b.categoryIds.includes(c.id));
            const tint = b.color + "28";
            return (
              <div
                key={b.id}
                className="bg-card border border-border rounded-[22px] p-5 cursor-pointer hover:border-border/80 transition-colors"
                onClick={() => setHistoryTarget(b)}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-[11px] shrink-0 flex items-center justify-center" style={{ backgroundColor: tint }}>
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: b.color }} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-text font-bold text-[15px]">{b.name}</p>
                      {assignedCats.length > 0 && (
                        <p className="text-subtle text-xs mt-0.5 truncate">
                          {assignedCats.map((c) => c.name).join(", ")}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 ml-3" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => openEdit(b)} className="w-8 h-8 rounded-full bg-card2 flex items-center justify-center text-subtle hover:text-text transition-colors">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    <button onClick={() => setDeleteTarget(b)} className="w-8 h-8 rounded-full bg-card2 flex items-center justify-center text-subtle hover:text-expense transition-colors">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <span className={`text-[17px] font-extrabold tabular-nums ${over ? "text-expense" : "text-text"}`}>{fmt(spent)}</span>
                    <span className="text-subtle text-sm"> / {fmt(b.amount)}</span>
                  </div>
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${over ? "bg-expense/[0.14] text-expense" : "bg-card2 text-subtle"}`}>
                    {pct.toFixed(0)}%
                  </span>
                </div>
                <ProgressBar value={spent} max={b.amount} color={b.color} />
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showForm && (
        <Modal title={editTarget ? "Edit bucket" : "New bucket"} onClose={() => { setShowForm(false); setEditTarget(null); }}>
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Name</label>
              <input
                type="text"
                autoFocus
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Groceries, Entertainment"
                className={inputCls + " placeholder-dim"}
              />
            </div>

            <div>
              <label className={labelCls}>Monthly budget</label>
              <div className="flex items-center gap-1.5 px-4 py-4 rounded-[16px] bg-[#0e0f17] border-[1.5px] border-accent">
                <span className="text-[22px] font-bold text-dim">$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  placeholder="0.00"
                  className="flex-1 bg-transparent text-[22px] font-bold text-text placeholder-dim focus:outline-none tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Colour</label>
              <div className="flex gap-2.5 flex-wrap">
                {BUCKET_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setForm({ ...form, color: c })}
                    className={`w-8 h-8 rounded-full transition-transform ${form.color === c ? "scale-125 ring-2 ring-white ring-offset-2 ring-offset-card" : "hover:scale-110"}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className={labelCls}>
                Categories <span className="text-dim font-normal">(optional)</span>
              </label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setCatPickerOpen((v) => !v)}
                  className={inputCls + " flex items-center justify-between text-left"}
                >
                  <span className={form.categoryIds.length > 0 ? "text-text" : "text-dim"}>
                    {form.categoryIds.length > 0
                      ? categories.filter((c) => form.categoryIds.includes(c.id)).map((c) => c.name).join(", ")
                      : "Select categories"}
                  </span>
                  <svg className={`w-4 h-4 text-subtle transition-transform ${catPickerOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {catPickerOpen && (
                  <div className="absolute z-10 mt-1 w-full bg-card border border-border rounded-[16px] shadow-xl overflow-hidden max-h-48 overflow-y-auto">
                    {expenseCategories.length === 0 ? (
                      <p className="text-subtle text-sm px-4 py-3">No expense categories yet</p>
                    ) : (
                      expenseCategories.map((c) => {
                        const checked = form.categoryIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleCategory(c.id)}
                            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-card2 transition-colors text-left"
                          >
                            <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${checked ? "bg-accent border-accent" : "border-border"}`}>
                              {checked && (
                                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                </svg>
                              )}
                            </div>
                            <span className="text-[14px] font-semibold text-text">{c.name}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>

            {error && <p className="text-sm text-expense">{error}</p>}

            <div className="flex gap-3 pt-1">
              <button onClick={() => { setShowForm(false); setEditTarget(null); }} className="flex-1 px-4 py-4 bg-card2 rounded-full text-[15px] font-bold text-secondary hover:text-text transition-colors">
                Cancel
              </button>
              <button onClick={handleSave} disabled={saving} className="flex-[1.4] px-4 py-4 bg-accent text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity disabled:opacity-50">
                {editTarget ? "Save changes" : "Create bucket"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Delete Modal */}
      {deleteTarget && (
        <Modal title="Delete bucket" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm text-muted mb-5 leading-relaxed">Delete <strong className="text-text">{deleteTarget.name}</strong>? Transactions won&apos;t be affected.</p>
          <div className="flex gap-3">
            <button onClick={() => setDeleteTarget(null)} className="flex-1 px-4 py-4 bg-card2 rounded-full text-[15px] font-bold text-secondary hover:text-text transition-colors">
              Cancel
            </button>
            <button onClick={handleDelete} className="flex-1 px-4 py-4 bg-[#ef4444] text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity">
              Delete
            </button>
          </div>
        </Modal>
      )}

      {/* History Modal */}
      {historyTarget && (() => {
        const months = recentMonths(6);
        const assignedCats = categories.filter((c) => historyTarget.categoryIds.includes(c.id));
        return (
          <Modal title={historyTarget.name} onClose={() => setHistoryTarget(null)}>
            <div className="space-y-1 mb-5">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: historyTarget.color }} />
                <span className="text-subtle text-xs font-semibold">Budget: {fmt(historyTarget.amount)}/mo</span>
              </div>
              {assignedCats.length > 0 && (
                <p className="text-dim text-xs pl-4">{assignedCats.map((c) => c.name).join(", ")}</p>
              )}
            </div>

            <div className="space-y-3">
              {months.map(({ year, month, label }) => {
                const spent = calcBucketSpend(historyTarget, transactions, year, month);
                const pct = historyTarget.amount > 0 ? (spent / historyTarget.amount) * 100 : 0;
                const over = spent > historyTarget.amount;
                const isCurrent = year === thisYear && month === thisMonth;
                return (
                  <div key={`${year}-${month}`} className={`rounded-[16px] p-4 bg-card2 ${isCurrent ? "border border-accent/30" : ""}`}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[14px] font-bold text-text">
                        {label}
                        {isCurrent && <span className="ml-2 text-xs text-nav font-semibold">current</span>}
                      </span>
                      <span className={`text-xs font-bold ${over ? "text-expense" : "text-subtle"}`}>{pct.toFixed(0)}%</span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-subtle">
                      <span>{fmt(spent)} spent</span>
                      <span>{fmt(historyTarget.amount)} budget</span>
                    </div>
                    <ProgressBar value={spent} max={historyTarget.amount} color={historyTarget.color} />
                  </div>
                );
              })}
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}
