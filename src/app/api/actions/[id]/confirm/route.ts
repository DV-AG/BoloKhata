import { requireUuid } from "@/lib/server/api-schemas";
import { assertSameOrigin, handleError, json } from "@/lib/server/http";
import { confirmAction } from "@/lib/server/ledger-repo";
import { requireSessionUser } from "@/lib/server/session";

/** Commit a pending action as the signed-in user. Idempotent. */
export async function POST(request: Request, ctx: RouteContext<"/api/actions/[id]/confirm">) {
  try {
    assertSameOrigin(request);
    const id = requireUuid((await ctx.params).id, "action_not_found");
    const user = await requireSessionUser();
    return json(await confirmAction(user.supabase, id));
  } catch (e) {
    return handleError(e);
  }
}
