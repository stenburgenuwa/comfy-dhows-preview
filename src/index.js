// Comfy Dhows Hotel: website + booking backend on Cloudflare Workers.
// Static pages are served from the repo root (see .assetsignore); everything under /api/* is handled here.
// Secrets (set with `wrangler secret put`, never in this file): PAYSTACK_SECRET_KEY, ADMIN_PASSCODE.

// Server-side rates in KES per night. The page shows the same numbers; the server is the one that counts.
const ROOMS = {
  garden: { name: "Garden Room", rate: 6500, cap: 2 },
  standard: { name: "Standard Double", rate: 5000, cap: 2 },
  family: { name: "Family Room", rate: 9500, cap: 4 },
};
const STATUSES = ["pending_payment", "paid", "pay_on_arrival", "confirmed", "checked_in", "checked_out", "cancelled", "payment_failed"];
const TABLE_STATUSES = ["new", "confirmed", "seated", "cancelled", "no_show"];
const ENQ_STATUSES = ["new", "replied", "closed"];

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const bad = (msg, status = 400) => json({ error: msg }, status);
const str = (v, max = 200) => String(v == null ? "" : v).trim().slice(0, max);
const now = () => new Date().toISOString();
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
const today = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10); // Nairobi (UTC+3)
const nightsBetween = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
const digits = (p) => String(p || "").replace(/\D/g, "");
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

async function readJson(req, max = 8000) {
  const t = await req.text();
  if (t.length > max) throw new Error("Too much data.");
  try { return JSON.parse(t || "{}"); } catch { throw new Error("Bad request."); }
}

function makeRef(prefix) {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const r = crypto.getRandomValues(new Uint8Array(6));
  return prefix + "-" + [...r].map((x) => a[x % a.length]).join("");
}

// ---------- HMAC helpers (admin tokens + Paystack webhook) ----------
const enc = new TextEncoder();
async function hmac(alg, key, msg) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: alg }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameText(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function adminToken(env) {
  const exp = Date.now() + 12 * 3600 * 1000;
  return exp + "." + (await hmac("SHA-256", env.ADMIN_PASSCODE, "admin:" + exp));
}
async function isAdmin(req, env) {
  if (!env.ADMIN_PASSCODE) return false;
  const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const [exp, sig] = t.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return sameText(sig, await hmac("SHA-256", env.ADMIN_PASSCODE, "admin:" + exp));
}

// ---------- Paystack ----------
async function paystack(env, path, init = {}) {
  const r = await fetch("https://api.paystack.co" + path, {
    ...init,
    headers: { authorization: "Bearer " + env.PAYSTACK_SECRET_KEY, "content-type": "application/json" },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.status === false) throw new Error(j.message || "Paystack error " + r.status);
  return j.data;
}

// Marks a booking paid only if Paystack says success for the full amount in KES.
async function applyPayment(env, ref, tx) {
  const b = await env.DB.prepare("SELECT * FROM bookings WHERE ref = ?").bind(ref).first();
  if (!b) return { booking: null, paid: false, message: "Booking not found" };
  const ok = tx && tx.status === "success" && Number(tx.amount) === b.amount * 100 && String(tx.currency).toUpperCase() === "KES";
  if (ok && b.status === "pending_payment") {
    await env.DB.prepare("UPDATE bookings SET status='paid', paid_at=?, paystack_channel=?, updated_at=? WHERE ref=?")
      .bind(tx.paid_at || now(), str(tx.channel, 40), now(), ref).run();
  } else if (!ok && tx && ["failed", "abandoned", "reversed"].includes(tx.status) && b.status === "pending_payment") {
    await env.DB.prepare("UPDATE bookings SET status='payment_failed', updated_at=? WHERE ref=?").bind(now(), ref).run();
  }
  const fresh = await env.DB.prepare("SELECT * FROM bookings WHERE ref = ?").bind(ref).first();
  const paid = ["paid", "confirmed", "checked_in", "checked_out"].includes(fresh.status) && !!fresh.paid_at;
  return { booking: fresh, paid, message: paid ? "" : (tx && tx.gateway_response) || (tx && tx.status) || "" };
}

const publicBooking = (b) => b && ({ ref: b.ref, room: b.room, arrive: b.arrive, leave: b.leave, adults: b.adults, children: b.children, name: b.name, phone: b.phone, email: b.email_given ? b.email : "", amount: b.amount, status: b.status });

// ---------- Public API ----------
async function createBooking(req, env, url) {
  const d = await readJson(req);
  const room = ROOMS[d.room];
  if (!room) return bad("Choose a room.");
  const arrive = str(d.arrive, 10), leave = str(d.leave, 10);
  if (!isDate(arrive) || !isDate(leave) || arrive < today()) return bad("Check your dates.");
  const nights = nightsBetween(arrive, leave);
  if (nights < 1 || nights > 60) return bad("Check your dates.");
  const adults = Math.max(1, Math.min(4, parseInt(d.adults, 10) || 1));
  const children = Math.max(0, Math.min(3, parseInt(d.children, 10) || 0));
  if (adults + children > room.cap) return bad("That room is too small for your group.");
  const name = str(d.name, 120), phone = str(d.phone, 40), notes = str(d.notes, 1000);
  let email = str(d.email, 160).toLowerCase();
  if (!name) return bad("Add your full name.");
  if (digits(phone).length < 9) return bad("Add a phone or WhatsApp number.");
  if (email && !emailOk(email)) return bad("Check your email address.");
  const payNow = d.pay === "now";
  const amount = room.rate * nights;
  const ref = makeRef("CDH");
  const emailGiven = !!email;
  // Paystack needs an email for every payment. Guests who give only a phone get a stand-in address.
  if (!email) email = digits(phone) + "@guests.comfydhowshotel.co.ke";

  await env.DB.prepare(
    `INSERT INTO bookings (ref, room, arrive, leave, nights, adults, children, name, phone, email, email_given, notes, amount, pay, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(ref, d.room, arrive, leave, nights, adults, children, name, phone, email, emailGiven ? 1 : 0, notes, amount,
    payNow ? "now" : "arrival", payNow ? "pending_payment" : "pay_on_arrival", now(), now()).run();

  if (!payNow) return json({ ref, amount });

  if (!env.PAYSTACK_SECRET_KEY) return bad(/^(localhost|127\.0\.0\.1)$/.test(url.hostname) ? "this local preview has no Paystack key, so pay online on the live site." : "Online payment isn’t switched on yet.", 503);
  try {
    const tx = await paystack(env, "/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({
        email, amount: amount * 100, currency: "KES", reference: ref,
        channels: ["card", "mobile_money"],
        callback_url: url.origin + "/book",
        metadata: {
          booking_ref: ref,
          custom_fields: [
            { display_name: "Guest", variable_name: "guest", value: name },
            { display_name: "Phone", variable_name: "phone", value: phone },
            { display_name: "Stay", variable_name: "stay", value: `${room.name}, ${arrive} to ${leave} (${nights} night${nights > 1 ? "s" : ""})` },
          ],
        },
      }),
    });
    return json({ ref, amount, redirect: tx.authorization_url });
  } catch (e) {
    await env.DB.prepare("UPDATE bookings SET status='payment_failed', updated_at=? WHERE ref=?").bind(now(), ref).run();
    return bad(e.message, 502);
  }
}

async function verifyPayment(env, url) {
  const ref = str(url.searchParams.get("reference"), 40);
  if (!/^CDH-[A-Z0-9]{6}$/.test(ref)) return bad("Unknown payment reference.");
  let tx = null;
  try { tx = await paystack(env, "/transaction/verify/" + encodeURIComponent(ref)); } catch (e) { /* treat as not paid */ }
  const r = await applyPayment(env, ref, tx);
  return json({ paid: r.paid, reference: ref, message: r.message, booking: publicBooking(r.booking) });
}

async function paystackWebhook(req, env) {
  const body = await req.text();
  const sig = req.headers.get("x-paystack-signature") || "";
  if (!env.PAYSTACK_SECRET_KEY || !sameText(sig, await hmac("SHA-512", env.PAYSTACK_SECRET_KEY, body))) return new Response("bad signature", { status: 401 });
  const ev = JSON.parse(body || "{}");
  const ours = /^CDH-/.test((ev.data && ev.data.reference) || "");
  // One Paystack account serves several sites, and Paystack allows one webhook URL per mode.
  // Events for other sites are passed on unchanged (same body and signature) so they verify there.
  if (!ours && env.WEBHOOK_FORWARD_URL) {
    const fwd = await fetch(env.WEBHOOK_FORWARD_URL, { method: "POST", headers: { "content-type": "application/json", "x-paystack-signature": sig }, body });
    return new Response(fwd.ok ? "forwarded" : "forward failed", { status: fwd.ok ? 200 : 502 });
  }
  if (ev.event === "charge.success" && ours) {
    // Re-check with Paystack rather than trusting the event body alone.
    let tx = null; try { tx = await paystack(env, "/transaction/verify/" + encodeURIComponent(ev.data.reference)); } catch {}
    await applyPayment(env, ev.data.reference, tx);
  }
  return new Response("ok");
}

async function createTable(req, env) {
  const d = await readJson(req);
  const date = str(d.date, 10), time = str(d.time, 5), name = str(d.name, 120), phone = str(d.phone, 40);
  const people = Math.max(1, Math.min(12, parseInt(d.people, 10) || 0));
  if (!isDate(date) || date < today()) return bad("Check the date.");
  if (!/^\d{2}:\d{2}$/.test(time)) return bad("Pick a time.");
  if (date === today() && time < new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(11, 16)) return bad("That time has passed. Pick a later one.");
  if (!name || digits(phone).length < 9) return bad("Add your name and phone.");
  // Dishes picked on the menu page: a pre-order request, paid at the hotel. Kept short and plain.
  const meals = (Array.isArray(d.meals) ? d.meals : []).slice(0, 30).map((m) => ({
    name: str(m && m.name, 80), qty: Math.max(1, Math.min(20, parseInt(m && m.qty, 10) || 1)), price: Math.max(0, Math.min(100000, parseInt(m && m.price, 10) || 0)),
  })).filter((m) => m.name);
  const ref = makeRef("TBL");
  await env.DB.prepare("INSERT INTO tables (ref, date, time, people, name, phone, status, meals, created_at, updated_at) VALUES (?,?,?,?,?,?,'new',?,?,?)")
    .bind(ref, date, time, people, name, phone, meals.length ? JSON.stringify(meals) : null, now(), now()).run();
  return json({ ref });
}

async function createEnquiry(req, env) {
  const d = await readJson(req, 4000);
  const message = str(d.message, 1500);
  if (!message) return json({ ok: true });
  const source = ["manual", "form", "itinerary"].includes(d.source) ? d.source : "whatsapp";
  const named = source === "form" || source === "itinerary";
  if (named && (!str(d.name, 120) || str(d.phone, 40).replace(/\D/g, "").length < 9)) return bad("Add your name and a phone or WhatsApp number.");
  await env.DB.prepare("INSERT INTO enquiries (source, page, name, phone, message, status, created_at, updated_at) VALUES (?,?,?,?,?,'new',?,?)")
    .bind(source, str(d.page, 60), named ? str(d.name, 120) : "", named ? str(d.phone, 40) : "", message, now(), now()).run();
  return json({ ok: true });
}

async function subscribe(req, env) {
  const d = await readJson(req, 1000);
  const email = str(d.email, 160).toLowerCase();
  if (!emailOk(email)) return bad("Check your email address.");
  await env.DB.prepare("INSERT OR IGNORE INTO subscribers (email, created_at) VALUES (?,?)").bind(email, now()).run();
  return json({ ok: true });
}

// ---------- Admin API ----------
async function adminData(env) {
  const [b, t, e, s] = await Promise.all([
    env.DB.prepare("SELECT * FROM bookings ORDER BY created_at DESC LIMIT 500").all(),
    env.DB.prepare("SELECT * FROM tables ORDER BY date DESC, time DESC LIMIT 500").all(),
    env.DB.prepare("SELECT * FROM enquiries ORDER BY created_at DESC LIMIT 500").all(),
    env.DB.prepare("SELECT * FROM subscribers ORDER BY created_at DESC LIMIT 500").all(),
  ]);
  return json({ today: today(), rooms: ROOMS, bookings: b.results, tables: t.results, enquiries: e.results, subscribers: s.results, paystackMode: (env.PAYSTACK_SECRET_KEY || "").startsWith("sk_live_") ? "live" : "test" });
}

async function adminUpdate(req, env) {
  const d = await readJson(req);
  const note = d.staff_note == null ? null : str(d.staff_note, 2000);
  const map = {
    booking: ["bookings", "ref", STATUSES],
    table: ["tables", "ref", TABLE_STATUSES],
    enquiry: ["enquiries", "id", ENQ_STATUSES],
  }[d.kind];
  if (!map) return bad("Unknown item.");
  const [tbl, key, allowed] = map;
  if (d.status != null && !allowed.includes(d.status)) return bad("Unknown status.");
  const sets = [], vals = [];
  if (d.status != null) { sets.push("status=?"); vals.push(d.status); }
  if (note != null) { sets.push("staff_note=?"); vals.push(note); }
  if (!sets.length) return bad("Nothing to change.");
  sets.push("updated_at=?"); vals.push(now());
  const r = await env.DB.prepare(`UPDATE ${tbl} SET ${sets.join(",")} WHERE ${key}=?`).bind(...vals, d.id).run();
  if (!r.meta.changes) return bad("Not found.", 404);
  return json({ ok: true });
}

async function adminEnquiry(req, env) {
  const d = await readJson(req);
  const message = str(d.message, 1500);
  if (!message) return bad("Write what the guest asked.");
  await env.DB.prepare("INSERT INTO enquiries (source, page, name, phone, message, status, created_at, updated_at) VALUES ('manual','',?,?,?,'new',?,?)")
    .bind(str(d.name, 120), str(d.phone, 40), message, now(), now()).run();
  return json({ ok: true });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname, m = req.method;
    if (!p.startsWith("/api/")) {
      if (p === "/admin") return Response.redirect(url.origin + "/admin/", 301);
      return env.ASSETS.fetch(req);
    }
    try {
      if (m === "POST" && p === "/api/bookings") return await createBooking(req, env, url);
      if (m === "GET" && p === "/api/paystack/verify") return await verifyPayment(env, url);
      if (m === "POST" && p === "/api/paystack/webhook") return await paystackWebhook(req, env);
      if (m === "POST" && p === "/api/tables") return await createTable(req, env);
      if (m === "POST" && p === "/api/enquiries") return await createEnquiry(req, env);
      if (m === "POST" && p === "/api/subscribe") return await subscribe(req, env);
      if (m === "POST" && p === "/api/admin/login") {
        const d = await readJson(req, 500);
        if (!env.ADMIN_PASSCODE || !sameText(str(d.passcode, 200), env.ADMIN_PASSCODE)) {
          await new Promise((r) => setTimeout(r, 800));
          return bad("That passcode isn’t right.", 401);
        }
        return json({ token: await adminToken(env) });
      }
      if (p.startsWith("/api/admin/")) {
        if (!(await isAdmin(req, env))) return bad("Please sign in again.", 401);
        if (m === "GET" && p === "/api/admin/data") return await adminData(env);
        if (m === "POST" && p === "/api/admin/update") return await adminUpdate(req, env);
        if (m === "POST" && p === "/api/admin/enquiry") return await adminEnquiry(req, env);
      }
      return bad("Not found.", 404);
    } catch (e) {
      return bad(e.message || "Something went wrong.", 500);
    }
  },
};
