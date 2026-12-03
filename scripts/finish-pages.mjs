#!/usr/bin/env node
/**
 * Finish the static GitHub Pages build: locate the SPA shell, publish it as
 * index.html, add the 404.html SPA fallback and .nojekyll. No secrets involved.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const out = "dist/client";
const shell = ["_shell.html", "index.html"].map((f) => join(out, f)).find((f) => existsSync(f));
if (!shell) {
  console.error("finish-pages: no SPA shell found in " + out);
  process.exit(1);
}
mkdirSync(out, { recursive: true });
if (!shell.endsWith("index.html")) copyFileSync(shell, join(out, "index.html"));
// The prerender pass can hash the stylesheet differently from the client build.
// Point any missing /assets/*.css reference at the emitted file with the same name prefix.
const assets = readdirSync(join(out, "assets"));
let html = readFileSync(join(out, "index.html"), "utf8");
html = html.replace(/(\/assets\/)([A-Za-z0-9_.-]+?)-[A-Za-z0-9_-]{8}\.css/g, (m, dir, name) => {
  if (existsSync(join(out, "assets", m.slice(dir.length + m.indexOf(dir))))) return m;
  const hit = assets.find((f) => f.startsWith(name + "-") && f.endsWith(".css"));
  return hit ? dir + hit : m;
});
writeFileSync(join(out, "index.html"), html);
copyFileSync(join(out, "index.html"), join(out, "404.html"));
writeFileSync(join(out, ".nojekyll"), "");
// The PWA install page needs the Nitro server, which this static build omits.
rmSync(join(out, "__grok", "install"), { recursive: true, force: true });
console.log("finish-pages: index.html, 404.html, .nojekyll ready in " + out);
