import "server-only";
/**
 * Per-user daily counter, held in memory. Good enough for a single-instance
 * prototype; on serverless platforms each instance keeps its own count, so
 * the real limit can be higher. A shared store is a production requirement.
 */
const counts = new Map<string, { day: string; n: number }>();

export function takeDailyToken(userId: string, limit: number, today: string): boolean {
  const c = counts.get(userId);
  if (!c || c.day !== today) {
    counts.set(userId, { day: today, n: 1 });
    return true;
  }
  if (c.n >= limit) return false;
  c.n += 1;
  return true;
}
