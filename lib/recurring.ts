export type Frequency = "daily" | "weekly" | "fortnightly" | "monthly" | "quarterly" | "yearly";

export type RecurringTemplate = {
  id: string;
  name: string;
  type: "income" | "expense";
  amount: number;
  categoryId: string;
  frequency: Frequency;
  nextDate: string;   // ISO date string YYYY-MM-DD
  reminderDays: number;
};

const STORAGE_KEY = "offset_recurring";

function read(): RecurringTemplate[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]"); } catch { return []; }
}

function write(templates: RecurringTemplate[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
}

export function getRecurring(): RecurringTemplate[] {
  return read();
}

export function addRecurring(t: Omit<RecurringTemplate, "id">): RecurringTemplate {
  const all = read();
  const item: RecurringTemplate = { ...t, id: crypto.randomUUID() };
  write([...all, item]);
  return item;
}

export function updateRecurring(id: string, updates: Partial<RecurringTemplate>) {
  write(read().map((t) => (t.id === id ? { ...t, ...updates } : t)));
}

export function deleteRecurring(id: string) {
  write(read().filter((t) => t.id !== id));
}

export function advanceNextDate(t: RecurringTemplate): string {
  const d = new Date(t.nextDate);
  switch (t.frequency) {
    case "daily":       d.setDate(d.getDate() + 1); break;
    case "weekly":      d.setDate(d.getDate() + 7); break;
    case "fortnightly": d.setDate(d.getDate() + 14); break;
    case "monthly":     d.setMonth(d.getMonth() + 1); break;
    case "quarterly":   d.setMonth(d.getMonth() + 3); break;
    case "yearly":      d.setFullYear(d.getFullYear() + 1); break;
  }
  return d.toISOString().slice(0, 10);
}

export function daysOverdue(nextDate: string): number {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const due = new Date(nextDate);
  const diff = Math.floor((today.getTime() - due.getTime()) / 86400000);
  return diff;
}

export function isInReminderWindow(t: RecurringTemplate): boolean {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const due = new Date(t.nextDate);
  const daysUntil = Math.floor((due.getTime() - today.getTime()) / 86400000);
  return daysUntil >= 0 && daysUntil <= t.reminderDays;
}
