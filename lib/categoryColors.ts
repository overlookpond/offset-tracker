const PALETTE = [
  "#f97316", // orange
  "#22c55e", // green
  "#6366f1", // indigo
  "#ef4444", // red
  "#3b82f6", // blue
  "#a855f7", // purple
  "#ec4899", // pink
  "#eab308", // yellow
  "#14b8a6", // teal
  "#f43f5e", // rose
];

export const COLOR_PALETTE = PALETTE;

const STORAGE_KEY = "offset_cat_colors";

function read(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"); } catch { return {}; }
}

export function getCategoryColor(categoryId: string): string {
  return read()[categoryId] ?? "#6366f1";
}

export function setCategoryColor(categoryId: string, color: string) {
  const all = read();
  all[categoryId] = color;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

export function removeCategoryColor(categoryId: string) {
  const all = read();
  delete all[categoryId];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}
