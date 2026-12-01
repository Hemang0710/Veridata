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
    <div style={{ border: "1px solid #e5e5e5", borderRadius: 8, padding: 20, display: "grid", gap: 8 }}>
      <label style={{ fontWeight: 600 }}>Recent questions</label>
      {error && <p style={{ margin: 0, color: "#991b1b" }}>{error}</p>}
      {!error && items.length === 0 ? (
        <p style={{ margin: 0, color: "#888" }}>No questions yet for this dataset.</p>
      ) : (
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 6 }}>
          {items.map((h) => (
            <li
              key={h.id}
              style={{ fontSize: 14, display: "flex", justifyContent: "space-between", gap: 12 }}
            >
              <span>{h.question}</span>
              <span style={{ color: "#888", whiteSpace: "nowrap" }}>
                {confidenceLabel(h.confidence, h.abstained)} · {new Date(h.created_at).toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
