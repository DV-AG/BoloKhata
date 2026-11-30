import { NextResponse } from "next/server";
import { assertSameOrigin, handleError } from "@/lib/server/http";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const supabase = await getSupabaseServerClient();
    if (supabase) await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/", request.url), { status: 303 });
  } catch (e) {
    return handleError(e);
  }
}
