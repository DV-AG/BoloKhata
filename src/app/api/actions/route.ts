import { todayIst } from "@/lib/domain/dates";
import { actionRequest, parseBody } from "@/lib/server/api-schemas";
import { assertSameOrigin, handleError, json, readJson } from "@/lib/server/http";
import { proposeAction } from "@/lib/server/ledger-repo";
import { requireSessionUser } from "@/lib/server/session";

/** Create a validated pending action (draft). Nothing is saved until confirmed. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireSessionUser();
    const body = parseBody(actionRequest, await readJson(request));
    return json(await proposeAction(user, body, todayIst()), 201);
  } catch (e) {
    return handleError(e);
  }
}
