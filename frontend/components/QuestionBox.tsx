// Ask a question over the uploaded dataset, with a loading state (spec 004 task 4).
"use client";

import { useState } from "react";

import { ApiError, ask, type AskResponse } from "@/lib/api";

export default function QuestionBox({
  datasetId,
  onAnswer,
  suggestions = [],
  initialQuestion = "",
}: {
  datasetId: string | null;
  onAnswer: (res: AskResponse) => void;
  // Clickable chips that fill the box; `initialQuestion` pre-fills it. The parent
  // remounts this component per dataset (key), so these apply as fresh state.
  suggestions?: string[];
  initialQuestion?: string;
}) {
  const [question, setQuestion] = useState(initialQuestion);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const disabled = !datasetId; // no dataset uploaded yet

  async function submit() {
    const q = question.trim();
    if (!q || loading) return;
    if (!datasetId) {
      setError("Upload a CSV first.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      onAnswer(await ask(datasetId, q));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Request failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex gap-2">
        <input
          type="text"
          value={question}
          disabled={disabled || loading}
          placeholder={disabled ? "Upload a CSV first" : "Ask a question…"}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void submit();
          }}
          className="flex-1 rounded-xl border border-gray-300 bg-white px-4 py-3 text-base shadow-sm outline-none transition-colors placeholder:text-gray-400 focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:bg-gray-50 disabled:text-gray-400 dark:border-gray-700 dark:bg-gray-900 dark:disabled:bg-gray-900/50"
        />
        <button
          type="button"
          onClick={() => void submit()}
          disabled={disabled || loading || !question.trim()}
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 font-medium text-white shadow-sm transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading && (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          )}
          {loading ? "Asking…" : "Ask"}
        </button>
      </div>
      {suggestions.length > 0 && !disabled && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={loading}
              onClick={() => setQuestion(s)}
              className="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs text-gray-600 transition-colors hover:border-accent hover:text-accent disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
