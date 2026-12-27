import { getSession } from "./api/_auth.js";

const publicPages = new Set([
  "/",
  "/index.html",
  "/contact.html",
  "/account.html",
  "/reset-password.html"
]);
const adminPages = new Set(["/admin.html", "/admin"]);
const dashboardPages = new Set(["/dashboard.html", "/dashboard"]);
const staticExtensions = /\.(?:css|js|mjs|map|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|otf|pdf|xml|txt|webmanifest|mp4|webm|avif)$/i;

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

function restrictVisitorNavigation(response) {
  const script = `<script>
  (() => {
    const allowed = new Set(["/", "/index.html", "/contact.html", "/account.html", "/reset-password.html"]);
    const isAllowed = (href) => {
      if (!href || href.startsWith("#") || /^(mailto:|tel:|sms:|javascript:)/i.test(href)) return true;
      try {
        const url = new URL(href, location.origin);
        return url.origin !== location.origin || allowed.has(url.pathname);
      } catch (_) { return false; }
    };
    document.querySelectorAll("a[href]").forEach((link) => {
      if (isAllowed(link.getAttribute("href"))) return;
      link.hidden = true;
      link.setAttribute("aria-hidden", "true");
      link.setAttribute("tabindex", "-1");
    });
    document.querySelectorAll("nav, footer").forEach((region) => {
      const links = region.querySelectorAll("a[href]");
      const visible = Array.from(links).filter((link) => !link.hidden);
      if (!visible.length) region.hidden = true;
    });
  })();
  </script>`;
  return new HTMLRewriter()
    .on("body", { element(element) { element.append(script, { html: true }); } })
    .transform(response);
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const pathname = url.pathname;

  // API endpoints enforce their own authentication and authorization.
  // Static assets are not pages and should remain directly cacheable.
  if (pathname.startsWith("/api/") || staticExtensions.test(pathname)) {
    return context.next();
  }

  let session;
  try {
    session = await getSession(request, env);
  } catch (error) {
    console.error("Zuri page access session check failed", {
      path: pathname,
      name: error?.name || "Error"
    });
    if (!publicPages.has(pathname)) {
      return new Response("Zuri account verification is temporarily unavailable. Please try again.", {
        status: 503,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store"
        }
      });
    }
    return context.next();
  }

  if (!session) {
    if (!publicPages.has(pathname)) return redirect(request, "/account.html");
    const response = await context.next();
    const contentType = response.headers.get("content-type") || "";
    return contentType.includes("text/html") ? restrictVisitorNavigation(response) : response;
  }

  const email = String(session.user.email || "").trim().toLowerCase();
  const adminEmail = String(env.ADMIN_EMAIL || "").trim().toLowerCase();
  const isAdmin = !!adminEmail && email === adminEmail;

  if (adminPages.has(pathname) && !isAdmin) {
    return redirect(request, "/dashboard.html");
  }
  if (dashboardPages.has(pathname) && isAdmin) {
    return redirect(request, "/admin.html");
  }

  return context.next();
}
