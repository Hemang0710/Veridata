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
import {
  deleteDataset,
  listDatasets,
  upload,
  type AskResponse,
  type Dataset,
  type UploadResponse,
} from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

// Demo (anonymous) experience. The salary question is pre-filled so a first-time
// visitor is one click from a verified chart; the age question has no matching
// column and is meant to abstain — a live demo of the trust layer.
const DEMO_SUGGESTIONS = [
  "How many employees are there?",
  "What is the average salary by department?",
  "What is the average age?",
];
const DEMO_PREFILL = "What is the average salary by department?";

export default function Home() {
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();

  const [email, setEmail] = useState<string | null>(null);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [datasetId, setDatasetId] = useState<string | null>(null);
  const [demoDatasetId, setDemoDatasetId] = useState<string | null>(null);
  const [answer, setAnswer] = useState<AskResponse | null>(null);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  // Gate the panels until we know the user + datasets (and finish any demo
  // auto-load), so the UI doesn't flash an empty uploader before the demo lands.
  const [booting, setBooting] = useState(true);

  // Bootstrap: resolve the user and their datasets together, then — for a fresh
  // anonymous (demo) visitor with nothing uploaded — auto-load the bundled CSV.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [{ data: userData }, existing] = await Promise.all([
        supabase.auth.getUser(),
        listDatasets().catch(() => [] as Dataset[]),
      ]);
      if (cancelled) return;
      const anon = userData.user?.is_anonymous === true;
      setEmail(userData.user?.email ?? null);
      setIsAnonymous(anon);
      setDatasets(existing);

      if (anon && existing.length === 0) {
        try {
          const res = await fetch("/sample.csv");
          const file = new File([await res.blob()], "sample.csv", { type: "text/csv" });
          const uploaded = await upload(file);
          if (cancelled) return;
          addAndSelect(uploaded);
          setDemoDatasetId(uploaded.dataset_id);
        } catch {
          // Demo load failed — fall through to the normal (empty) UI.
        }
      }
      if (!cancelled) setBooting(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  function addAndSelect(res: UploadResponse) {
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

  // Delete a dataset, then drop it from the list. If it was selected, clear the
  // selection and the shown answer. Throws on failure for DatasetList to display.
  async function handleDelete(id: string) {
    await deleteDataset(id);
    setDatasets((prev) => prev.filter((d) => d.id !== id));
    if (id === datasetId) {
      setDatasetId(null);
      setAnswer(null);
    }
  }

  async function logout() {
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  // Only offer the demo prompts when the demo dataset is the one selected.
  const demoActive = datasetId !== null && datasetId === demoDatasetId;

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
            {isAnonymous && (
              <span className="rounded-full bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent">
                Demo mode
              </span>
            )}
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
        {booting ? (
          <div className="flex items-center justify-center gap-3 py-16 text-sm text-gray-500 dark:text-gray-400">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-accent" />
            {isAnonymous ? "Loading the demo…" : "Loading…"}
          </div>
        ) : (
          <>
            <UploadPanel onUploaded={addAndSelect} />
            <DatasetList
              datasets={datasets}
              selectedId={datasetId}
              onSelect={setDatasetId}
              onDelete={handleDelete}
            />
            <QuestionBox
              key={datasetId ?? "none"}
              datasetId={datasetId}
              onAnswer={handleAnswer}
              suggestions={demoActive ? DEMO_SUGGESTIONS : []}
              initialQuestion={demoActive ? DEMO_PREFILL : ""}
            />
            {answer && <AnswerCard res={answer} />}
            {datasetId && <HistoryPanel datasetId={datasetId} refreshKey={historyRefresh} />}
          </>
        )}
      </main>
    </>
  );
}
