// Copies only the public site files into dist/ for Cloudflare.
import { rmSync, mkdirSync, cpSync } from "node:fs";
rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
for (const f of ["index.html", "rooms.html", "book.html", "menu.html", "support.js", "img", "admin"]) cpSync(f, "dist/" + f, { recursive: true });
console.log("dist ready");
