import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

// Render the whole app dynamically: every route is auth-gated and builds the
// Supabase browser client during render, which needs env vars that are absent at
// build time (e.g. CI). Route segment config is only honored in Server Components,
// so the page-level `dynamic` exports are ignored for the "use client" pages —
// setting it here on the (server) root layout is what actually prevents prerender.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Veridata",
  description: "Ask questions over your CSV and see the SQL that answered them.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, padding: 24 }}>
        {children}
      </body>
    </html>
  );
}
