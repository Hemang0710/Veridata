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
    <div style={{ border: "1px solid #e5e5e5", borderRadius: 8, padding: 20, display: "grid", gap: 10 }}>
      <label style={{ fontWeight: 600 }}>Your datasets</label>
      {datasets.length === 0 ? (
        <p style={{ margin: 0, color: "#888" }}>No saved datasets yet — upload a CSV to start.</p>
      ) : (
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 6 }}>
          {datasets.map((d) => {
            const selected = d.id === selectedId;
            return (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => onSelect(d.id)}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "8px 12px",
                    borderRadius: 6,
                    cursor: "pointer",
                    border: selected ? "1px solid #2563eb" : "1px solid #ddd",
                    background: selected ? "#eff6ff" : "#fff",
                  }}
                >
                  <strong>{d.name}</strong>{" "}
                  <span style={{ color: "#888", fontSize: 14 }}>— {d.row_count} rows</span>
                </button>
                {selected && (
                  <ul style={{ margin: "6px 0 0 8px", paddingLeft: 14, fontSize: 13, color: "#777" }}>
                    {d.columns.map((c) => (
                      <li key={c.name}>
                        {c.name}: <span style={{ color: "#aaa" }}>{c.type}</span>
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
