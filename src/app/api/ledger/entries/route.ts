import { handleError, json } from "@/lib/server/http";
import { listEntries } from "@/lib/server/ledger-repo";
import { requireUuid } from "@/lib/server/api-schemas";
import { requireSessionUser } from "@/lib/server/session";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const partyId = new URL(request.url).searchParams.get("partyId");
    return json(
      await listEntries(user.supabase, {
        partyId: partyId ? requireUuid(partyId, "party_not_found") : undefined,
      }),
    );
  } catch (e) {
    return handleError(e);
  }
}
