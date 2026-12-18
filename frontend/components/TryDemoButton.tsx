// Primary landing CTA: one-click demo via anonymous sign-in, then into the app
// with the sample dataset auto-loaded (same flow as the login page's demo button).
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function TryDemoButton({ className = "" }: { className?: string }) {
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function tryDemo() {
    if (busy) return;
    setBusy(true);
    setError(null);

    const { error } = await supabase.auth.signInAnonymously();
    if (error) {
      setBusy(false);
      setError(
        /disabled|not enabled/i.test(error.message)
          ? "The demo is currently unavailable. Please create an account."
          : error.message,
      );
      return;
    }
    router.push("/app");
    router.refresh();
  }

  return (
    <div className="grid gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => void tryDemo()}
        className={
          "inline-flex items-center justify-center rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60 " +
          className
        }
      >
        {busy ? "Starting the demo…" : "Try the demo"}
      </button>
      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
