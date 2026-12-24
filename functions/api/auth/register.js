import { getUsersDb } from "../_db.js";
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const clean = (v, n) => typeof v === "string" ? v.trim().slice(0, n) : "";
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
const cookie = (token, maxAge) => `zuri_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
async function digest(token) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))); }
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 210000 }, key, 256));
}
export async function onRequestPost({ request, env }) {
  if (!getUsersDb(env)) return json({ ok: false, error: "Database is not configured." }, 503);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  let body; try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  const name = clean(body.name, 120), email = clean(body.email, 254).toLowerCase(), password = typeof body.password === "string" ? body.password : "";
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 200) {
    return json({ ok: false, error: "Enter your name, a valid email and a password of at least 12 characters." }, 400);
  }
  if (env.ADMIN_EMAIL && email === env.ADMIN_EMAIL.trim().toLowerCase()) return json({ ok: false, error: "This email is reserved for administrator setup." }, 403);
  const id = crypto.randomUUID(), salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await passwordHash(password, salt), token = hex(crypto.getRandomValues(new Uint8Array(32)));
  try {
    await getUsersDb(env).batch([
      getUsersDb(env).prepare("INSERT INTO users (id,name,email,password_hash,password_salt) VALUES (?,?,?,?,?)").bind(id,name,email,hash,salt),
      getUsersDb(env).prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,datetime('now','+7 days'))").bind(await digest(token),id)
    ]);
    return json({ ok: true, user: { id, name, email, is_admin: !!env.ADMIN_EMAIL && email === env.ADMIN_EMAIL.trim().toLowerCase() } }, 201, { "set-cookie": cookie(token, 604800) });
  } catch (error) {
    console.error("Zuri account registration failed", error);
    const message = String(error || "");
    if (message.toLowerCase().includes("unique")) return json({ ok: false, error: "An account with this email already exists. Please sign in." }, 409);
    return json({ ok: false, error: "We could not create your account. Please contact Zuri support and try again later." }, 500);
  }
}
