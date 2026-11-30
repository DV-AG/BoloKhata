import { assertSameOrigin, handleError, json, readJson } from "@/lib/server/http";
import { getPartyDetail, updateParty } from "@/lib/server/ledger-repo";
import { parseBody, partyRequest, requireUuid } from "@/lib/server/api-schemas";
import { requireSessionUser } from "@/lib/server/session";

export async function GET(_request: Request, ctx: RouteContext<"/api/ledger/parties/[id]">) {
  try {
    const id = requireUuid((await ctx.params).id, "party_not_found");
    const user = await requireSessionUser();
    return json(await getPartyDetail(user.supabase, id));
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/ledger/parties/[id]">) {
  try {
    assertSameOrigin(request);
    const id = requireUuid((await ctx.params).id, "party_not_found");
    const user = await requireSessionUser();
    const body = parseBody(partyRequest, await readJson(request));
    return json(await updateParty(user.supabase, id, body));
  } catch (e) {
    return handleError(e);
  }
}
