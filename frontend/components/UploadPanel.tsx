// Pick a CSV and upload it (spec 004 task 3). The loaded dataset's columns/row
// count are shown by the page's dataset list once it's selected.
"use client";

import { useState } from "react";

import { ApiError, upload, type UploadResponse } from "@/lib/api";

export default function UploadPanel({ onUploaded }: { onUploaded: (res: UploadResponse) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      onUploaded(await upload(file));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ border: "1px solid #e5e5e5", borderRadius: 8, padding: 20, display: "grid", gap: 12 }}>
      <label style={{ fontWeight: 600 }}>Upload a CSV</label>
      <input
        type="file"
        accept=".csv,text/csv"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
      {busy && <p style={{ margin: 0, color: "#888" }}>Uploading…</p>}
      {error && <p style={{ margin: 0, color: "#991b1b" }}>{error}</p>}
    </div>
  );
}
