import { assertSameOrigin, handleError, json, readJson } from "@/lib/server/http";
import { createParty, listBalances } from "@/lib/server/ledger-repo";
import { parseBody, partyRequest } from "@/lib/server/api-schemas";
import { requireSessionUser } from "@/lib/server/session";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const includeArchived = new URL(request.url).searchParams.get("archived") === "1";
    return json(await listBalances(user.supabase, { includeArchived }));
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireSessionUser();
    const body = parseBody(partyRequest, await readJson(request));
    return json(await createParty(user.supabase, body), 201);
  } catch (e) {
    return handleError(e);
  }
}
