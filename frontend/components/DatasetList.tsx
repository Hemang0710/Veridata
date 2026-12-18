// The user's saved datasets (spec 007). Click one to select it and ask without
// re-uploading. Presentational: the page owns the list + selection state; delete
// calls back to the page, which updates the list and clears any stale selection.
"use client";

import { useState } from "react";

import { ApiError, type Dataset } from "@/lib/api";

export default function DatasetList({
  datasets,
  selectedId,
  onSelect,
  onDelete,
}: {
  datasets: Dataset[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await onDelete(id);
      setConfirmingId(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't delete the dataset.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="grid gap-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
      <label className="text-sm font-semibold">Your datasets</label>
      {datasets.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          No saved datasets yet — upload a CSV to start.
        </p>
      ) : (
        <ul className="grid list-none gap-2 p-0">
          {datasets.map((d) => {
            const selected = d.id === selectedId;
            const confirming = d.id === confirmingId;
            const busy = d.id === busyId;
            return (
              <li key={d.id}>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelect(d.id)}
                    className={
                      "flex flex-1 items-baseline justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors " +
                      (selected
                        ? "border-accent bg-accent/5 dark:bg-accent/10"
                        : "border-gray-200 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:hover:border-gray-600 dark:hover:bg-gray-800")
                    }
                  >
                    <span className="truncate font-medium">{d.name}</span>
                    <span className="whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
                      {d.row_count.toLocaleString()} rows
                    </span>
                  </button>
                  {confirming ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void remove(d.id)}
                        disabled={busy}
                        className="rounded-lg bg-red-600 px-2.5 py-2 text-xs font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                      >
                        {busy ? "…" : "Delete"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingId(null)}
                        disabled={busy}
                        className="rounded-lg border border-gray-200 px-2.5 py-2 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Delete ${d.name}`}
                      title="Delete dataset"
                      onClick={() => {
                        setError(null);
                        setConfirmingId(d.id);
                      }}
                      className="rounded-lg border border-gray-200 p-2 text-gray-400 transition-colors hover:border-red-300 hover:text-red-600 dark:border-gray-700 dark:hover:border-red-800 dark:hover:text-red-400"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        className="h-4 w-4"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M6 7h12M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m-1 0v12a1 1 0 01-1 1H8a1 1 0 01-1-1V7h10z"
                        />
                      </svg>
                    </button>
                  )}
                </div>
                {selected && (
                  <ul className="mt-2 ml-2 grid list-none gap-0.5 border-l border-gray-200 pl-3 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
                    {d.columns.map((c) => (
                      <li key={c.name}>
                        {c.name}: <span className="text-gray-400 dark:text-gray-500">{c.type}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
