"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { supabase, type Account, type Transaction, type Category } from "@/lib/supabase";
import {
  calcOffsetBalance,
  calcAnnualSaving,
  calcLoanState,
  ensurePrincipalAsOf,
  getAccountMeta,
  setAccountMeta,
  removeAccountMeta,
  getBaseline,
  setBaseline,
  type AccountMeta,
} from "@/lib/calculations";
import { getLoanLinks, getCategoriesForLoan, ensureDefaultLoanLinks } from "@/lib/loanLinks";
import Modal from "@/components/Modal";

function fmt(n: number) {
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(n);
}

function fmtShortDate(s: string) {
  return new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

type AccountWithMeta = Account & {
  meta: AccountMeta;
  transactions: Transaction[];
  offsetBalance: number;
  effectiveLoan: number;
  currentPrincipal: number; // balance owing today (starting balance + accrued interest − repayments)
  interestAccrued: number;
  repaid: number;
  monthlyInterest: number;
};

function buildAccountWithMeta(account: Account, transactions: Transaction[]): AccountWithMeta {
  const txns = transactions.filter((t) => t.account_id === account.id);
  const meta = getAccountMeta(account.id);
  const offsetBalance = calcOffsetBalance(txns, meta.initialOffset);
  const loan = calcLoanState({
    startingBalance: account.balance,
    asOf: ensurePrincipalAsOf(account.id),
    annualRatePct: parseFloat(meta.interestRate) || 0,
    transactions: txns,
    initialOffset: meta.initialOffset,
    linkedCatIds: new Set(getCategoriesForLoan(account.id, getLoanLinks())),
  });
  return {
    ...account,
    meta,
    transactions: txns,
    offsetBalance,
    effectiveLoan: loan.effective,
    currentPrincipal: loan.owed,
    interestAccrued: loan.interestAccrued,
    repaid: loan.repaid,
    monthlyInterest: loan.monthlyInterest,
  };
}

function MetricRow({
  label,
  value,
  sub,
  valueClass = "text-text",
}: {
  label: string;
  value: string;
  sub?: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-border last:border-0">
      <div>
        <p className="text-[13px] font-medium text-subtle">{label}</p>
        {sub && <p className="text-xs text-dim mt-0.5">{sub}</p>}
      </div>
      <p className={`text-[15px] font-extrabold tabular-nums ${valueClass}`}>{value}</p>
    </div>
  );
}

function AccountCard({
  acc,
  onEdit,
  onDelete,
  onSetBaseline,
}: {
  acc: AccountWithMeta;
  onEdit: (a: AccountWithMeta) => void;
  onDelete: (a: AccountWithMeta) => void;
  onSetBaseline: (accountId: string, netValue: number) => void;
}) {
  const rate = parseFloat(acc.meta.interestRate);
  const hasRate = !isNaN(rate) && rate > 0;
  const annualSaving = hasRate ? calcAnnualSaving(acc.offsetBalance, rate) : null;
  const offsetPct =
    acc.currentPrincipal > 0 ? ((acc.offsetBalance / acc.currentPrincipal) * 100).toFixed(1) : "0.0";
  const grew = acc.interestAccrued > 0.005 || acc.repaid > 0.005;

  // "Saved" tracks liquid money at call (the offset balance) since the baseline —
  // a loan repayment moves cash out of the offset, so it reads as a real decrease.
  const netValue = acc.offsetBalance;
  const baseline = getBaseline(acc.id);
  const saved = baseline ? netValue - baseline.netValue : 0;

  return (
    <div className="bg-card border border-border rounded-[22px] p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="font-extrabold text-text text-[16px] tracking-tight">
            {acc.meta.name || "Mortgage Account"}
          </p>
          {hasRate && (
            <span className="text-xs text-nav font-bold bg-accent/[0.14] px-2.5 py-1 rounded-full mt-2 inline-block">
              {rate}% p.a.
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => onEdit(acc)} className="w-8 h-8 rounded-full bg-card2 flex items-center justify-center text-subtle hover:text-text transition-colors">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
          <button onClick={() => onDelete(acc)} className="w-8 h-8 rounded-full bg-card2 flex items-center justify-center text-subtle hover:text-expense transition-colors">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>

      <div>
        <MetricRow
          label="Loan balance"
          value={fmt(acc.currentPrincipal)}
          sub={grew ? `Started at ${fmt(acc.balance)}` : undefined}
        />
        <MetricRow label="Offset balance" value={fmt(acc.offsetBalance)} sub={`${offsetPct}% of loan`} valueClass="text-income" />
        <MetricRow label="Effective loan" value={fmt(acc.effectiveLoan)} sub="paying interest on this" valueClass="text-nav" />
        {hasRate && (
          <MetricRow label="Interest / month" value={fmt(acc.monthlyInterest)} sub="added to the balance" valueClass="text-expense" />
        )}
        {acc.repaid > 0.005 && (
          <MetricRow label="Repaid" value={fmt(acc.repaid)} sub="since tracking started" valueClass="text-income" />
        )}
        {hasRate && acc.interestAccrued > 0.005 && (
          <MetricRow label="Interest charged" value={fmt(acc.interestAccrued)} sub="since tracking started" valueClass="text-expense" />
        )}
        {hasRate && annualSaving !== null && (
          <MetricRow label="Interest saved / year" value={fmt(annualSaving)} sub="thanks to your offset" valueClass="text-income" />
        )}
      </div>

      {!hasRate && (
        <p className="text-xs text-subtle bg-card2 rounded-[12px] px-3 py-2.5">
          Add an interest rate so the balance accrues interest like a real mortgage.
        </p>
      )}

      {/* Saved since baseline */}
      <div className="border-t border-border pt-4">
        <p className="text-subtle text-[12.5px] font-medium">Saved since baseline</p>
        <p className={`text-[22px] font-extrabold mt-0.5 tabular-nums tracking-tight ${saved >= 0 ? "text-income" : "text-expense"}`}>
          {saved >= 0 ? "+" : ""}{fmt(saved)}
        </p>
        {baseline ? (
          <p className="text-subtle text-xs mt-0.5">Since {fmtShortDate(baseline.date)}</p>
        ) : (
          <p className="text-dim text-xs mt-0.5">Set a baseline to track progress</p>
        )}
        <button
          onClick={() => onSetBaseline(acc.id, netValue)}
          className="mt-3 px-4 py-2 bg-card2 hover:bg-border text-secondary text-xs font-bold rounded-full transition-colors"
        >
          Set new baseline
        </button>
      </div>
    </div>
  );
}

type FormState = {
  name: string;
  mortgageAmount: string;
  initialOffset: string;
  interestRate: string;
};

const emptyForm = (): FormState => ({
  name: "",
  mortgageAmount: "",
  initialOffset: "",
  interestRate: "",
});

const inputClass =
  "w-full bg-[#0e0f17] border border-border rounded-[16px] px-4 py-3.5 text-[15px] font-semibold text-text placeholder-dim focus:outline-none focus:border-accent";
const labelClass = "block text-xs font-semibold text-secondary mb-2";

function FormFields({
  form,
  setForm,
  error,
  isEdit,
}: {
  form: FormState;
  setForm: (f: FormState) => void;
  error: string;
  isEdit?: boolean;
}) {
  return (
    <div className="space-y-4">
      <div>
        <label className={labelClass}>Account name</label>
        <input
          type="text"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="e.g. Main Home, Investment Property"
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass}>Mortgage amount</label>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-dim text-sm">$</span>
          <input
            type="number"
            step="0.01"
            min="0"
            value={form.mortgageAmount}
            onChange={(e) => setForm({ ...form, mortgageAmount: e.target.value })}
            placeholder="500000.00"
            className={`${inputClass} pl-7`}
          />
        </div>
        <p className="text-xs text-dim mt-1">Current outstanding loan balance</p>
      </div>
      {!isEdit && (
        <div>
          <label className={labelClass}>
            Current offset balance{" "}
            <span className="text-dim font-normal">(optional)</span>
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-dim text-sm">$</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.initialOffset}
              onChange={(e) => setForm({ ...form, initialOffset: e.target.value })}
              placeholder="0.00"
              className={`${inputClass} pl-7`}
            />
          </div>
          <p className="text-xs text-dim mt-1">Money currently sitting in your offset account</p>
        </div>
      )}
      <div>
        <label className={labelClass}>
          Interest rate{" "}
          <span className="text-dim font-normal">(optional)</span>
        </label>
        <div className="relative">
          <input
            type="number"
            step="0.01"
            min="0"
            max="100"
            value={form.interestRate}
            onChange={(e) => setForm({ ...form, interestRate: e.target.value })}
            placeholder="5.50"
            className={`${inputClass} pr-8`}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-dim text-sm">%</span>
        </div>
        <p className="text-xs text-dim mt-1">Used to calculate interest saved — stored on this device only</p>
      </div>
      {error && <p className="text-sm text-expense">{error}</p>}
    </div>
  );
}

export default function AccountsClient() {
  const [accounts, setAccounts] = useState<AccountWithMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<AccountWithMeta | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AccountWithMeta | null>(null);
  const [form, setFormRaw] = useState<FormState>(emptyForm());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Always-current ref so handlers never read stale closed-over form state
  const formRef = useRef<FormState>(form);

  const setForm = (f: FormState) => {
    formRef.current = f;
    setError("");
    setFormRaw(f);
  };

  const refresh = useCallback(async () => {
    const [{ data: accs }, { data: txns }, { data: cats }] = await Promise.all([
      supabase.from("accounts").select("*").order("created_at", { ascending: true }),
      supabase.from("transactions").select("*"),
      supabase.from("categories").select("*"),
    ]);
    const rawAccs = (accs ?? []) as Account[];
    const rawTxns = (txns ?? []) as Transaction[];
    ensureDefaultLoanLinks((cats ?? []) as Category[], rawAccs);
    setAccounts(rawAccs.map((a) => buildAccountWithMeta(a, rawTxns)));
    setLoading(false);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const handleSetBaseline = (accountId: string, netValue: number) => {
    setBaseline(accountId, { date: new Date().toISOString().slice(0, 10), netValue });
    refresh();
  };

  const handleCreate = async () => {
    const f = formRef.current;
    const mortgage = parseFloat(f.mortgageAmount);
    if (isNaN(mortgage) || mortgage <= 0) { setError("Enter a valid mortgage amount."); return; }
    const initialOffset = parseFloat(f.initialOffset) || 0;
    if (f.initialOffset && initialOffset < 0) { setError("Enter a valid offset amount."); return; }
    setError("");
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    const { data: newAcc, error: accErr } = await supabase
      .from("accounts")
      .insert({ balance: mortgage, user_id: user?.id })
      .select()
      .single();
    if (accErr || !newAcc) { setError(accErr?.message ?? "Failed to create account."); setSaving(false); return; }
    const today = new Date().toISOString().slice(0, 10);
    setAccountMeta(newAcc.id, { name: f.name.trim(), interestRate: f.interestRate.trim(), initialOffset, principalAsOf: today });
    setShowCreate(false);
    formRef.current = emptyForm();
    setFormRaw(formRef.current);
    setSaving(false);
    await refresh();
  };

  const handleEdit = async () => {
    if (!editTarget) return;
    const f = formRef.current;
    const mortgage = parseFloat(f.mortgageAmount);
    if (isNaN(mortgage) || mortgage <= 0) { setError("Enter a valid mortgage amount."); return; }
    setError("");
    setSaving(true);
    const { error: err } = await supabase
      .from("accounts")
      .update({ balance: mortgage })
      .eq("id", editTarget.id);
    if (err) { setError(err.message); setSaving(false); return; }
    const existingMeta = getAccountMeta(editTarget.id);
    // Editing the balance re-baselines it to "current as of today" so accrual
    // continues from the figure the user just entered.
    const today = new Date().toISOString().slice(0, 10);
    setAccountMeta(editTarget.id, { name: f.name.trim(), interestRate: f.interestRate.trim(), initialOffset: existingMeta.initialOffset, principalAsOf: today });
    setEditTarget(null);
    formRef.current = emptyForm();
    setFormRaw(formRef.current);
    setSaving(false);
    await refresh();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    await supabase.from("transactions").delete().eq("account_id", deleteTarget.id);
    await supabase.from("accounts").delete().eq("id", deleteTarget.id);
    removeAccountMeta(deleteTarget.id);
    setDeleteTarget(null);
    setSaving(false);
    await refresh();
  };

  const openEdit = (a: AccountWithMeta) => {
    setEditTarget(a);
    setForm({
      name: a.meta.name,
      mortgageAmount: a.currentPrincipal.toFixed(2),
      initialOffset: "",
      interestRate: a.meta.interestRate,
    });
    setError("");
  };

  const openCreate = () => {
    setShowCreate(true);
    setForm(emptyForm());
    setError("");
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-[28px] font-extrabold text-text uppercase tracking-tight">Accounts</h1>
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
          {[...Array(2)].map((_, i) => (
            <div key={i} className="bg-card border border-border rounded-[22px] h-52 animate-pulse" />
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="bg-card border border-border rounded-[22px] p-12 text-center">
          <p className="text-subtle text-sm">No mortgage accounts yet</p>
          <button onClick={openCreate} className="mt-3 text-nav text-sm font-bold hover:underline">Add one</button>
        </div>
      ) : (
        <div className="space-y-4">
          {accounts.map((a) => (
            <AccountCard key={a.id} acc={a} onEdit={openEdit} onDelete={setDeleteTarget} onSetBaseline={handleSetBaseline} />
          ))}
        </div>
      )}

      {showCreate && (
        <Modal title="Add account" onClose={() => setShowCreate(false)}>
          <FormFields form={form} setForm={setForm} error={error} />
          <div className="flex gap-3 mt-5">
            <button onClick={() => setShowCreate(false)} className="flex-1 px-4 py-4 bg-card2 rounded-full text-[15px] font-bold text-secondary hover:text-text transition-colors">
              Cancel
            </button>
            <button onClick={handleCreate} disabled={saving} className="flex-[1.4] px-4 py-4 bg-accent text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity disabled:opacity-50">
              {saving ? "Creating..." : "Add account"}
            </button>
          </div>
        </Modal>
      )}

      {editTarget && (
        <Modal title="Edit account" onClose={() => setEditTarget(null)}>
          <FormFields form={form} setForm={setForm} error={error} isEdit />
          <div className="flex gap-3 mt-5">
            <button onClick={() => setEditTarget(null)} className="flex-1 px-4 py-4 bg-card2 rounded-full text-[15px] font-bold text-secondary hover:text-text transition-colors">
              Cancel
            </button>
            <button onClick={handleEdit} disabled={saving} className="flex-1 px-4 py-4 bg-accent text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity disabled:opacity-50">
              {saving ? "Saving..." : "Save changes"}
            </button>
          </div>
        </Modal>
      )}

      {deleteTarget && (
        <Modal title="Delete account" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm text-muted mb-5 leading-relaxed">
            Delete <strong className="text-text">{deleteTarget.meta.name || "this account"}</strong> and all its transactions? This cannot be undone.
          </p>
          <div className="flex gap-3">
            <button onClick={() => setDeleteTarget(null)} className="flex-1 px-4 py-4 bg-card2 rounded-full text-[15px] font-bold text-secondary hover:text-text transition-colors">
              Cancel
            </button>
            <button onClick={handleDelete} disabled={saving} className="flex-1 px-4 py-4 bg-[#ef4444] text-white rounded-full text-[15px] font-bold hover:opacity-90 transition-opacity disabled:opacity-50">
              {saving ? "Deleting..." : "Delete"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
