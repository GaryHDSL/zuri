import { getUsersDb } from "../_db.js";
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const clean = (v, n) => typeof v === "string" ? v.trim().slice(0, n) : "";
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
async function digest(value) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))); }
export async function onRequestPost({ request, env }) {
  if (!getUsersDb(env)) return json({ ok: false, error: "Password recovery is temporarily unavailable." }, 503);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  let body; try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  const email = clean(body.email, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: true, message: "If an account exists for that email, a password reset link will be sent shortly." });
  // Do not reveal whether the email exists.
  const generic = { ok: true, message: "If an account exists for that email, a password reset link will be sent shortly." };
  if (!env.RESEND_API_KEY) return json({ ok: false, error: "Password recovery email is not configured yet." }, 503);
  const user = await getUsersDb(env).prepare("SELECT id,email,name FROM users WHERE email = ? COLLATE NOCASE").bind(email).first();
  if (!user) return json(generic);
  const recent = await getUsersDb(env).prepare("SELECT id FROM password_reset_tokens WHERE user_id = ? AND created_at > datetime('now','-1 minute') LIMIT 1").bind(user.id).first();
  if (recent) return json(generic);
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await digest(token);
  await getUsersDb(env).prepare("UPDATE password_reset_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL").bind(user.id).run();
  await getUsersDb(env).prepare("INSERT INTO password_reset_tokens (id,user_id,token_hash,expires_at) VALUES (?,?,?,datetime('now','+30 minutes'))").bind(crypto.randomUUID(),user.id,tokenHash).run();
  const resetUrl = new URL("/reset-password.html", request.url);
  resetUrl.searchParams.set("token", token);
  const subject = "Reset your Zuri account password";
  const text = `Hello ${user.name || "there"},\n\nWe received a request to reset your Zuri account password. Use this one-time link within 30 minutes:\n${resetUrl.href}\n\nIf you did not request this, you can ignore this email. Your password will not change.\n\nZuri Logistics Group`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#102b45"><h2>Reset your Zuri password</h2><p>Hello ${String(user.name || "there").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))},</p><p>We received a request to reset your Zuri account password.</p><p><a href="${resetUrl.href}" style="display:inline-block;background:#ffbd19;color:#061d34;padding:13px 20px;border-radius:7px;text-decoration:none;font-weight:bold">Reset password</a></p><p>This one-time link expires in 30 minutes.</p><p>If you did not request this, ignore this email. Your password will not change.</p><p>Zuri Logistics Group</p></div>`;
  try {
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "authorization": `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: "Zuri Logistics Group <reset@zurilogisticsgroup.co.za>", to: [user.email], subject, text, html })
    });
    const result = await sent.json().catch(() => ({}));
    if (!sent.ok || result.error) {
      await getUsersDb(env).prepare("UPDATE password_reset_tokens SET used_at = datetime('now') WHERE token_hash = ?").bind(tokenHash).run();
      return json({ ok: false, error: "We could not send the reset email. Please try again later." }, 502);
    }
  } catch {
    await getUsersDb(env).prepare("UPDATE password_reset_tokens SET used_at = datetime('now') WHERE token_hash = ?").bind(tokenHash).run();
    return json({ ok: false, error: "We could not send the reset email. Please try again later." }, 502);
  }
  return json(generic);
}
