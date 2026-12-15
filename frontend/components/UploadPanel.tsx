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
    <div className="grid gap-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
      <label className="text-sm font-semibold">Upload a CSV</label>
      <input
        type="file"
        accept=".csv,text/csv"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
        className="block w-full text-sm text-gray-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-accent file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-accent-hover disabled:opacity-60 dark:text-gray-300"
      />
      {busy && <p className="text-sm text-gray-500 dark:text-gray-400">Uploading…</p>}
      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
