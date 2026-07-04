"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase, type Category, type Account } from "@/lib/supabase";
import { getCategoryColor, setCategoryColor, removeCategoryColor, COLOR_PALETTE } from "@/lib/categoryColors";
import { getAccountMeta } from "@/lib/calculations";
import { getLinkedAccount, setLoanLink, ensureDefaultLoanLinks } from "@/lib/loanLinks";
import { getBuckets, bucketForCategory, setCategoryBucket, type Bucket } from "@/lib/buckets";
import Modal from "@/components/Modal";

function formatDate(s: string) {
  return new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

function accountLabel(id: string) {
  return getAccountMeta(id).name || "Mortgage account";
}

const TYPE_OPTIONS = ["expense", "income", "other"];

export default function CategoriesClient() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [bucketId, setBucketId] = useState("");
  const [linkVersion, setLinkVersion] = useState(0); // bump to re-read localStorage links
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<Category | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState("expense");
  const [color, setColor] = useState(COLOR_PALETTE[0]);
  const [repayLoan, setRepayLoan] = useState(false);
  const [loanId, setLoanId] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    const [{ data: cats }, { data: accs }] = await Promise.all([
      supabase.from("categories").select("*").order("name"),
      supabase.from("accounts").select("*").order("created_at", { ascending: true }),
    ]);
    const c = (cats ?? []) as Category[];
    const a = (accs ?? []) as Account[];
    ensureDefaultLoanLinks(c, a);
    setCategories(c);
    setAccounts(a);
    setBuckets(getBuckets());
    setLinkVersion((v) => v + 1);
    setLoading(false);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const handleCreate = async () => {
    if (!name.trim()) { setError("Name is required."); return; }
    setError("");
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    const { data, error: err } = await supabase
      .from("categories")
      .insert({ name: name.trim(), type, user_id: user?.id })
      .select()
      .single();
    setSaving(false);
    if (err || !data) { setError(err?.message ?? "Failed."); return; }
    setCategoryColor(data.id, color);
    if (type !== "income" && repayLoan && loanId) setLoanLink(data.id, loanId);
    setCategoryBucket(data.id, type !== "income" && bucketId ? bucketId : null);
    setShowCreate(false);
    setName(""); setType("expense"); setColor(COLOR_PALETTE[0]); setRepayLoan(false); setLoanId(""); setBucketId("");
    refresh();
  };

  const handleEdit = async () => {
    if (!editTarget) return;
    if (!name.trim()) { setError("Name is required."); return; }
    setError("");
    setSaving(true);
    const { error: err } = await supabase
      .from("categories")
      .update({ name: name.trim(), type })
      .eq("id", editTarget.id);
    setSaving(false);
    if (err) { setError(err.message); return; }
    setCategoryColor(editTarget.id, color);
    // Persist the loan link (null = explicitly unlinked so the default won't re-add it).
    setLoanLink(editTarget.id, type !== "income" && repayLoan && loanId ? loanId : null);
    setCategoryBucket(editTarget.id, type !== "income" && bucketId ? bucketId : null);
    setEditTarget(null);
    refresh();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    await supabase.from("categories").delete().eq("id", deleteTarget.id);
    removeCategoryColor(deleteTarget.id);
    setCategoryBucket(deleteTarget.id, null);
    setSaving(false);
    setDeleteTarget(null);
    refresh();
  };

  const openEdit = (c: Category) => {
    setEditTarget(c);
    setName(c.name);
    setType(c.type ?? "expense");
    setColor(getCategoryColor(c.id));
    const linked = getLinkedAccount(c.id);
    setRepayLoan(!!linked);
    setLoanId(linked ?? accounts[0]?.id ?? "");
    setBucketId(bucketForCategory(c.id, buckets)?.id ?? "");
    setError("");
  };

  const openCreate = () => {
    setShowCreate(true);
    setName(""); setType("expense"); setColor(COLOR_PALETTE[0]); setError("");
    setRepayLoan(false); setLoanId(accounts[0]?.id ?? ""); setBucketId("");
  };

  const inputCls = "w-full bg-[#0e0f17] border border-border rounded-[16px] px-4 py-3.5 text-[15px] font-semibold text-text focus:outline-none focus:border-accent";
  const labelCls = "block text-xs font-semibold text-secondary mb-2";

  const ColorPicker = () => (
    <div>
      <label className={labelCls}>Colour</label>
      <div className="flex gap-2.5 flex-wrap">
        {COLOR_PALETTE.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            className={`w-8 h-8 rounded-full transition-transform ${color === c ? "scale-125 ring-2 ring-white ring-offset-2 ring-offset-card" : "hover:scale-110"}`}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
    </div>
  );

  // Only expense-type categories can repay a loan, and only if a loan exists.
  const LoanLink = () => {
    if (type === "income" || accounts.length === 0) return null;
    return (
      <div>
        <div className="flex items-center justify-between">
          <div>
            <label className={labelCls + " !mb-0.5"}>Repays a loan</label>
            <p className="text-dim text-xs">Expenses in this category reduce the loan balance</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={repayLoan}
            onClick={() => { const next = !repayLoan; setRepayLoan(next); if (next && !loanId) setLoanId(accounts[0].id); }}
            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${repayLoan ? "bg-accent" : "bg-card2"}`}
          >
            <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${repayLoan ? "translate-x-5" : ""}`} />
          </button>
        </div>
        {repayLoan && accounts.length > 1 && (
          <select value={loanId} onChange={(e) => setLoanId(e.target.value)} className={inputCls + " mt-3"}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{accountLabel(a.id)}</option>
            ))}
          </select>
        )}
      </div>
    );
  };

  // Assign this category to a budget bucket (only meaningful for expenses).
  const BucketSelect = () => {
    if (type === "income" || buckets.length === 0) return null;
    return (
      <div>
        <label className={labelCls}>Bucket <span className="text-dim font-normal">(optional)</span></label>
        <select value={bucketId} onChange={(e) => setBucketId(e.target.value)} className={inputCls}>
          <option value="">No bucket</option>
          {buckets.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
    );
  };

  const grouped: Record<string, Category[]> = { income: [], expense: [], other: [] };
  categories.forEach((c) => {
    const key = c.type in grouped ? c.type : "other";
    grouped[key].push(c);
  });

  return (
    <div className="max-w-2xl mx-auto px-4 py-6" data-link-version={linkVersion}>
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-[28px] font-extrabold text-text uppercase tracking-tight">Categories</h1>
        <button onClick={openCreate}
          className="flex items-center gap-1.5 px-4 py-2.5 bg-accent text-white rounded-full text-sm font-bold hover:opacity-90 transition-opacity">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.6}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Add
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => <div key={i} className="bg-card border border-border rounded-[22px] h-14 animate-pulse" />)}
        </div>
      ) : categories.length === 0 ? (
        <div className="bg-card border border-border rounded-[22px] p-12 text-center">
          <p className="text-subtle text-sm">No categories yet</p>
          <button onClick={openCreate} className="mt-3 text-nav text-sm font-bold hover:underline">Add one</button>
        </div>
      ) : (
        <div className="space-y-5">
          {TYPE_OPTIONS.map((t) => {
            const cats = grouped[t] ?? [];
            if (cats.length === 0) return null;
            return (
              <div key={t}>
                <p className="text-[12px] font-bold text-subtle uppercase tracking-widest mb-2 px-1">
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </p>
                <div className="bg-card border border-border rounded-[22px] overflow-hidden px-4 py-2">
                  <ul>
                    {cats.map((c) => {
                      const catColor = getCategoryColor(c.id);
                      const tint = catColor + "28";
                      const linkedAcc = getLinkedAccount(c.id);
                      return (
                        <li key={c.id} className="flex items-center justify-between py-3.5 border-b border-border last:border-0">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-[13px] shrink-0 flex items-center justify-center" style={{ backgroundColor: tint }}>
                              <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: catColor }} />
                            </div>
                            <div>
                              <p className="text-text text-[15px] font-bold">{c.name}</p>
                              <p className="text-subtle text-xs mt-0.5">Added {formatDate(c.created_at)}</p>
                              {linkedAcc && (
                                <span className="text-[10px] font-bold text-nav bg-accent/[0.14] px-2 py-0.5 rounded-full uppercase tracking-wide mt-1.5 inline-block">
                                  Repays {accountLabel(linkedAcc)}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button onClick={() => openEdit(c)} className="w-8 h-8 rounded-full bg-card2 flex items-center justify-center text-subtle hover:text-text transition-colors">
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                              </svg>
                            </button>
                            <button onClick={() => setDeleteTarget(c)} className="w-8 h-8 rounded-full bg-card2 flex items-center justify-center text-subtle hover:text-expense transition-colors">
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
              </div>
            );
          })}
        </div>
      )}

      {showCreate && (
        <Modal title="New category" onClose={() => setShowCreate(false)}>
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Name</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Groceries, Salary"
                autoFocus className={inputCls + " placeholder-dim"} />
            </div>
            <div>
              <label className={labelCls}>Type</label>
              <select value={type} onChange={(e) => setType(e.target.value)} className={inputCls}>
                {TYPE_OPTIONS.map((t) => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
              </select>
            </div>
            <ColorPicker />
            <BucketSelect />
            <LoanLink />
            {error && <p className="text-sm text-expense">{error}</p>}
            <div className="flex gap-3 pt-1">
              <button onClick={() => setShowCreate(false)} className="flex-1 px-4 py-4 bg-card2 rounded-full text-[15px] font-bold text-secondary hover:text-text transition-colors">Cancel</button>
              <button onClick={handleCreate} disabled={saving} className="flex-[1.4] px-4 py-4 bg-accent text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity disabled:opacity-50">
                {saving ? "Adding..." : "Add category"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {editTarget && (
        <Modal title="Edit category" onClose={() => setEditTarget(null)}>
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Name</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Type</label>
              <select value={type} onChange={(e) => setType(e.target.value)} className={inputCls}>
                {TYPE_OPTIONS.map((t) => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
              </select>
            </div>
            <ColorPicker />
            <BucketSelect />
            <LoanLink />
            {error && <p className="text-sm text-expense">{error}</p>}
            <div className="flex gap-3 pt-1">
              <button onClick={() => setEditTarget(null)} className="flex-1 px-4 py-4 bg-card2 rounded-full text-[15px] font-bold text-secondary hover:text-text transition-colors">Cancel</button>
              <button onClick={handleEdit} disabled={saving} className="flex-1 px-4 py-4 bg-accent text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity disabled:opacity-50">
                {saving ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {deleteTarget && (
        <Modal title="Delete category" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm text-muted mb-5 leading-relaxed">Delete <strong className="text-text">{deleteTarget.name}</strong>? Transactions using this category won&apos;t be deleted.</p>
          <div className="flex gap-3">
            <button onClick={() => setDeleteTarget(null)} className="flex-1 px-4 py-4 bg-card2 rounded-full text-[15px] font-bold text-secondary hover:text-text transition-colors">Cancel</button>
            <button onClick={handleDelete} disabled={saving} className="flex-1 px-4 py-4 bg-[#ef4444] text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity disabled:opacity-50">
              {saving ? "Deleting..." : "Delete"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
