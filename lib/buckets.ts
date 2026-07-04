export type Bucket = {
  id: string;
  name: string;
  amount: number;       // monthly budget
  categoryIds: string[];
  color: string;
};

const KEY = "offset_buckets";

const BUCKET_COLORS = [
  "#6366f1", "#f97316", "#22c55e", "#ec4899",
  "#14b8a6", "#f59e0b", "#8b5cf6", "#06b6d4",
];
export { BUCKET_COLORS };

function read(): Bucket[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; }
}
function write(buckets: Bucket[]) {
  localStorage.setItem(KEY, JSON.stringify(buckets));
}

export function getBuckets(): Bucket[] { return read(); }

/** The first bucket that contains the given category, if any. */
export function bucketForCategory(categoryId: string | null | undefined, buckets: Bucket[]): Bucket | undefined {
  if (!categoryId) return undefined;
  return buckets.find((b) => b.categoryIds.includes(categoryId));
}

/** Assign a category to exactly one bucket (or none), removing it from any others. */
export function setCategoryBucket(categoryId: string, bucketId: string | null) {
  write(read().map((b) => {
    const has = b.categoryIds.includes(categoryId);
    if (b.id === bucketId) {
      return has ? b : { ...b, categoryIds: [...b.categoryIds, categoryId] };
    }
    return has ? { ...b, categoryIds: b.categoryIds.filter((c) => c !== categoryId) } : b;
  }));
}

export function addBucket(b: Omit<Bucket, "id">): Bucket {
  const all = read();
  const item: Bucket = { ...b, id: crypto.randomUUID() };
  write([...all, item]);
  return item;
}

export function updateBucket(id: string, updates: Partial<Omit<Bucket, "id">>) {
  write(read().map((b) => b.id === id ? { ...b, ...updates } : b));
}

export function deleteBucket(id: string) {
  write(read().filter((b) => b.id !== id));
}

/** Sum expense transactions for a bucket in a given year/month (0-indexed month) */
export function calcBucketSpend(
  bucket: Bucket,
  transactions: Array<{ date: string; type: string; amount: number; category_id: string | null; bucket_id?: string | null }>,
  year: number,
  month: number
): number {
  return transactions
    .filter((t) => {
      if (t.type !== "expense") return false;
      const d = new Date(t.date);
      if (d.getFullYear() !== year || d.getMonth() !== month) return false;
      // Direct bucket assignment wins over category matching
      if (t.bucket_id != null) return t.bucket_id === bucket.id;
      return bucket.categoryIds.includes(t.category_id ?? "");
    })
    .reduce((sum, t) => sum + t.amount, 0);
}

/** Returns last N months as { year, month (0-indexed), label } */
export function recentMonths(n = 6) {
  const result = [];
  const now = new Date();
  for (let i = 0; i < n; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    result.push({
      year: d.getFullYear(),
      month: d.getMonth(),
      label: d.toLocaleDateString("en-AU", { month: "long", year: "numeric" }),
    });
  }
  return result;
}
