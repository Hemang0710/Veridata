// Public landing page. Logged-out visitors see this at "/"; the middleware sends
// anyone with a session straight to the app at "/app". Server component — the only
// interactive island is <TryDemoButton> (anonymous sign-in). Reuses the app's
// Tailwind design language and the real <AnswerCard> as proof of the abstain behavior.

import Link from "next/link";

import AnswerCard from "@/components/AnswerCard";
import TryDemoButton from "@/components/TryDemoButton";
import type { AskResponse } from "@/lib/api";

const GITHUB_URL = "https://github.com/Hemang0710/Veridata";
// TODO: replace with your real LinkedIn profile URL.
const LINKEDIN_URL = "https://www.linkedin.com/";

// The hero proof: a genuine abstained answer, rendered by the same component the
// app uses. "Average age" has no matching column, so Veridata declines to guess.
const DEMO_ABSTAINED: AskResponse = {
  answer: { columns: [], rows: [] },
  sql: "SELECT avg(age) AS average_age FROM data",
  confidence: "low",
  abstained: true,
  reason:
    "No column in this dataset measures age — the closest is a hire date, which is tenure, not age. I can't answer this reliably, so I'm not going to guess.",
  checks: [
    { name: "SQL executed", passed: true, detail: "ran read-only against DuckDB" },
    { name: "Result shape", passed: true, detail: "1 row, 1 column" },
    { name: "Consistency", passed: true, detail: "matches an alternate query" },
    { name: "Judge", passed: false, detail: "answer doesn't match the question's intent" },
  ],
  chart: null,
  trace_id: "demo00000000000000000000000000ab",
};

function Step({ n, title, body }: { n: number; title: string; body: string }) {
  return (
    <div className="grid gap-2 rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-gray-800 dark:bg-gray-900">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent/10 text-sm font-semibold text-accent">
        {n}
      </span>
      <h3 className="font-semibold tracking-tight">{title}</h3>
      <p className="text-sm text-gray-500 dark:text-gray-400">{body}</p>
    </div>
  );
}

function Differentiator({ title, body }: { title: string; body: string }) {
  return (
    <div className="grid gap-1.5">
      <h3 className="font-semibold tracking-tight">{title}</h3>
      <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-400">{body}</p>
    </div>
  );
}

export default function Landing() {
  return (
    <div className="flex min-h-screen flex-col">
      {/* Nav */}
      <header className="border-b border-gray-200 bg-white/80 backdrop-blur dark:border-gray-800 dark:bg-gray-950/80">
        <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <span className="text-lg font-semibold tracking-tight">Veridata</span>
          <Link
            href="/login"
            className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            Sign in
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid max-w-5xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:gap-12 lg:py-24">
          <div className="grid gap-6">
            <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
              An AI data analyst that tells you when it isn&apos;t sure.
            </h1>
            <p className="max-w-xl text-lg text-gray-600 dark:text-gray-400">
              Ask questions over your CSV in plain English. Veridata writes the SQL, checks its
              own answer, and abstains when it can&apos;t vouch for it — so a wrong answer never
              gets to look like a right one.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <TryDemoButton />
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-lg border border-gray-300 px-5 py-3 text-sm font-semibold text-gray-700 transition-colors hover:border-gray-400 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:border-gray-600 dark:hover:bg-gray-800"
              >
                Sign in
              </Link>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              The demo needs no signup — it loads a sample dataset so you can ask a verified
              question right away.
            </p>
          </div>

          {/* Proof: the real abstained answer card */}
          <div className="grid gap-2">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              <span className="font-medium text-gray-700 dark:text-gray-300">You ask:</span> “What
              is the average age?”
            </p>
            <AnswerCard res={DEMO_ABSTAINED} />
          </div>
        </section>

        {/* The problem */}
        <section className="border-t border-gray-200 bg-gray-50/60 dark:border-gray-800 dark:bg-gray-900/30">
          <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Confidently wrong is worse than &ldquo;I don&apos;t know&rdquo;.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-gray-600 dark:text-gray-400">
              Text-to-SQL tools are confidently wrong a meaningful fraction of the time. They
              invent a column, misread your intent, and hand back a number with no warning. For
              analysis you actually act on, an answer that looks right but isn&apos;t is the most
              expensive kind. Veridata verifies every answer and abstains when it can&apos;t vouch
              for it.
            </p>
          </div>
        </section>

        {/* How it works */}
        <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">How it works</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <Step
              n={1}
              title="Upload a CSV"
              body="Drop in your data. Veridata reads the schema and a few sample rows — never the whole dataset."
            />
            <Step
              n={2}
              title="Ask in plain English"
              body="“What's the average salary by department?” No SQL required."
            />
            <Step
              n={3}
              title="Get a verified answer"
              body="A result with a confidence level and the SQL behind it — or an honest “I'm not sure.”"
            />
          </div>
        </section>

        {/* What makes it different */}
        <section className="border-t border-gray-200 bg-gray-50/60 dark:border-gray-800 dark:bg-gray-900/30">
          <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              What makes it different
            </h2>
            <div className="mt-8 grid gap-8 sm:grid-cols-3">
              <Differentiator
                title="A verification layer"
                body="Every answer is re-checked — consistency against an alternate query plus an LLM judge — before you ever see it. Correctness is the product, not a feature."
              />
              <Differentiator
                title="It abstains"
                body="When the checks don't pass, Veridata says so and declines to answer, instead of guessing and hoping you don't notice."
              />
              <Differentiator
                title="Measured, not claimed"
                body="On a 15-question eval, the verification layer cut confidently-wrong answers from 40% to under 7% — while still answering most questions it can."
              />
            </div>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 inline-flex items-center gap-1.5 text-sm font-medium text-accent transition-colors hover:text-accent-hover"
            >
              View the source and eval harness on GitHub
              <span aria-hidden="true">→</span>
            </a>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-gray-200 dark:border-gray-800">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 py-8 text-sm text-gray-500 sm:flex-row sm:px-6 dark:text-gray-400">
          <span>© {new Date().getFullYear()} Veridata</span>
          <div className="flex items-center gap-5">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-accent"
            >
              GitHub
            </a>
            <a
              href={LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-accent"
            >
              LinkedIn
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
