// Read-only "Recent questions" for the selected dataset (spec 007). Refetches
// when the dataset changes or `refreshKey` bumps (after a new answer).
"use client";

import { useEffect, useState } from "react";

import { ApiError, listHistory, type HistoryItem } from "@/lib/api";

/** Map the stored numeric confidence back to a label for display. */
function confidenceLabel(confidence: number | null, abstained: boolean): string {
  if (abstained) return "abstained";
  if (confidence === null) return "—";
  if (confidence >= 0.75) return "high";
  if (confidence >= 0.25) return "medium";
  return "low";
}

export default function HistoryPanel({
  datasetId,
  refreshKey,
}: {
  datasetId: string;
  refreshKey: number;
}) {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listHistory(datasetId)
      .then((rows) => {
        if (active) {
          setItems(rows);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : "Could not load history.");
      });
    return () => {
      active = false;
    };
  }, [datasetId, refreshKey]);

  return (
    <div className="grid gap-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
      <label className="text-sm font-semibold">Recent questions</label>
      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
      {!error && items.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">No questions yet for this dataset.</p>
      ) : (
        <ul className="grid list-none gap-0 divide-y divide-gray-100 p-0 dark:divide-gray-800">
          {items.map((h) => (
            <li key={h.id} className="flex justify-between gap-3 py-2 text-sm first:pt-0 last:pb-0">
              <span className="min-w-0 truncate">{h.question}</span>
              <span className="whitespace-nowrap text-gray-500 dark:text-gray-400">
                {confidenceLabel(h.confidence, h.abstained)} ·{" "}
                {new Date(h.created_at).toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
