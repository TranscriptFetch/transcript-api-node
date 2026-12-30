/** A query string from the values that are set, or "" when none is. */
export function query(values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined) params.set(key, String(value));
  const text = params.toString(); // `params.size` is missing before Node 18.16
  return text ? `?${text}` : "";
}
