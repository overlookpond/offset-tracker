"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import type { Category } from "@/lib/supabase";
import {
  getRecurring, addRecurring, updateRecurring, deleteRecurring,
  daysOverdue, isInReminderWindow,
  type RecurringTemplate, type Frequency,
} from "@/lib/recurring";
import { getCategoryColor } from "@/lib/categoryColors";
import Modal from "@/components/Modal";
import ConfirmDialog from "@/components/ConfirmDialog";

const fmt = (n: number) =>
  new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: 2 }).format(n);

const FREQUENCIES: Frequency[] = ["daily", "weekly", "fortnightly", "monthly", "quarterly", "yearly"];

type FormState = {
  name: string;
  type: "income" | "expense";
  amount: string;
  categoryId: string;
  frequency: Frequency;
  nextDate: string;
  reminderDays: string;
};

const emptyForm = (): FormState => ({
  name: "",
  type: "expense",
  amount: "",
  categoryId: "",
  frequency: "monthly",
  nextDate: new Date().toISOString().slice(0, 10),
  reminderDays: "3",
});

const inputCls = "w-full bg-[#0e0f17] border border-border rounded-[16px] px-4 py-3.5 text-[15px] font-semibold text-text placeholder-dim focus:outline-none focus:border-accent";
const labelCls = "block text-xs font-semibold text-secondary mb-2";

export default function RecurringClient() {
  const [templates, setTemplates] = useState<RecurringTemplate[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<RecurringTemplate | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [error, setError] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setTemplates(getRecurring());
    supabase.from("categories").select("*").order("name").then(({ data }) =>
      setCategories((data ?? []) as Category[])
    );
  }, []);

  const refresh = () => setTemplates(getRecurring());

  const openNew = () => {
    setEditTarget(null);
    setForm(emptyForm());
    setError("");
    setShowForm(true);
  };

  const openEdit = (t: RecurringTemplate) => {
    setEditTarget(t);
    setForm({
      name: t.name,
      type: t.type,
      amount: String(t.amount),
      categoryId: t.categoryId,
      frequency: t.frequency,
      nextDate: t.nextDate,
      reminderDays: String(t.reminderDays),
    });
    setError("");
    setShowForm(true);
  };

  const handleSave = () => {
    setError("");
    const amount = parseFloat(form.amount);
    if (!form.name.trim()) { setError("Name is required."); return; }
    if (isNaN(amount) || amount <= 0) { setError("Enter a valid amount."); return; }
    if (!form.nextDate) { setError("Next date is required."); return; }

    if (editTarget) {
      updateRecurring(editTarget.id, {
        name: form.name.trim(),
        type: form.type,
        amount,
        categoryId: form.categoryId,
        frequency: form.frequency,
        nextDate: form.nextDate,
        reminderDays: parseInt(form.reminderDays) || 3,
      });
    } else {
      addRecurring({
        name: form.name.trim(),
        type: form.type,
        amount,
        categoryId: form.categoryId,
        frequency: form.frequency,
        nextDate: form.nextDate,
        reminderDays: parseInt(form.reminderDays) || 3,
      });
    }
    refresh();
    setShowForm(false);
  };

  const handleDelete = (id: string) => {
    deleteRecurring(id);
    refresh();
  };

  const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const expenseCats = categories.filter((c) => c.type !== "income");
  const incomeCats = categories.filter((c) => c.type === "income");
  const visibleCats = form.type === "income" ? incomeCats : expenseCats;

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-[28px] font-extrabold text-text uppercase tracking-tight">Recurring</h1>
        <button
          onClick={openNew}
          className="flex items-center gap-1.5 px-4 py-2.5 bg-accent text-white rounded-full text-sm font-bold hover:opacity-90 transition-opacity"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.6}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Add
        </button>
      </div>

      {templates.length === 0 ? (
        <div className="bg-card border border-border rounded-[22px] p-12 text-center">
          <p className="text-subtle text-sm">No recurring transactions yet</p>
          <button onClick={openNew} className="mt-3 text-nav text-sm font-bold hover:underline">Set one up</button>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-[22px] overflow-hidden px-4 py-2">
          <ul>
            {templates.map((t) => {
              const cat = catMap[t.categoryId];
              const color = cat ? getCategoryColor(cat.id) : t.type === "income" ? "#34d399" : "#f87171";
              const tint = color + "28";
              const pending = daysOverdue(t.nextDate) > 0 || isInReminderWindow(t);
              const isIncome = t.type === "income";
              return (
                <li key={t.id} className="flex items-center justify-between py-3.5 border-b border-border last:border-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-[13px] shrink-0 flex items-center justify-center" style={{ backgroundColor: tint }}>
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-text font-bold text-[15px]">{t.name}</span>
                        {pending && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full font-bold bg-[#f97316]/[0.14] text-[#f97316]">
                            due soon
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className={`text-xs font-bold tabular-nums ${isIncome ? "text-income" : "text-expense"}`}>{fmt(t.amount)}</span>
                        <span className="text-dim text-xs">·</span>
                        <span className="text-subtle text-xs capitalize">{t.frequency}</span>
                        <span className="text-dim text-xs">·</span>
                        <span className="text-subtle text-xs">next {new Date(t.nextDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => openEdit(t)} className="w-8 h-8 rounded-full bg-card2 flex items-center justify-center text-subtle hover:text-text transition-colors">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    <button onClick={() => setDeleteId(t.id)} className="w-8 h-8 rounded-full bg-card2 flex items-center justify-center text-subtle hover:text-expense transition-colors">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {showForm && (
        <Modal title={editTarget ? "Edit recurring" : "New recurring"} onClose={() => setShowForm(false)}>
          <div className="flex gap-1 bg-[#0e0f17] rounded-full p-1 mb-5">
            <button
              onClick={() => setForm({ ...form, type: "expense", categoryId: "" })}
              className={`flex-1 py-3 rounded-full text-sm font-bold transition-colors ${form.type === "expense" ? "bg-[#ef4444] text-white" : "text-secondary hover:text-text"}`}
            >
              Expense
            </button>
            <button
              onClick={() => setForm({ ...form, type: "income", categoryId: "" })}
              className={`flex-1 py-3 rounded-full text-sm font-bold transition-colors ${form.type === "income" ? "bg-income text-white" : "text-secondary hover:text-text"}`}
            >
              Income
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <label className={labelCls}>Name</label>
              <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Salary, Mortgage repayment"
                className={inputCls + " placeholder-dim"}
                autoFocus />
            </div>
            <div>
              <label className={labelCls}>Amount</label>
              <div className="flex items-center gap-1.5 px-4 py-4 rounded-[16px] bg-[#0e0f17] border-[1.5px] border-accent">
                <span className="text-[22px] font-bold text-dim">$</span>
                <input type="number" step="0.01" min="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="flex-1 bg-transparent text-[22px] font-bold text-text placeholder-dim focus:outline-none tabular-nums" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Frequency</label>
                <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as Frequency })} className={inputCls}>
                  {FREQUENCIES.map((f) => (
                    <option key={f} value={f}>{f.charAt(0).toUpperCase() + f.slice(1)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Category</label>
                <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className={inputCls}>
                  <option value="">None</option>
                  {(visibleCats.length > 0 ? visibleCats : categories).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Next date</label>
                <input type="date" value={form.nextDate} onChange={(e) => setForm({ ...form, nextDate: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Remind (days before)</label>
                <input type="number" min="0" max="30" value={form.reminderDays} onChange={(e) => setForm({ ...form, reminderDays: e.target.value })} className={inputCls} />
              </div>
            </div>
            {error && <p className="text-sm text-expense">{error}</p>}
            <div className="flex gap-3 pt-1">
              <button onClick={() => setShowForm(false)} className="flex-1 px-4 py-4 bg-card2 rounded-full text-[15px] font-bold text-secondary hover:text-text transition-colors">
                Cancel
              </button>
              <button onClick={handleSave} className="flex-[1.4] px-4 py-4 bg-accent text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity">
                {editTarget ? "Save changes" : "Add recurring"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {deleteId && (
        <ConfirmDialog
          message="Are you sure you want to delete this? It will be gone forever"
          onConfirm={() => { handleDelete(deleteId); setDeleteId(null); }}
          onCancel={() => setDeleteId(null)}
        />
      )}
    </div>
  );
}
