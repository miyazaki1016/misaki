// A pending turn is never a new generation request. Only a canonical pair
// with the exact id/message and nonempty saved reply may clear the marker.
export type PendingReply = { requestId: string; message: string; owner: string; temporaryState?: string | null };
export function isPendingReply(value: unknown): value is PendingReply {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.owner === "string" && !!v.owner && typeof v.message === "string" && !!v.message.trim() &&
    typeof v.requestId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v.requestId) &&
    (v.temporaryState == null || typeof v.temporaryState === "string");
}
export function hasSavedReply(history: unknown, pending: PendingReply, reply?: string): boolean {
  if (!Array.isArray(history)) return false;
  const rows = history.filter(row => row && typeof row === "object" && row.requestId === pending.requestId);
  return rows.length === 2 && rows[0].role === "user" && rows[0].text === pending.message &&
    rows[1].role === "misaki" && typeof rows[1].text === "string" && !!rows[1].text.trim() &&
    (reply === undefined || rows[1].text === reply);
}
export async function recoverWithBoundedChecks<T>(
  check: () => Promise<T | null>, stillCurrent: () => boolean | Promise<boolean>,
  pause: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
): Promise<T | null> {
  // Keep three read-only attempts, but avoid clustering them inside one
  // brief transport outage. Delays are measured after the preceding check.
  // The third attempt starts at least 12s after the first, even on fast errors.
  for (const delay of [0, 2_000, 10_000]) {
    if (delay) await pause(delay);
    if (!await stillCurrent()) return null;
    let result: T | null = null;
    try { result = await check(); } catch { /* transport remains uncertain; never send a new turn */ }
    if (!await stillCurrent()) return null;
    if (result !== null) return result;
  }
  return null;
}
