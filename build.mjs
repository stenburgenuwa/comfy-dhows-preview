// Copies only the public site files into dist/ for Cloudflare.
import { rmSync, mkdirSync, cpSync } from "node:fs";
rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
for (const f of ["index.html", "rooms.html", "book.html", "menu.html", "contact.html", "directions.html", "support.js", "i18n.js", "i18n", "it", "de", "fr", "es", "pt", "zh", "sitemap.xml", "robots.txt", "llms.txt", "img", "admin"]) cpSync(f, "dist/" + f, { recursive: true });
console.log("dist ready");
