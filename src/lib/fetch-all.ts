/**
 * Supabase returns at most 1,000 rows per request. Pages through a query so
 * lists and totals stay complete for busy businesses.
 *
 * `page(from, to)` must build a fresh query with a stable order (add a unique
 * tie-breaker such as `id`) and apply `.range(from, to)`.
 */
export const PAGE_SIZE = 1000;

export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) return { data: rows, error };
    const chunk = data ?? [];
    rows.push(...chunk);
    if (chunk.length < PAGE_SIZE) return { data: rows, error: null };
  }
}
