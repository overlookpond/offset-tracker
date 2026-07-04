import type { Category, Account } from "./supabase";

// Maps a category to the loan (account) it repays. Stored on-device in
// localStorage, matching the app's other client-side metadata (category
// colours, account meta, baselines). A value of `null` means the category
// was explicitly unlinked (so the default seed won't re-add it).

const STORAGE_KEY = "offset_loan_links";
type LinkMap = Record<string, string | null>; // categoryId -> accountId | null

function read(): LinkMap {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"); } catch { return {}; }
}

function write(map: LinkMap) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function getLoanLinks(): LinkMap {
  return read();
}

/** The account this category repays, or null if none. */
export function getLinkedAccount(categoryId: string): string | null {
  return read()[categoryId] ?? null;
}

/** Link (accountId) or unlink (null) a category to a loan. */
export function setLoanLink(categoryId: string, accountId: string | null) {
  const map = read();
  map[categoryId] = accountId;
  write(map);
}

/** All category ids currently linked to the given loan. */
export function getCategoriesForLoan(accountId: string, links?: LinkMap): string[] {
  const map = links ?? read();
  return Object.keys(map).filter((cid) => map[cid] === accountId);
}

/**
 * Seed the default: link the built-in "Mortgage" expense category to the
 * primary loan — but only if it has never been configured. Once the user
 * links/unlinks it themselves (an explicit entry exists), this is a no-op.
 */
export function ensureDefaultLoanLinks(categories: Category[], accounts: Account[]) {
  if (typeof window === "undefined" || accounts.length === 0) return;
  const map = read();
  const mortgage = categories.find(
    (c) => c.name.trim().toLowerCase() === "mortgage" && c.type !== "income"
  );
  if (mortgage && !(mortgage.id in map)) {
    map[mortgage.id] = accounts[0].id;
    write(map);
  }
}
