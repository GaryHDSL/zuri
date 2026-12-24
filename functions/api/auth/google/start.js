const APP_ORIGIN = "https://zurilogisticsgroup.co.za";
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");

export async function onRequestGet({ request, env }) {
  const requestUrl = new URL(request.url);
  // Keep the OAuth state cookie, authorization request, and callback on one host.
  if (requestUrl.origin !== APP_ORIGIN) {
    return Response.redirect(new URL("/api/auth/google/start", APP_ORIGIN).toString(), 302);
  }
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return Response.redirect(new URL("/account?google_error=unavailable", APP_ORIGIN).toString(), 302);
  }

  const redirectUri = new URL("/api/auth/google/callback", APP_ORIGIN).toString();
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
  return new Response(null, {
    status: 302,
    headers: {
      "cache-control": "no-store",
      "set-cookie": `zuri_google_oauth=${state}.${verifier}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google; Max-Age=600`,
      location: "https://accounts.google.com/o/oauth2/v2/auth?" + params.toString()
    }
  });
}
