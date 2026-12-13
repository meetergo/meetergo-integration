#!/usr/bin/env node
/**
 * Build the v4 browser bundles.
 *
 *   dist/v4/design-2026.<hash>.js  lazily loaded design chunk (content-hashed,
 *                                  safe under the CDN's one-year immutable cache)
 *   dist/v4/browser.js (+ .map)    main bundle, console kept
 *   dist/v4/browser-ultra.js       main bundle for the CDN (integration.js)
 *
 *   dist/v4/inline.js             declarative inline embeds
 *   dist/v4/video.<hash>.js       optional video launcher
 *
 * The two hashed file names are baked into the main bundles.
 */
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { readFileSync, readdirSync, rmSync, mkdirSync } from "node:fs";
import { basename } from "node:path";

const OUT = "dist/v4";
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (/^(design-2026|video)\..*\.js$/.test(f)) rmSync(`${OUT}/${f}`);

const common = {
  bundle: true,
  minify: true,
  target: "es2019",
  format: "iife",
  treeShaking: true,
  charset: "utf8",
  logLevel: "info",
};

const chunk = await build({
  ...common,
  entryPoints: { "design-2026": "src/v4/design/entry.ts", video: "src/v4/video.ts" },
  define: { __MG_SPLIT_VIDEO__: "true" },
  outdir: OUT,
  entryNames: "[name].[hash]",
  drop: ["console", "debugger"],
  legalComments: "none",
  metafile: true,
});
const chunks = Object.keys(chunk.metafile.outputs).map((p) => basename(p));
const define = {
  __MG_CDN__: "true",
  __MG_DESIGN_CHUNK__: JSON.stringify(chunks.find((p) => p.startsWith("design-2026."))),
  __MG_VIDEO_CHUNK__: JSON.stringify(chunks.find((p) => p.startsWith("video."))),
};
await build({
  ...common,
  define: { __MG_CDN__: "true" },
  entryPoints: ["src/v4/inline.ts"],
  outfile: `${OUT}/inline.js`,
  drop: ["console", "debugger"],
  legalComments: "none",
});

await build({ ...common, entryPoints: ["src/v4/cdn.ts"], outfile: `${OUT}/browser.js`, sourcemap: "external", define });
await build({
  ...common,
  entryPoints: ["src/v4/cdn.ts"],
  outfile: `${OUT}/browser-ultra.js`,
  drop: ["console", "debugger"],
  legalComments: "none",
  define,
});

for (const [file, limit] of [
  ["inline.js", 8000],
  ["browser-ultra.js", 18555],
]) {
  const size = gzipSync(readFileSync(`${OUT}/${file}`), { level: 9 }).length;
  console.log(`${file}: ${size} bytes gzip`);
  if (size > limit) throw new Error(`${file} exceeds ${limit} bytes gzip`);
}
