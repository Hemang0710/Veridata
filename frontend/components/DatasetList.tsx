// The user's saved datasets (spec 007). Click one to select it and ask without
// re-uploading. Presentational: the page owns the list + selection state.
"use client";

import type { Dataset } from "@/lib/api";

export default function DatasetList({
  datasets,
  selectedId,
  onSelect,
}: {
  datasets: Dataset[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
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
            return (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => onSelect(d.id)}
                  className={
                    "flex w-full items-baseline justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors " +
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
    </div>
  );
}
