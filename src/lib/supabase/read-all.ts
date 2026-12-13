/**
 * Reads every row of a filtered query, past PostgREST's row cap.
 *
 * A Supabase select returns at most `max_rows` rows (1000 by default) and says nothing when it
 * cuts the rest, so a class with more answers than that is silently computed from part of them.
 * This splits the id list into small batches (a long `in (...)` list can also exceed the URL
 * limit) and pages each batch until a short page comes back. `read` must apply a stable order
 * (for example `.order("id")`) before `.range(from, to)`, or pages can repeat or skip rows.
 */
type ReadError = { message: string } | null;
export type PageResult = PromiseLike<{ data: unknown; error: ReadError }>;

const PAGE_SIZE = 1000;
const ID_BATCH = 100;

export async function readAllIn<T>(
  ids: readonly string[],
  read: (batch: string[], from: number, to: number) => PageResult,
): Promise<{ data: T[]; error: ReadError }> {
  const rows: T[] = [];
  const unique = [...new Set(ids)];
  for (let start = 0; start < unique.length; start += ID_BATCH) {
    const batch = unique.slice(start, start + ID_BATCH);
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await read(batch, from, from + PAGE_SIZE - 1);
      if (error) return { data: rows, error };
      const page = (Array.isArray(data) ? data : []) as T[];
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
  }
  return { data: rows, error: null };
}
