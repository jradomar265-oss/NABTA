import { redirect } from "next/navigation";

/** The school pages moved to their own portal at /school. Old links keep working. */
export default async function OldSchoolPath({
  params,
  searchParams,
}: {
  params: Promise<{ rest?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ rest }, query] = await Promise.all([params, searchParams]);
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) search.append(key, item);
  }
  const path = ["/school", ...(rest ?? []).map(encodeURIComponent)].join("/");
  redirect(search.size ? `${path}?${search}` : path);
}
