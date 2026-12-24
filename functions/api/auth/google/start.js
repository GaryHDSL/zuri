const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
export async function onRequestGet({ request, env }) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return Response.redirect(new URL("/account?google_error=unavailable", request.url).toString(), 302);
  }
  const origin = new URL(request.url).origin;
  const redirectUri = new URL("/api/auth/google/callback", origin).toString();
  const state = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account"
  });
  const headers = new Headers({
    "cache-control": "no-store",
    "set-cookie": `zuri_google_oauth=${state}.${verifier}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google; Max-Age=600`
  });
  return new Response(null, { status: 302, headers: { ...Object.fromEntries(headers), location: "https://accounts.google.com/o/oauth2/v2/auth?" + params.toString() } });
}
