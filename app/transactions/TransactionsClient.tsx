"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import { supabase, type Transaction, type Account, type Category } from "@/lib/supabase";
import { getCategoryColor } from "@/lib/categoryColors";
import { getBuckets, bucketForCategory, type Bucket } from "@/lib/buckets";
import Modal from "@/components/Modal";
import ConfirmDialog from "@/components/ConfirmDialog";

const fmt = (n: number) =>
  new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: 2 }).format(n);

function fmtShortDate(s: string) {
  return new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

type Tab = "all" | "income" | "expense";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

type SortDef = { key: string; label: string; dir: "up" | "down" };
// Cycled through by tapping the Sort control (matches the provided guideline).
const SORTS: SortDef[] = [
  { key: "category-asc", label: "Category A–Z", dir: "up" },
  { key: "category-desc", label: "Category Z–A", dir: "down" },
  { key: "amount-desc", label: "High → Low", dir: "down" },
  { key: "amount-asc", label: "Low → High", dir: "up" },
  { key: "date-desc", label: "Newest", dir: "down" },
  { key: "date-asc", label: "Oldest", dir: "up" },
];
const DEFAULT_SORT = 4; // "Newest"

const FILTER_FIELDS: { key: string; label: string }[] = [
  { key: "category", label: "Category" },
  { key: "month", label: "Month" },
  { key: "year", label: "Year" },
];

type FormState = {
  type: "income" | "expense";
  amount: string;
  categoryId: string;
  bucketId: string;
  description: string;
  date: string;
};

const emptyForm = (): FormState => ({
  type: "expense",
  amount: "",
  categoryId: "",
  bucketId: "",
  description: "",
  date: new Date().toISOString().slice(0, 10),
});

export default function TransactionsClient() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("all");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [editId, setEditId] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [copyNote, setCopyNote] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [sortIndex, setSortIndex] = useState<number>(DEFAULT_SORT);
  const [activeFilters, setActiveFilters] = useState<string[]>([]);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setUserId(user?.id ?? null);
    const [{ data: txns }, { data: accs }, { data: cats }] = await Promise.all([
      supabase.from("transactions").select("*").order("date", { ascending: false }),
      supabase.from("accounts").select("*").order("created_at", { ascending: true }),
      supabase.from("categories").select("*").order("name"),
    ]);
    setTransactions((txns ?? []) as Transaction[]);
    setAccounts((accs ?? []) as Account[]);
    setCategories((cats ?? []) as Category[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    setBuckets(getBuckets());
  }, [load]);

  // Pre-apply month/year filters when linked in via query params
  // (e.g. the dashboard's monthly card → "View all" for that timespan).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const m = params.get("month");
    const y = params.get("year");
    const added: string[] = [];
    if (m !== null && m !== "") { setMonthFilter(m); added.push("month"); }
    if (y !== null && y !== "") { setYearFilter(y); added.push("year"); }
    if (added.length) setActiveFilters((f) => Array.from(new Set([...f, ...added])));
  }, []);

  const firstAccount = accounts[0];
  const catMap = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, c])), [categories]);
  const bucketMap = useMemo(() => Object.fromEntries(buckets.map((b) => [b.id, b])), [buckets]);

  const years = useMemo(() => {
    const set = new Set<number>();
    transactions.forEach((t) => set.add(new Date(t.date).getFullYear()));
    return Array.from(set).sort((a, b) => b - a);
  }, [transactions]);

  const filtered = useMemo(() => {
    let list = tab === "all" ? transactions : transactions.filter((t) => t.type === tab);
    if (categoryFilter !== "all") list = list.filter((t) => (t.category_id ?? "") === categoryFilter);
    if (monthFilter !== "all") list = list.filter((t) => new Date(t.date).getMonth() === Number(monthFilter));
    if (yearFilter !== "all") list = list.filter((t) => new Date(t.date).getFullYear() === Number(yearFilter));

    const sorted = [...list];
    const sortKey = SORTS[sortIndex].key;
    if (sortKey === "category-asc" || sortKey === "category-desc") {
      const asc = sortKey === "category-asc";
      sorted.sort((a, b) => {
        const na = catMap[a.category_id]?.name ?? "";
        const nb = catMap[b.category_id]?.name ?? "";
        if (!na && !nb) return 0;
        if (!na) return 1;   // uncategorised sorts last
        if (!nb) return -1;
        return asc ? na.localeCompare(nb) : nb.localeCompare(na);
      });
    } else if (sortKey === "amount-desc") {
      sorted.sort((a, b) => b.amount - a.amount);
    } else if (sortKey === "amount-asc") {
      sorted.sort((a, b) => a.amount - b.amount);
    } else if (sortKey === "date-asc") {
      sorted.sort((a, b) => a.date.localeCompare(b.date));
    } else {
      sorted.sort((a, b) => b.date.localeCompare(a.date)); // date-desc / newest
    }
    return sorted;
  }, [transactions, tab, categoryFilter, monthFilter, yearFilter, sortIndex, catMap]);

  // Summary total reflects the active filters for the current tab.
  const filteredTotal = useMemo(() => filtered.reduce((s, t) => s + t.amount, 0), [filtered]);

  const openNew = () => {
    setForm(emptyForm());
    setEditId(null);
    setCopyNote(false);
    setError("");
    setShowForm(true);
  };

  const openEdit = (t: Transaction) => {
    setForm({
      type: t.type === "income" ? "income" : "expense",
      amount: String(t.amount),
      categoryId: t.category_id ?? "",
      bucketId: (t as any).bucket_id ?? "",
      description: t.description ?? "",
      date: t.date,
    });
    setEditId(t.id);
    setCopyNote(false);
    setError("");
    setShowForm(true);
  };

  const openCopy = (t: Transaction) => {
    setForm({
      type: t.type === "income" ? "income" : "expense",
      amount: String(t.amount),
      categoryId: t.category_id ?? "",
      bucketId: (t as any).bucket_id ?? "",
      description: t.description ?? "",
      date: new Date().toISOString().slice(0, 10),
    });
    setEditId(null);
    setCopyNote(true);
    setError("");
    setShowForm(true);
  };

  const handleSave = async () => {
    const amount = parseFloat(form.amount);
    if (isNaN(amount) || amount <= 0) { setError("Enter a valid amount."); return; }
    if (!form.date) { setError("Date is required."); return; }
    setError("");
    setSaving(true);
    const payload = {
      type: form.type,
      amount,
      category_id: form.categoryId || null,
      bucket_id: form.type === "expense" ? (form.bucketId || null) : null,
      description: form.description.trim() || "",
      date: form.date,
    };
    const result = editId
      ? await supabase.from("transactions").update(payload).eq("id", editId)
      : await supabase.from("transactions").insert({ ...payload, account_id: firstAccount?.id ?? null, user_id: userId });
    setSaving(false);
    if (result.error) { setError(result.error.message); return; }
    setShowForm(false);
    setEditId(null);
    load();
  };

  const handleDelete = async (id: string) => {
    setMenuOpenId(null);
    await supabase.from("transactions").delete().eq("id", id);
    load();
  };

  const expenseCats = categories.filter((c) => c.type === "expense" || c.type === "other" || !c.type);
  const incomeCats = categories.filter((c) => c.type === "income");
  const visibleCats = form.type === "income" ? incomeCats : expenseCats;

  // Filter/sort control helpers
  const filterCats = tab === "income" ? incomeCats : tab === "expense" ? expenseCats : categories;
  const filtersApplied = categoryFilter !== "all" || monthFilter !== "all" || yearFilter !== "all";
  const cycleSort = () => setSortIndex((i) => (i + 1) % SORTS.length);
  const addFilter = (key: string) => { setActiveFilters((f) => (f.includes(key) ? f : [...f, key])); setFilterMenuOpen(false); };
  const clearFilters = () => { setActiveFilters([]); setCategoryFilter("all"); setMonthFilter("all"); setYearFilter("all"); setFilterMenuOpen(false); };
  const selCls = "bg-[#0e0f17] border border-border rounded-full px-3.5 py-2 text-xs font-semibold text-text focus:outline-none focus:border-accent";

  const inputCls = "w-full bg-[#0e0f17] border border-border rounded-[16px] px-4 py-3.5 text-[15px] font-semibold text-text focus:outline-none focus:border-accent";
  const labelCls = "block text-xs font-semibold text-secondary mb-2";

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-[28px] font-extrabold text-text uppercase tracking-tight">Activity</h1>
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

      {/* Tabs */}
      <div className="flex gap-1 bg-card border border-border rounded-full p-1 mb-4">
        {(["all", "income", "expense"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => { setTab(t); setCategoryFilter("all"); }}
            className={`flex-1 py-2.5 rounded-full text-[13px] font-bold transition-colors capitalize ${
              tab === t ? "bg-accent text-white" : "text-secondary hover:text-text"
            }`}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* Summary row */}
      {!loading && tab !== "all" && (
        <div className="bg-card border border-border rounded-[22px] px-5 py-4 mb-4">
          <p className="text-subtle text-[11px] font-semibold uppercase tracking-wider">{tab === "income" ? "Total income" : "Total expense"}</p>
          <p className={`text-[28px] font-extrabold mt-1 tabular-nums tracking-tight ${tab === "income" ? "text-income" : "text-expense"}`}>
            {fmt(filteredTotal)}
          </p>
        </div>
      )}

      {/* Filter & sort controls */}
      {!loading && transactions.length > 0 && (
        <div className="mb-4">
          {/* Top row: Filter hard-left, Sort hard-right */}
          <div className="flex items-center justify-between">
            {/* Filter — opens a floating menu attached to the button */}
            <div className="relative">
              <button
                onClick={() => setFilterMenuOpen((v) => !v)}
                className={`flex items-center gap-2 border rounded-full px-3.5 py-2 text-xs font-bold transition-colors ${filterMenuOpen ? "bg-card2 border-border text-text" : "bg-card border-border text-text hover:bg-card2"}`}
              >
                <svg className="w-4 h-4 text-nav" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 5h18l-7 8v6l-4-2v-4z" />
                </svg>
                Filter
              </button>
              {filterMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setFilterMenuOpen(false)} />
                  <div className="absolute top-full left-0 mt-2 z-20 bg-card border border-border rounded-[16px] shadow-xl overflow-hidden min-w-[150px] py-1">
                    {FILTER_FIELDS.filter((o) => !activeFilters.includes(o.key)).map((o) => (
                      <button
                        key={o.key}
                        onClick={() => addFilter(o.key)}
                        className="w-full text-left px-4 py-2.5 text-sm font-semibold text-text hover:bg-card2 transition-colors"
                      >
                        {o.label}
                      </button>
                    ))}
                    {activeFilters.length === FILTER_FIELDS.length && (
                      <p className="px-4 py-2.5 text-xs text-subtle">All filters added</p>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Sort — single control, tap to cycle */}
            <button
              onClick={cycleSort}
              className="flex items-center gap-2 bg-card border border-border rounded-full px-3.5 py-2 text-xs font-bold text-text hover:bg-card2 transition-colors"
              aria-label={`Sort: ${SORTS[sortIndex].label}. Tap to change`}
            >
              <svg className="w-4 h-4 text-nav" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7h9M4 12h6M4 17h3" />
                <path d={SORTS[sortIndex].dir === "down" ? "M17 5v13m0 0l3-3m-3 3l-3-3" : "M17 19V6m0 0l3 3m-3-3l-3 3"} />
              </svg>
              <span>{SORTS[sortIndex].label}</span>
            </button>
          </div>

          {/* Underneath: the added filter dropdowns + clear */}
          {activeFilters.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 mt-2">
              {activeFilters.includes("category") && (
                <select className={selCls} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter by category">
                  <option value="all">All categories</option>
                  {filterCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
              {activeFilters.includes("month") && (
                <select className={selCls} value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} aria-label="Filter by month">
                  <option value="all">All months</option>
                  {MONTHS.map((m, i) => <option key={i} value={i}>{m}</option>)}
                </select>
              )}
              {activeFilters.includes("year") && (
                <select className={selCls} value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} aria-label="Filter by year">
                  <option value="all">All years</option>
                  {years.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              )}
              {/* Clear — resets the list and removes the added dropdowns */}
              <button
                onClick={clearFilters}
                aria-label="Clear filters"
                title="Clear filters"
                className="w-8 h-8 rounded-full bg-card2 flex items-center justify-center text-secondary hover:text-text transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Transaction list */}
      {loading ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="bg-card border border-border rounded-[22px] h-16 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-card border border-border rounded-[22px] p-10 text-center">
          {filtersApplied ? (
            <>
              <p className="text-subtle text-sm">No transactions match these filters</p>
              <button onClick={clearFilters} className="mt-3 text-nav text-sm font-bold hover:underline">Clear filters</button>
            </>
          ) : (
            <>
              <p className="text-subtle text-sm">No {tab === "all" ? "" : tab} transactions yet</p>
              <button onClick={openNew} className="mt-3 text-nav text-sm font-bold hover:underline">Add one</button>
            </>
          )}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-[22px] px-4 py-2">
          <ul>
            {filtered.map((t) => {
              const cat = catMap[t.category_id];
              const color = cat ? getCategoryColor(cat.id) : "#6366f1";
              const tint = color + "28";
              const isIncome = t.type === "income";
              const assignedBucket = (t as any).bucket_id ? bucketMap[(t as any).bucket_id] : null;
              return (
                <li key={t.id} className="flex items-center justify-between py-3.5 border-b border-border last:border-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-[13px] shrink-0 flex items-center justify-center" style={{ backgroundColor: tint }}>
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-text text-[15px] font-bold truncate">
                        {t.description || (isIncome ? "Income" : "Expense")}
                      </p>
                      <p className="text-subtle text-xs mt-0.5">
                        {fmtShortDate(t.date)}
                        {cat ? ` · ${cat.name}` : ""}
                        {assignedBucket && <span className="ml-1.5 text-subtle">{assignedBucket.name}</span>}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className={`text-[15px] font-extrabold tabular-nums mr-1 ${isIncome ? "text-income" : "text-expense"}`}>
                      {isIncome ? "+" : "-"}{fmt(t.amount)}
                    </span>
                    <div className="relative">
                      <button
                        onClick={() => setMenuOpenId(menuOpenId === t.id ? null : t.id)}
                        className="w-8 h-8 rounded-full bg-card2 flex items-center justify-center text-subtle hover:text-text transition-colors"
                        aria-label="More actions"
                      >
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                          <circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" />
                        </svg>
                      </button>
                      {menuOpenId === t.id && (
                        <>
                          <div className="fixed inset-0 z-20" onClick={() => setMenuOpenId(null)} />
                          <div className="absolute right-0 top-full mt-1 z-30 bg-card border border-border rounded-[14px] shadow-xl overflow-hidden min-w-[140px] py-1">
                            <button onClick={() => { openEdit(t); setMenuOpenId(null); }} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-text hover:bg-card2 transition-colors">
                              <svg className="w-4 h-4 text-subtle" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                              </svg>
                              Edit
                            </button>
                            <button onClick={() => { openCopy(t); setMenuOpenId(null); }} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-text hover:bg-card2 transition-colors">
                              <svg className="w-4 h-4 text-subtle" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                              </svg>
                              Copy
                            </button>
                            <button onClick={() => { setMenuOpenId(null); setDeleteId(t.id); }} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-expense hover:bg-card2 transition-colors">
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                              Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Add / Edit / Copy Transaction Modal */}
      {showForm && (
        <Modal title={editId ? "Edit transaction" : copyNote ? "Copy transaction" : "Add transaction"} onClose={() => { setShowForm(false); setEditId(null); }}>
          <div className="flex gap-1 bg-[#0e0f17] rounded-full p-1 mb-5">
            <button onClick={() => setForm({ ...form, type: "expense", categoryId: "", bucketId: "" })}
              className={`flex-1 py-3 rounded-full text-sm font-bold transition-colors ${form.type === "expense" ? "bg-[#ef4444] text-white" : "text-secondary hover:text-text"}`}>
              Expense
            </button>
            <button onClick={() => setForm({ ...form, type: "income", categoryId: "", bucketId: "" })}
              className={`flex-1 py-3 rounded-full text-sm font-bold transition-colors ${form.type === "income" ? "bg-income text-white" : "text-secondary hover:text-text"}`}>
              Income
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <label className={labelCls}>Amount</label>
              <div className="flex items-center gap-1.5 px-4 py-4 rounded-[16px] bg-[#0e0f17] border-[1.5px] border-accent">
                <span className="text-[22px] font-bold text-dim">$</span>
                <input type="number" step="0.01" min="0" autoFocus value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="flex-1 bg-transparent text-[22px] font-bold text-text placeholder-dim focus:outline-none tabular-nums" />
              </div>
            </div>
            <div>
              <label className={labelCls}>Category</label>
              <select value={form.categoryId} onChange={(e) => {
                const categoryId = e.target.value;
                const b = bucketForCategory(categoryId, buckets);
                setForm({ ...form, categoryId, ...(b ? { bucketId: b.id } : {}) });
              }} className={inputCls}>
                <option value="">No category</option>
                {(visibleCats.length > 0 ? visibleCats : categories).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            {form.type === "expense" && buckets.length > 0 && (
              <div>
                <label className={labelCls}>Bucket <span className="text-dim font-normal">(optional)</span></label>
                <select value={form.bucketId} onChange={(e) => setForm({ ...form, bucketId: e.target.value })} className={inputCls}>
                  <option value="">No bucket</option>
                  {buckets.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className={labelCls}>Description</label>
              <input type="text" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="e.g. Coffee, Salary"
                className={inputCls + " placeholder-dim"} />
            </div>
            <div>
              <label className={labelCls}>Date</label>
              <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
            </div>
            {copyNote && <p className="text-xs text-subtle italic">Copied from a previous transaction</p>}
            {error && <p className="text-sm text-expense">{error}</p>}
            <button onClick={handleSave} disabled={saving}
              className="w-full py-4 bg-accent text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity disabled:opacity-50">
              {saving ? "Saving..." : editId ? "Save changes" : "Save transaction"}
            </button>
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
