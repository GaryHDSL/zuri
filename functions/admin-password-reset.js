export async function onRequestGet({ request }) {
  const target = new URL("/account.html", request.url);
  target.searchParams.set("mode", "forgot");
  return new Response(null, {
    status: 302,
    headers: {
      "location": target.toString(),
      "cache-control": "no-store"
    }
  });
}
