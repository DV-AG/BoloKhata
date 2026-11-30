import { NextResponse } from "next/server";
import { getServerConfig } from "@/lib/config/server-config";
import { toPublicCapabilities } from "@/lib/config/env-schema";

export const dynamic = "force-dynamic";

/** Liveness + capability report. Contains no secrets. */
export function GET() {
  try {
    const capabilities = toPublicCapabilities(getServerConfig());
    return NextResponse.json(
      { status: "ok", capabilities },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Configuration error";
    return NextResponse.json(
      { status: "config_error", message },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
