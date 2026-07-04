"use client";

import { useEffect, useState, useCallback } from "react";
import { supabase, type Account, type Transaction, type Category } from "@/lib/supabase";
import { calcOffsetBalance, getAccountMeta, getBaseline, setBaseline, calcAnnualSaving, calcLoanState, ensurePrincipalAsOf } from "@/lib/calculations";
import { getCategoriesForLoan, getLoanLinks, ensureDefaultLoanLinks } from "@/lib/loanLinks";
import { getCategoryColor } from "@/lib/categoryColors";
import { getRecurring, addRecurring, updateRecurring, advanceNextDate, daysOverdue, isInReminderWindow, type RecurringTemplate, type Frequency } from "@/lib/recurring";
import { getBuckets, calcBucketSpend, bucketForCategory, type Bucket } from "@/lib/buckets";
import Link from "next/link";
import Modal from "@/components/Modal";

const fmt = (n: number) =>
  new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: 2 }).format(n);

function fmtShortDate(s: string) {
  return new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

function daysBetween(a: string, b: string) {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
}

type TxnForm = { type: "income" | "expense"; amount: string; categoryId: string; bucketId: string; description: string; date: string; };
const emptyTxnForm = (): TxnForm => ({ type: "expense", amount: "", categoryId: "", bucketId: "", description: "", date: new Date().toISOString().slice(0, 10) });

type RecurringForm = { type: "income" | "expense"; name: string; amount: string; frequency: string; categoryId: string; nextDate: string; reminderDays: string; };
const emptyRecurringForm = (): RecurringForm => ({ type: "expense", name: "", amount: "", frequency: "monthly", categoryId: "", nextDate: new Date().toISOString().slice(0, 10), reminderDays: "3" });

export default function DashboardClient() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [showUpdateBalance, setShowUpdateBalance] = useState(false);
  const [balanceInput, setBalanceInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  // Accordion state — both cards start collapsed
  const [offsetOpen, setOffsetOpen] = useState(false);
  const [monthOpen, setMonthOpen] = useState(false);

  // Pending recurring
  const [recurringTemplates, setRecurringTemplates] = useState<RecurringTemplate[]>([]);
  const [actingId, setActingId] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Quick-add transaction
  const [showTxnForm, setShowTxnForm] = useState(false);
  const [txnForm, setTxnForm] = useState<TxnForm>(emptyTxnForm());
  const [txnError, setTxnError] = useState("");
  const [txnSaving, setTxnSaving] = useState(false);

  // Buckets
  const [buckets, setBuckets] = useState<Bucket[]>([]);

  // Quick-add recurring
  const [showRecurringForm, setShowRecurringForm] = useState(false);
  const [recurringForm, setRecurringForm] = useState<RecurringForm>(emptyRecurringForm());
  const [recurringError, setRecurringError] = useState("");

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setUserId(user?.id ?? null);
    const [{ data: accs }, { data: txns }, { data: cats }] = await Promise.all([
      supabase.from("accounts").select("*").order("created_at", { ascending: true }),
      supabase.from("transactions").select("*").order("date", { ascending: false }),
      supabase.from("categories").select("*"),
    ]);
    const a = (accs ?? []) as Account[];
    const t = (txns ?? []) as Transaction[];
    const c = (cats ?? []) as Category[];
    ensureDefaultLoanLinks(c, a);
    setAccounts(a);
    setTransactions(t);
    setCategories(c);
    setAccount(a[0] ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    setRecurringTemplates(getRecurring());
    setBuckets(getBuckets());
  }, [load]);

  const accountTxns = account
    ? transactions.filter((t) => t.account_id === account.id || !t.account_id)
    : transactions;

  const accountMeta0 = account ? getAccountMeta(account.id) : null;
  const initialOffset = accountMeta0 ? accountMeta0.initialOffset : 0;
  const offsetBalance = calcOffsetBalance(accountTxns, initialOffset);
  const loan = account
    ? calcLoanState({
        startingBalance: account.balance,
        asOf: ensurePrincipalAsOf(account.id),
        annualRatePct: accountMeta0 ? parseFloat(accountMeta0.interestRate) || 0 : 0,
        transactions: accountTxns,
        initialOffset,
        linkedCatIds: account ? new Set(getCategoriesForLoan(account.id, getLoanLinks())) : new Set<string>(),
      })
    : null;
  const loanBalance = loan ? loan.owed : account?.balance ?? 0;
  // "Saved since baseline" tracks liquid money at call (the offset balance),
  // not net-of-loan wealth — a repayment moves cash out of offset to pay down
  // the loan, so it should read as a real decrease here, same as any expense.
  const netValue = offsetBalance;

  const baseline = account ? getBaseline(account.id) : null;
  const baselineChange = baseline ? netValue - baseline.netValue : null;
  const baselineDays = baseline ? daysBetween(baseline.date, new Date().toISOString().slice(0, 10)) : null;

  // Monthly summary
  const now = new Date();
  const monthTxns = accountTxns.filter((t) => {
    const d = new Date(t.date);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  const monthIncome = monthTxns.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const monthExpenses = monthTxns.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
  const monthNet = monthIncome - monthExpenses;

  const monthLabel = now.toLocaleDateString("en-AU", { month: "long", year: "numeric" });


  const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const recentTxns = accountTxns.slice(0, 5);
  const pendingRecurring = recurringTemplates.filter((t) => daysOverdue(t.nextDate) > 0 || isInReminderWindow(t));

  const meta = account ? getAccountMeta(account.id) : null;
  const interestRate = meta ? parseFloat(meta.interestRate) : NaN;
  const annualSaving = !isNaN(interestRate) && interestRate > 0
    ? calcAnnualSaving(offsetBalance, interestRate) : null;

  const refreshRecurring = () => setRecurringTemplates(getRecurring());

  const handleConfirmRecurring = async (t: RecurringTemplate) => {
    setActingId(t.id);
    setConfirmError(null);
    const { error: err } = await supabase.from("transactions").insert({
      type: t.type,
      amount: t.amount,
      category_id: t.categoryId || null,
      description: t.name,
      date: new Date().toISOString().slice(0, 10),
      account_id: account?.id ?? null,
      user_id: userId,
    });
    if (err) {
      setConfirmError(err.message);
      setActingId(null);
      return;
    }
    // Only advance the date after a successful insert
    updateRecurring(t.id, { nextDate: advanceNextDate(t) });
    setActingId(null);
    refreshRecurring();
    load();
  };

  const handleSkipRecurring = (t: RecurringTemplate) => {
    updateRecurring(t.id, { nextDate: advanceNextDate(t) });
    refreshRecurring();
  };

  const handleAddTxn = async () => {
    const amount = parseFloat(txnForm.amount);
    if (isNaN(amount) || amount <= 0) { setTxnError("Enter a valid amount."); return; }
    setTxnError("");
    setTxnSaving(true);
    await supabase.from("transactions").insert({
      type: txnForm.type,
      amount,
      category_id: txnForm.categoryId || null,
      bucket_id: txnForm.type === "expense" ? (txnForm.bucketId || null) : null,
      description: txnForm.description.trim() || "",
      date: txnForm.date,
      account_id: account?.id ?? null,
      user_id: userId,
    });
    setTxnSaving(false);
    setShowTxnForm(false);
    setTxnForm(emptyTxnForm());
    load();
  };

  const handleAddRecurring = () => {
    const amount = parseFloat(recurringForm.amount);
    if (!recurringForm.name.trim()) { setRecurringError("Name is required."); return; }
    if (isNaN(amount) || amount <= 0) { setRecurringError("Enter a valid amount."); return; }
    setRecurringError("");
    addRecurring({ name: recurringForm.name.trim(), type: recurringForm.type, amount, categoryId: recurringForm.categoryId, frequency: recurringForm.frequency as Frequency, nextDate: recurringForm.nextDate, reminderDays: parseInt(recurringForm.reminderDays) || 3 });
    setShowRecurringForm(false);
    setRecurringForm(emptyRecurringForm());
  };

  const handleSetBaseline = () => {
    if (!account) return;
    setBaseline(account.id, { date: new Date().toISOString().slice(0, 10), netValue });
    load();
  };

  const handleUpdateBalance = async () => {
    if (!account) return;
    setSaving(true);
    const target = parseFloat(balanceInput);
    if (!isNaN(target)) {
      const diff = target - offsetBalance;
      if (diff !== 0) {
        await supabase.from("transactions").insert({
          account_id: account.id,
          type: diff > 0 ? "income" : "expense",
          amount: Math.abs(diff),
          date: new Date().toISOString().slice(0, 10),
          description: "Balance adjustment",
          user_id: userId,
        });
      }
    }
    setSaving(false);
    setShowUpdateBalance(false);
    setBalanceInput("");
    load();
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="bg-card rounded-[22px] h-32 animate-pulse border border-border" />
        ))}
      </div>
    );
  }

  if (!account) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <div className="w-16 h-16 bg-card2 rounded-[18px] flex items-center justify-center mx-auto mb-4">
          <svg className="w-8 h-8 text-subtle" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
          </svg>
        </div>
        <p className="text-lg font-extrabold text-text">No mortgage set up yet</p>
        <p className="text-sm text-muted mt-1">Add your mortgage to start tracking your offset</p>
        <Link href="/accounts" className="mt-5 inline-block px-6 py-3 bg-accent text-white rounded-full text-sm font-bold hover:opacity-90 transition-opacity">
          Set Up Mortgage
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">

      {/* Saved Since Baseline — hero */}
      <div className="rounded-[28px] p-6 relative overflow-hidden" style={{ background: "linear-gradient(135deg,#6366f1 0%,#8b5cf6 55%,#a855f7 100%)" }}>
        <div className="absolute right-[-30px] top-[-30px] w-36 h-36 rounded-full bg-white/10 pointer-events-none" />
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-white/80 uppercase tracking-widest">Saved since baseline</p>
            {(() => {
              const saved = baselineChange ?? 0;
              return (
                <>
                  <p className="text-[44px] font-extrabold text-white mt-1.5 leading-none tracking-tight tabular-nums">
                    {saved >= 0 ? "+" : ""}{fmt(saved)}
                  </p>
                  {baseline ? (
                    <p className="text-white/70 text-xs font-medium mt-2">
                      Since {fmtShortDate(baseline.date)}
                      {baselineDays !== null && ` · ${baselineDays === 0 ? "today" : `${baselineDays}d ago`}`}
                    </p>
                  ) : (
                    <p className="text-white/70 text-xs font-medium mt-2">Set a baseline to track progress</p>
                  )}
                </>
              );
            })()}
          </div>
          <div className="w-9 h-9 rounded-[12px] bg-white/15 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d={(baselineChange ?? 0) >= 0 ? "M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" : "M13 17h8m0 0V9m0 8l-8-8-4 4-6-6"} />
            </svg>
          </div>
        </div>
        {!baseline && (
          <button
            onClick={handleSetBaseline}
            className="mt-4 px-5 py-2.5 bg-white/90 hover:bg-white text-[#5b3fd6] text-sm font-bold rounded-full transition-colors"
          >
            Set baseline
          </button>
        )}
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => { setTxnForm(emptyTxnForm()); setTxnError(""); setShowTxnForm(true); }}
          className="flex items-center justify-center gap-2 bg-card border border-border rounded-[18px] px-4 py-4 text-sm font-bold text-text hover:bg-card2 transition-colors"
        >
          <svg className="w-4 h-4 text-nav" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Add transaction
        </button>
        <button
          onClick={() => { setRecurringForm(emptyRecurringForm()); setRecurringError(""); setShowRecurringForm(true); }}
          className="flex items-center justify-center gap-2 bg-card border border-border rounded-[18px] px-4 py-4 text-sm font-bold text-text hover:bg-card2 transition-colors"
        >
          <svg className="w-4 h-4 text-nav" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          Add recurring
        </button>
      </div>

      {/* Pending Recurring */}
      {pendingRecurring.length > 0 && (
        <div className="bg-card border border-border rounded-[22px] overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-4 pb-2">
            <p className="text-text font-extrabold text-sm uppercase tracking-wide">Due transactions</p>
            <span className="text-xs text-subtle">{pendingRecurring.length} pending</span>
          </div>
          {confirmError && (
            <p className="text-xs text-expense px-5 pb-2">{confirmError}</p>
          )}
          <ul className="divide-y divide-border">
            {pendingRecurring.map((t) => {
              const overdue = daysOverdue(t.nextDate);
              const cat = catMap[t.categoryId];
              const color = cat ? getCategoryColor(cat.id) : t.type === "income" ? "#34d399" : "#f97316";
              const tint = color + "28";
              const isActing = actingId === t.id;
              return (
                <li key={t.id} className="flex items-center justify-between px-5 py-3.5 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-[13px] shrink-0 flex items-center justify-center" style={{ backgroundColor: tint }}>
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-text text-sm font-bold truncate">{t.name}</p>
                      <p className="text-subtle text-xs mt-0.5">
                        <span className={t.type === "income" ? "text-income" : "text-expense"}>
                          {t.type === "income" ? "+" : "-"}{fmt(t.amount)}
                        </span>
                        <span className="mx-1.5">·</span>
                        <span className="capitalize">{t.frequency}</span>
                        {overdue > 0 && (
                          <span className="text-orange-400 ml-1.5">{overdue}d overdue</span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleSkipRecurring(t)}
                      disabled={isActing}
                      className="px-3 py-1.5 text-xs font-bold text-secondary hover:text-text border border-border rounded-full transition-colors disabled:opacity-40"
                    >
                      Skip
                    </button>
                    <button
                      onClick={() => handleConfirmRecurring(t)}
                      disabled={isActing}
                      className="px-3 py-1.5 text-xs font-bold bg-accent text-white rounded-full hover:opacity-90 transition-opacity disabled:opacity-40"
                    >
                      {isActing ? "..." : "Confirm"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Offset Balance — secondary (accordion) */}
      <div className="bg-card border border-border rounded-[22px] p-5">
        <button onClick={() => setOffsetOpen((v) => !v)} className="w-full flex items-start justify-between text-left" aria-expanded={offsetOpen}>
          <div>
            <p className="text-subtle text-[12.5px] font-medium">Offset balance</p>
            <p className="text-[30px] font-extrabold text-text mt-1 tracking-tight tabular-nums">{fmt(offsetBalance)}</p>
            {annualSaving !== null && (
              <p className="text-subtle text-xs mt-1">Saving {fmt(annualSaving / 12)}/mo in interest</p>
            )}
          </div>
          <svg className={`w-5 h-5 text-subtle shrink-0 mt-1 transition-transform ${offsetOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {offsetOpen && (
          <>
            <div className="mt-4 flex items-center gap-4 text-xs text-subtle flex-wrap">
              <span>Loan <b className="text-secondary font-bold">{fmt(loanBalance)}</b></span>
              <span>Effective <b className="text-income font-bold">{fmt(Math.max(0, loanBalance - offsetBalance))}</b></span>
              {loan && loan.monthlyInterest > 0 && (
                <span>Interest <b className="text-expense font-bold">{fmt(loan.monthlyInterest)}/mo</b></span>
              )}
            </div>
            <button
              onClick={() => { setBalanceInput(offsetBalance.toFixed(2)); setShowUpdateBalance(true); }}
              className="mt-4 px-4 py-2 bg-card2 hover:bg-border text-secondary text-xs font-bold rounded-full transition-colors"
            >
              Update balance
            </button>
          </>
        )}
      </div>

      {/* Monthly Summary (accordion) */}
      <div className="bg-card border border-border rounded-[22px] p-5">
        <button onClick={() => setMonthOpen((v) => !v)} className="w-full flex items-center justify-between text-left" aria-expanded={monthOpen}>
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 text-nav" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <rect x="3" y="4" width="18" height="18" rx="3" /><path d="M3 9h18M8 2v4M16 2v4" />
            </svg>
            <span className="text-text font-extrabold text-[16px] tracking-tight">{monthLabel}</span>
          </div>
          <div className="flex items-center gap-3">
            {!monthOpen && (
              <span className={`font-extrabold text-[16px] tabular-nums ${monthNet >= 0 ? "text-text" : "text-expense"}`}>
                {monthNet >= 0 ? "+" : ""}{fmt(monthNet)}
              </span>
            )}
            <svg className={`w-5 h-5 text-subtle shrink-0 transition-transform ${monthOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </button>
        {monthOpen && (
          <div className="mt-4">
            <div>
              <p className="text-subtle text-[11px] font-semibold uppercase tracking-wider">Net</p>
              <p className={`font-extrabold text-[16px] mt-1 tabular-nums ${monthNet >= 0 ? "text-text" : "text-expense"}`}>
                {monthNet >= 0 ? "+" : ""}{fmt(monthNet)}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-x-12 gap-y-4 mt-4">
              <div>
                <p className="text-subtle text-[11px] font-semibold uppercase tracking-wider">Income</p>
                <p className="text-income font-extrabold text-[15px] mt-1 tabular-nums">{fmt(monthIncome)}</p>
              </div>
              <div>
                <p className="text-subtle text-[11px] font-semibold uppercase tracking-wider">Expenses</p>
                <p className="text-expense font-extrabold text-[15px] mt-1 tabular-nums">{fmt(monthExpenses)}</p>
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <Link href={`/transactions?month=${now.getMonth()}&year=${now.getFullYear()}`} className="text-xs text-nav font-bold hover:opacity-80">
                View all
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Budget Buckets */}
      {buckets.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <p className="text-text font-extrabold text-sm uppercase tracking-wide">Buckets</p>
            <Link href="/buckets" className="text-xs text-nav font-bold hover:opacity-80">Manage</Link>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {buckets.map((bucket) => {
              const spent = calcBucketSpend(bucket, transactions, now.getFullYear(), now.getMonth());
              const pct = bucket.amount > 0 ? Math.min(100, (spent / bucket.amount) * 100) : 0;
              const over = spent > bucket.amount;
              return (
                <Link key={bucket.id} href="/buckets" className="bg-card border border-border rounded-[22px] p-4 hover:bg-card2 transition-colors block">
                  <div className="flex items-center gap-2.5 mb-3">
                    <div className="w-9 h-9 rounded-[12px] shrink-0 flex items-center justify-center" style={{ backgroundColor: bucket.color + "28" }}>
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: bucket.color }} />
                    </div>
                    <p className="text-text text-sm font-extrabold truncate">{bucket.name}</p>
                  </div>
                  <p className={`text-lg font-extrabold tabular-nums ${over ? "text-expense" : "text-text"}`}>
                    {fmt(spent)}
                  </p>
                  <p className="text-subtle text-xs mt-0.5">of {fmt(bucket.amount)}</p>
                  <div className="mt-3 h-2 bg-card2 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: over ? "#f87171" : bucket.color }}
                    />
                  </div>
                  <p className={`text-xs mt-1.5 font-semibold ${over ? "text-expense" : "text-subtle"}`}>
                    {pct.toFixed(0)}% used
                  </p>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent Transactions */}
      <div className="bg-card border border-border rounded-[22px]">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <p className="text-text font-extrabold text-[16px] tracking-tight">Transactions</p>
          <Link href="/transactions" className="text-[12.5px] text-nav font-bold hover:opacity-80">See all</Link>
        </div>
        {recentTxns.length === 0 ? (
          <div className="px-5 pb-5 text-center">
            <p className="text-subtle text-sm py-6">No transactions yet</p>
            <Link href="/transactions" className="text-xs text-nav font-bold hover:underline">Add your first transaction</Link>
          </div>
        ) : (
          <ul className="px-4 pb-2">
            {recentTxns.map((t) => {
              const cat = catMap[t.category_id];
              const color = cat ? getCategoryColor(cat.id) : "#6366f1";
              const tint = color + "28";
              const isIncome = t.type === "income";
              return (
                <li key={t.id} className="flex items-center justify-between py-3 border-b border-border last:border-0">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-[13px] shrink-0 flex items-center justify-center" style={{ backgroundColor: tint }}>
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                    </div>
                    <div>
                      <p className="text-text text-[15px] font-bold">{t.description || (isIncome ? "Income" : "Expense")}</p>
                      <p className="text-subtle text-xs mt-0.5">
                        {fmtShortDate(t.date)}{cat ? ` · ${cat.name}` : ""}
                      </p>
                    </div>
                  </div>
                  <span className={`text-[15px] font-extrabold tabular-nums ${isIncome ? "text-income" : "text-expense"}`}>
                    {isIncome ? "+" : "-"}{fmt(t.amount)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Quick Add Transaction Modal */}
      {showTxnForm && (
        <Modal title="Add transaction" onClose={() => setShowTxnForm(false)}>
          <div className="flex gap-1 bg-[#0e0f17] rounded-full p-1 mb-5">
            {(["expense", "income"] as const).map((t) => (
              <button key={t} onClick={() => setTxnForm({ ...txnForm, type: t, categoryId: "", bucketId: "" })}
                className={`flex-1 py-3 rounded-full text-sm font-bold transition-colors capitalize ${txnForm.type === t ? (t === "expense" ? "bg-[#ef4444] text-white" : "bg-income text-white") : "text-secondary hover:text-text"}`}>
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
          <div className="space-y-4">
            <div>
              <p className="text-secondary text-xs font-semibold mb-2">Amount</p>
              <div className="flex items-center gap-1.5 px-4 py-4 rounded-[16px] bg-[#0e0f17] border-[1.5px] border-accent">
                <span className="text-[22px] font-bold text-dim">$</span>
                <input type="number" step="0.01" min="0" placeholder="0.00" autoFocus
                  value={txnForm.amount} onChange={(e) => setTxnForm({ ...txnForm, amount: e.target.value })}
                  className="flex-1 bg-transparent text-[22px] font-bold text-text placeholder-dim focus:outline-none tabular-nums" />
              </div>
            </div>
            <div>
              <p className="text-secondary text-xs font-semibold mb-2">Category</p>
              <select value={txnForm.categoryId} onChange={(e) => {
                const categoryId = e.target.value;
                const b = bucketForCategory(categoryId, buckets);
                setTxnForm({ ...txnForm, categoryId, ...(b ? { bucketId: b.id } : {}) });
              }}
                className="w-full bg-[#0e0f17] border border-border rounded-[16px] px-4 py-3.5 text-[15px] font-semibold text-text focus:outline-none focus:border-accent">
                <option value="">No category</option>
                {categories.filter((c) => txnForm.type === "income" ? c.type === "income" : c.type !== "income").map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            {txnForm.type === "expense" && buckets.length > 0 && (
              <div>
                <p className="text-secondary text-xs font-semibold mb-2">Bucket (optional)</p>
                <select value={txnForm.bucketId} onChange={(e) => setTxnForm({ ...txnForm, bucketId: e.target.value })}
                  className="w-full bg-[#0e0f17] border border-border rounded-[16px] px-4 py-3.5 text-[15px] font-semibold text-text focus:outline-none focus:border-accent">
                  <option value="">No bucket</option>
                  {buckets.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <p className="text-secondary text-xs font-semibold mb-2">Description</p>
              <input type="text" placeholder="e.g. Coffee, Salary"
                value={txnForm.description} onChange={(e) => setTxnForm({ ...txnForm, description: e.target.value })}
                className="w-full bg-[#0e0f17] border border-border rounded-[16px] px-4 py-3.5 text-[15px] font-medium text-text placeholder-dim focus:outline-none focus:border-accent" />
            </div>
            <div>
              <p className="text-secondary text-xs font-semibold mb-2">Date</p>
              <input type="date" value={txnForm.date} onChange={(e) => setTxnForm({ ...txnForm, date: e.target.value })}
                className="w-full bg-[#0e0f17] border border-border rounded-[16px] px-4 py-3.5 text-[15px] font-semibold text-text focus:outline-none focus:border-accent" />
            </div>
            {txnError && <p className="text-sm text-expense">{txnError}</p>}
            <button onClick={handleAddTxn} disabled={txnSaving}
              className="w-full py-4 bg-accent text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity disabled:opacity-50">
              {txnSaving ? "Saving..." : "Save transaction"}
            </button>
          </div>
        </Modal>
      )}

      {/* Quick Add Recurring Modal */}
      {showRecurringForm && (() => {
        const visibleCats = recurringForm.type === "income"
          ? categories.filter((c) => c.type === "income")
          : categories.filter((c) => c.type !== "income");
        const inputCls = "w-full bg-[#0e0f17] border border-border rounded-[16px] px-4 py-3.5 text-[15px] font-semibold text-text focus:outline-none focus:border-accent";
        const labelCls = "block text-xs font-semibold text-secondary mb-2";
        return (
          <Modal title="New recurring" onClose={() => setShowRecurringForm(false)}>
            <div className="flex gap-1 bg-[#0e0f17] rounded-full p-1 mb-5">
              <button onClick={() => setRecurringForm({ ...recurringForm, type: "expense", categoryId: "" })}
                className={`flex-1 py-3 rounded-full text-sm font-bold transition-colors ${recurringForm.type === "expense" ? "bg-[#ef4444] text-white" : "text-secondary hover:text-text"}`}>
                Expense
              </button>
              <button onClick={() => setRecurringForm({ ...recurringForm, type: "income", categoryId: "" })}
                className={`flex-1 py-3 rounded-full text-sm font-bold transition-colors ${recurringForm.type === "income" ? "bg-income text-white" : "text-secondary hover:text-text"}`}>
                Income
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className={labelCls}>Name</label>
                <input type="text" autoFocus placeholder="e.g. Salary, Mortgage repayment"
                  value={recurringForm.name} onChange={(e) => setRecurringForm({ ...recurringForm, name: e.target.value })}
                  className={inputCls + " placeholder-dim"} />
              </div>
              <div>
                <label className={labelCls}>Amount</label>
                <div className="flex items-center gap-1.5 px-4 py-4 rounded-[16px] bg-[#0e0f17] border border-border focus-within:border-accent">
                  <span className="text-[18px] font-bold text-dim">$</span>
                  <input type="number" step="0.01" min="0"
                    value={recurringForm.amount} onChange={(e) => setRecurringForm({ ...recurringForm, amount: e.target.value })}
                    className="flex-1 bg-transparent text-[18px] font-bold text-text focus:outline-none tabular-nums" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Frequency</label>
                  <select value={recurringForm.frequency} onChange={(e) => setRecurringForm({ ...recurringForm, frequency: e.target.value })} className={inputCls}>
                    {["daily","weekly","fortnightly","monthly","quarterly","yearly"].map((f) => (
                      <option key={f} value={f}>{f.charAt(0).toUpperCase() + f.slice(1)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Category</label>
                  <select value={recurringForm.categoryId} onChange={(e) => setRecurringForm({ ...recurringForm, categoryId: e.target.value })} className={inputCls}>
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
                  <input type="date" value={recurringForm.nextDate} onChange={(e) => setRecurringForm({ ...recurringForm, nextDate: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Remind (days before)</label>
                  <input type="number" min="0" max="30" value={recurringForm.reminderDays} onChange={(e) => setRecurringForm({ ...recurringForm, reminderDays: e.target.value })} className={inputCls} />
                </div>
              </div>
              {recurringError && <p className="text-sm text-expense">{recurringError}</p>}
              <button onClick={handleAddRecurring}
                className="w-full py-4 bg-accent text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity">
                Add recurring
              </button>
            </div>
          </Modal>
        );
      })()}

      {/* Update Balance Modal */}
      {showUpdateBalance && (
        <Modal title="Update offset balance" onClose={() => setShowUpdateBalance(false)}>
          <p className="text-muted text-sm font-medium mb-5 leading-relaxed">
            Enter the current balance shown in your offset account. We&apos;ll create an adjustment transaction for the difference.
          </p>
          <div className="mb-6">
            <p className="text-secondary text-xs font-semibold mb-2">Current balance</p>
            <div className="flex items-center gap-1.5 px-4 py-4 rounded-[16px] bg-[#0e0f17] border-[1.5px] border-accent">
              <span className="text-[24px] font-bold text-dim">$</span>
              <input
                type="number"
                step="0.01"
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
                className="flex-1 bg-transparent text-[24px] font-bold text-text focus:outline-none tabular-nums"
                autoFocus
              />
            </div>
          </div>
          <div className="flex gap-3">
            <button onClick={() => setShowUpdateBalance(false)} className="flex-1 px-4 py-4 bg-card2 rounded-full text-[15px] font-bold text-secondary hover:text-text transition-colors">
              Cancel
            </button>
            <button onClick={handleUpdateBalance} disabled={saving} className="flex-1 px-4 py-4 bg-accent text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity disabled:opacity-50">
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
