const API_ORIGIN = "https://api.zurilogisticsgroup.co.za";

export async function onRequest({ request, env }) {
  const upstream = (env.ZURI_API_ORIGIN || API_ORIGIN).replace(/\/$/, "");
  const incoming = new URL(request.url);
  const target = new URL(upstream + incoming.pathname + incoming.search);
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("cf-connecting-ip");

  try {
    const response = await fetch(new Request(target.toString(), {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
      redirect: "manual"
    }));
    const out = new Response(response.body, response);
    out.headers.set("Cache-Control", "no-store");
    return out;
  } catch (error) {
    console.error("Zuri Python API proxy failed", error);
    return Response.json(
      { ok: false, error: "Zuri account service is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
