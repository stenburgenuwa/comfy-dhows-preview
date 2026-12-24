// Copies only the public site files into dist/ for Cloudflare, in place, so a running dev server never sees a half-empty folder.
import { existsSync, mkdirSync, cpSync, readdirSync, rmSync, statSync } from "node:fs";
const LIST = ["index.html", "rooms.html", "book.html", "menu.html", "contact.html", "directions.html", "support.js", "i18n.js", "i18n", "it", "de", "fr", "es", "pt", "zh", "sitemap.xml", "robots.txt", "llms.txt", "img", "admin", "_headers"];
mkdirSync("dist", { recursive: true });
for (const f of LIST) cpSync(f, "dist/" + f, { recursive: true });
const prune = (dir) => {
  for (const n of readdirSync("dist/" + dir)) {
    const p = dir + n, known = dir ? existsSync(p) : LIST.includes(n);
    if (!known) rmSync("dist/" + p, { recursive: true });
    else if (statSync("dist/" + p).isDirectory()) prune(p + "/");
  }
};
prune("");
console.log("dist ready");
