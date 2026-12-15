// Verified chat UI (spec 004; auth + saved data in spec 007). Holds the page
// state — the user's datasets, the selected one, and the latest answer — and
// composes the panels. The middleware already gates this route behind a session;
// here we surface the logged-in user and a log-out control.
"use client";

// Creates the Supabase browser client during render, so it must not be statically
// prerendered at build time (where the env vars may be absent). Render on demand.
export const dynamic = "force-dynamic";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import AnswerCard from "@/components/AnswerCard";
import DatasetList from "@/components/DatasetList";
import HistoryPanel from "@/components/HistoryPanel";
import QuestionBox from "@/components/QuestionBox";
import UploadPanel from "@/components/UploadPanel";
import { listDatasets, type AskResponse, type Dataset, type UploadResponse } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function Home() {
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();

  const [email, setEmail] = useState<string | null>(null);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [datasetId, setDatasetId] = useState<string | null>(null);
  const [answer, setAnswer] = useState<AskResponse | null>(null);
  const [historyRefresh, setHistoryRefresh] = useState(0);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, [supabase]);

  // Load the user's saved datasets so they can ask without re-uploading.
  useEffect(() => {
    void listDatasets()
      .then(setDatasets)
      .catch(() => setDatasets([]));
  }, []);

  function handleUploaded(res: UploadResponse) {
    const ds: Dataset = {
      id: res.dataset_id,
      name: res.name,
      columns: res.columns,
      row_count: res.row_count,
      created_at: new Date().toISOString(),
    };
    setDatasets((prev) => [ds, ...prev.filter((d) => d.id !== ds.id)]);
    setDatasetId(ds.id); // auto-select the freshly uploaded dataset
  }

  function handleAnswer(res: AskResponse) {
    setAnswer(res);
    setHistoryRefresh((k) => k + 1); // a new run just landed — refresh history
  }

  async function logout() {
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      <header className="border-b border-gray-200 bg-white/80 backdrop-blur dark:border-gray-800 dark:bg-gray-950/80">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight">Veridata</h1>
            <p className="truncate text-sm text-gray-500 dark:text-gray-400">
              An AI data analyst that verifies its own answers
            </p>
          </div>
          <div className="flex items-center gap-3 text-sm">
            {email && (
              <span className="hidden text-gray-500 dark:text-gray-400 sm:inline">{email}</span>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded-lg border border-gray-200 px-3 py-1.5 font-medium text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8">
        <UploadPanel onUploaded={handleUploaded} />
        <DatasetList datasets={datasets} selectedId={datasetId} onSelect={setDatasetId} />
        <QuestionBox datasetId={datasetId} onAnswer={handleAnswer} />
        {answer && <AnswerCard res={answer} />}
        {datasetId && <HistoryPanel datasetId={datasetId} refreshKey={historyRefresh} />}
      </main>
    </>
  );
}
