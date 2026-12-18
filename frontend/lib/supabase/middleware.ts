// Session refresh + route gating (spec 007 task 3; landing page added later).
// Runs on every request: refreshes the Supabase auth cookies (so the session
// doesn't silently expire) and gates the app behind a login. Public routes are
// the landing ("/") and "/login"; everything else (the app at "/app") requires a
// session. A logged-out visitor to a gated route is sent to /login; a logged-in
// visitor on the landing or /login is sent into the app.

import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

type CookieToSet = { name: string; value: string; options: CookieOptions };

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // getUser() revalidates the token with Supabase — don't trust getSession() here.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isLanding = path === "/";
  const isLoginRoute = path.startsWith("/login");
  const isPublic = isLanding || isLoginRoute;

  // Logged-out visitors may see the public routes; everything else needs a login.
  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Logged-in visitors skip the marketing surfaces and land in the app.
  if (user && isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/app";
    return NextResponse.redirect(url);
  }

  return response;
}
