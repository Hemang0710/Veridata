// Sign up / log in (spec 007 task 3). Email + password via Supabase. The
// middleware sends logged-out visitors here and bounces them back to the app
// once a session exists.
"use client";

// Creates the Supabase browser client during render, so it must not be statically
// prerendered at build time (where the env vars may be absent). Render on demand.
export const dynamic = "force-dynamic";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Mode = "login" | "signup";

export default function LoginPage() {
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();

  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const { data, error } =
      mode === "login"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });

    setBusy(false);

    if (error) {
      setError(error.message);
      return;
    }
    // Sign up with email confirmation on returns no session until confirmed.
    if (mode === "signup" && !data.session) {
      setNotice("Check your email to confirm your account, then log in.");
      setMode("login");
      return;
    }
    router.push("/app");
    router.refresh();
  }

  // One-click demo: anonymous sign-in (no signup). RLS already scopes data to
  // the anonymous user, so the app works exactly as a real account would.
  async function tryDemo() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const { error } = await supabase.auth.signInAnonymously();
    setBusy(false);

    if (error) {
      setError(
        /disabled|not enabled/i.test(error.message)
          ? "The demo is currently unavailable (anonymous sign-ins are disabled). Please create an account."
          : error.message,
      );
      return;
    }
    router.push("/app");
    router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-4 py-16">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Veridata</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {mode === "login" ? "Log in to your account." : "Create an account."}
        </p>
      </div>

      <form
        onSubmit={(e) => void submit(e)}
        className="grid gap-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900"
      >
        <input
          type="email"
          required
          value={email}
          placeholder="you@example.com"
          autoComplete="email"
          onChange={(e) => setEmail(e.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none transition-colors placeholder:text-gray-400 focus:border-accent focus:ring-2 focus:ring-accent/20 dark:border-gray-700 dark:bg-gray-900"
        />
        <input
          type="password"
          required
          minLength={6}
          value={password}
          placeholder="Password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          onChange={(e) => setPassword(e.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none transition-colors placeholder:text-gray-400 focus:border-accent focus:ring-2 focus:ring-accent/20 dark:border-gray-700 dark:bg-gray-900"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? "…" : mode === "login" ? "Log in" : "Sign up"}
        </button>

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}
        {notice && (
          <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950/40 dark:text-green-300">
            {notice}
          </p>
        )}
      </form>

      <div className="grid gap-3">
        <div className="flex items-center gap-3 text-xs text-gray-400">
          <span className="h-px flex-1 bg-gray-200 dark:bg-gray-800" />
          or
          <span className="h-px flex-1 bg-gray-200 dark:bg-gray-800" />
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void tryDemo()}
          className="rounded-lg border-2 border-accent px-4 py-2.5 text-sm font-semibold text-accent transition-colors hover:bg-accent hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? "…" : "Try the demo — no signup"}
        </button>
        <p className="text-center text-xs text-gray-500 dark:text-gray-400">
          Loads a sample dataset so you can ask a verified question right away.
        </p>
      </div>

      <button
        type="button"
        onClick={() => {
          setMode(mode === "login" ? "signup" : "login");
          setError(null);
          setNotice(null);
        }}
        className="justify-self-start text-sm font-medium text-accent hover:text-accent-hover"
      >
        {mode === "login" ? "Need an account? Sign up" : "Have an account? Log in"}
      </button>
    </main>
  );
}
