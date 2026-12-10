#!/usr/bin/env node
/**
 * Builds the self-contained BoloKhata agent skill:
 *   skill-src/cli.ts  ->  skills/bolokhata/scripts/bolokhata.mjs
 * One ESM file for Node.js 18+, with every dependency bundled in, so the
 * skills/bolokhata folder works on its own (e.g. zipped for a marketplace).
 *
 *   node scripts/build-skill.mjs            build
 *   node scripts/build-skill.mjs --check    fail if the committed bundle is stale
 */
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const outfile = `${root}skills/bolokhata/scripts/bolokhata.mjs`;
const check = process.argv.includes("--check");

const result = await build({
  entryPoints: [`${root}skill-src/cli.ts`],
  bundle: true,
  platform: "node",
  target: "node18",
  format: "esm",
  charset: "utf8",
  legalComments: "eof",
  tsconfig: `${root}tsconfig.json`,
  banner: {
    js: [
      "#!/usr/bin/env node",
      "// BoloKhata agent skill CLI. GENERATED FILE: do not edit.",
      "// Source: skill-src/cli.ts in the BoloKhata repository (npm run build:skill).",
    ].join("\n"),
  },
  write: !check,
  outfile,
  logLevel: "warning",
});

if (check) {
  const fresh = result.outputFiles[0].text;
  let committed = "";
  try {
    committed = readFileSync(outfile, "utf8");
  } catch {
    // missing
  }
  if (fresh !== committed) {
    console.error(
      "skills/bolokhata/scripts/bolokhata.mjs is out of date. Run: npm run build:skill",
    );
    process.exit(1);
  }
  console.log("Skill bundle is up to date.");
} else {
  console.log(`Built ${outfile}`);
}
