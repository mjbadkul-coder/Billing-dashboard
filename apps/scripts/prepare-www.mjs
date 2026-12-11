// Builds apps/www from the website: the one source of truth stays ../billing-book.html.
// The page is copied unchanged as index.html; only two local scripts are added in front of it:
//   capacitor.js — lets the Android app reach native plugins (share sheet, printing, files)
//   supabase.js  — the database client, bundled so the app doesn't depend on a CDN to start
import { mkdirSync, rmSync, readFileSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appsDir = join(here, "..");
const www = join(appsDir, "www");
const site = join(appsDir, "..", "billing-book.html");
const nm = (p) => join(appsDir, "node_modules", p);

for (const f of [site, nm("@capacitor/core/dist/capacitor.js"), nm("@supabase/supabase-js/dist/umd/supabase.js")]) {
  if (!existsSync(f)) { console.error("Missing " + f + " — run `npm ci` in apps/ first."); process.exit(1); }
}

rmSync(www, { recursive: true, force: true });
mkdirSync(www, { recursive: true });

let html = readFileSync(site, "utf8");
const marker = "<script>\n(function(){";
if (!html.includes(marker)) { console.error("Could not find the app script in billing-book.html"); process.exit(1); }
html = html.replace(marker, '<script src="capacitor.js"></script>\n<script src="supabase.js"></script>\n' + marker);

writeFileSync(join(www, "index.html"), html);
copyFileSync(nm("@capacitor/core/dist/capacitor.js"), join(www, "capacitor.js"));
copyFileSync(nm("@supabase/supabase-js/dist/umd/supabase.js"), join(www, "supabase.js"));
console.log("apps/www ready (" + Math.round(html.length / 1024) + " KB page)");
