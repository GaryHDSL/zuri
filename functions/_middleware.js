import { getSession } from "./api/_auth.js";

const protectedPages = new Set([
  "/admin.html",
  "/admin",
  "/dashboard.html",
  "/dashboard",
  "/account-security.html"
]);

function redirect(request, path) {
  const url = new URL(path, request.url);
  return new Response(null, {
    status: 302,
    headers: {
      location: url.toString(),
      "cache-control": "no-store, no-cache, must-revalidate"
    }
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  const pathname = new URL(request.url).pathname;

  if (!protectedPages.has(pathname)) {
    return context.next();
  }

  let session;
  try {
    session = await getSession(request, env);
  } catch (error) {
    console.error("Zuri protected-page session check failed", {
      path: pathname,
      name: error?.name || "Error"
    });
    return new Response("Zuri account verification is temporarily unavailable. Please try again.", {
      status: 503,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store"
      }
    });
  }

  if (!session) {
    return redirect(request, "/account.html");
  }

  const email = String(session.user.email || "").trim().toLowerCase();
  const adminEmail = String(env.ADMIN_EMAIL || "").trim().toLowerCase();
  const isAdmin = !!adminEmail && email === adminEmail;

  if ((pathname === "/admin.html" || pathname === "/admin") && !isAdmin) {
    return redirect(request, "/dashboard.html");
  }

  if ((pathname === "/dashboard.html" || pathname === "/dashboard") && isAdmin) {
    return redirect(request, "/admin.html");
  }

  return context.next();
}
