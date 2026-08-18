import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isCashierAllowedPath } from "@/lib/cashier-access";

// Proxy (Next.js's renamed middleware convention) always runs on the
// Node.js runtime, which is what makes it safe to import `@/lib/auth` here
// — it pulls in Prisma (via the Credentials provider's `authorize()`),
// which needs Node-only modules (fs/net/tls) unavailable on Edge.

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const session = req.auth;

  // No session: let the (dashboard) layout's own server-side check handle
  // the redirect to /login — avoids duplicating that logic here.
  if (!session?.user) {
    return NextResponse.next();
  }

  if (session.user.role === "CASHIER" && !isCashierAllowedPath(pathname)) {
    return NextResponse.redirect(new URL("/pos", req.url));
  }

  // Forwarded so the (dashboard) layout's own independent role check (a
  // second, redundant enforcement point — see its comment) knows the
  // current path without relying on client-only APIs like usePathname().
  const forwardedHeaders = new Headers(req.headers);
  forwardedHeaders.set("x-pathname", pathname);
  return NextResponse.next({ request: { headers: forwardedHeaders } });
});

export const config = {
  matcher: ["/dashboard/:path*"],
};
