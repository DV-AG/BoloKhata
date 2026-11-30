import "server-only";
import { parseConfig, type AppConfig } from "./env-schema";

let cached: AppConfig | undefined;

/** Server-side configuration, parsed once per process. Contains secrets: never send to the client. */
export function getServerConfig(): AppConfig {
  cached ??= parseConfig(process.env);
  return cached;
}
