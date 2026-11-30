import { todayIst } from "@/lib/domain/dates";
import { handleError, json } from "@/lib/server/http";
import { getDashboard } from "@/lib/server/ledger-repo";
import { requireSessionUser } from "@/lib/server/session";

export async function GET() {
  try {
    const user = await requireSessionUser();
    return json(await getDashboard(user.supabase, todayIst()));
  } catch (e) {
    return handleError(e);
  }
}
