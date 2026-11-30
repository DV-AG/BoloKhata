import { requireUuid } from "@/lib/server/api-schemas";
import { assertSameOrigin, handleError, json } from "@/lib/server/http";
import { cancelAction } from "@/lib/server/ledger-repo";
import { requireSessionUser } from "@/lib/server/session";

export async function POST(request: Request, ctx: RouteContext<"/api/actions/[id]/cancel">) {
  try {
    assertSameOrigin(request);
    const id = requireUuid((await ctx.params).id, "action_not_found");
    const user = await requireSessionUser();
    return json(await cancelAction(user.supabase, id));
  } catch (e) {
    return handleError(e);
  }
}
