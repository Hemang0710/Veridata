// Renders an /ask result, trust signals first (spec 004 task 4/5). The
// confidence verdict is the hero banner; SQL, rows, and checks live in a
// collapsible "show your work" panel. Thin client: shows what the API returns,
// never recomputes confidence or checks.

import Chart from "@/components/Chart";
import type { AskResponse, Check, Confidence } from "@/lib/api";

type Verdict = Confidence | "abstained";

// One banner style per verdict: high = green, medium = amber, low/abstained = red.
const VERDICT: Record<Verdict, { label: string; banner: string; icon: IconName }> = {
  high: {
    label: "High confidence",
    banner:
      "border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/40 dark:text-green-300",
    icon: "check",
  },
  medium: {
    label: "Medium confidence",
    banner:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300",
    icon: "warn",
  },
  low: {
    label: "Low confidence",
    banner:
      "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300",
    icon: "x",
  },
  abstained: {
    label: "Abstained",
    banner:
      "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300",
    icon: "pause",
  },
};

type IconName = "check" | "warn" | "x" | "pause";

// Inline heroicons-outline paths — no icon dependency.
const ICON_PATH: Record<IconName, string> = {
  check: "M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  warn: "M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z",
  x: "m9.75 9.75 4.5 4.5m0-4.5-4.5 4.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  pause: "M15 12H9m12 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
};

function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={ICON_PATH[name]} />
    </svg>
  );
}

function VerdictBanner({ verdict }: { verdict: Verdict }) {
  const v = VERDICT[verdict];
  return (
    <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${v.banner}`}>
      <Icon name={v.icon} className="h-6 w-6 shrink-0" />
      <span className="text-lg font-semibold tracking-tight">{v.label}</span>
    </div>
  );
}

// Presentation only: round floats to a readable precision (≤4 decimals, trailing
// zeros trimmed). Integers, non-numeric strings, dates, etc. pass through unchanged.
// Handles numeric strings too, in case a Decimal arrives serialized as text.
function formatValue(v: unknown): string {
  const n =
    typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (Number.isFinite(n) && !Number.isInteger(n)) return String(Number(n.toFixed(4)));
  return String(v);
}

function ResultTable({ columns, rows }: { columns: string[]; rows: unknown[][] }) {
  if (rows.length === 0) return <p className="text-sm text-gray-500 dark:text-gray-400">No rows.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table className="w-full border-collapse text-sm">
        <thead className="bg-gray-50 dark:bg-gray-800/60">
          <tr>
            {columns.map((c) => (
              <th
                key={c}
                className="border-b border-gray-200 px-3 py-2 text-left font-semibold dark:border-gray-700"
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="odd:bg-white even:bg-gray-50/50 dark:odd:bg-gray-900 dark:even:bg-gray-800/30">
              {row.map((v, j) => (
                <td key={j} className="border-b border-gray-100 px-3 py-2 dark:border-gray-800">
                  {formatValue(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CheckRow({ check }: { check: Check }) {
  return (
    <li className="flex items-start gap-2">
      <Icon
        name={check.passed ? "check" : "x"}
        className={`mt-0.5 h-4 w-4 shrink-0 ${check.passed ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
      />
      <span>
        <span className="font-medium">{check.name}</span>
        {check.detail && (
          <span className="text-gray-500 dark:text-gray-400"> — {check.detail}</span>
        )}
      </span>
    </li>
  );
}

function ShowYourWork({ res }: { res: AskResponse }) {
  return (
    <details className="group mt-1 rounded-lg border border-gray-200 dark:border-gray-700">
      <summary className="cursor-pointer select-none px-4 py-2.5 text-sm font-medium text-gray-700 marker:content-[''] hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800">
        <span className="inline-block transition-transform group-open:rotate-90">▸</span> Show your work
      </summary>
      <div className="grid gap-4 border-t border-gray-200 p-4 dark:border-gray-700">
        <section className="grid gap-1.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            SQL
          </h4>
          <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 font-mono text-xs leading-relaxed text-gray-100 dark:bg-gray-950 dark:ring-1 dark:ring-gray-800">
            {res.sql}
          </pre>
        </section>
        <section className="grid gap-1.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Result
          </h4>
          <ResultTable columns={res.answer.columns} rows={res.answer.rows} />
        </section>
        <section className="grid gap-1.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Checks
          </h4>
          <ul className="grid list-none gap-1.5 p-0 text-sm">
            {res.checks.map((c) => (
              <CheckRow key={c.name} check={c} />
            ))}
          </ul>
        </section>
        <p className="font-mono text-xs text-gray-400 dark:text-gray-500">trace id: {res.trace_id}</p>
      </div>
    </details>
  );
}

/** Concise answer: a single cell is shown big; otherwise a shape summary. */
function AnswerValue({ columns, rows }: { columns: string[]; rows: unknown[][] }) {
  if (rows.length === 0) return null;
  if (rows.length === 1 && columns.length === 1) {
    return <div className="text-3xl font-bold tracking-tight">{formatValue(rows[0][0])}</div>;
  }
  return (
    <div className="text-base text-gray-600 dark:text-gray-400">
      {rows.length} rows × {columns.length} columns
    </div>
  );
}

export default function AnswerCard({ res }: { res: AskResponse }) {
  const verdict: Verdict = res.abstained ? "abstained" : res.confidence;
  return (
    <div className="grid gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
      <VerdictBanner verdict={verdict} />
      {res.reason &&
        (res.abstained ? (
          // Calm callout, not an alarming error.
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-300">
            {res.reason}
          </div>
        ) : (
          <p className="text-sm text-gray-600 dark:text-gray-400">{res.reason}</p>
        ))}
      <AnswerValue columns={res.answer.columns} rows={res.answer.rows} />
      <Chart spec={res.chart} />
      <ShowYourWork res={res} />
    </div>
  );
}
