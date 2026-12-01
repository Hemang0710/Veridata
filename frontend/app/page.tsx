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
    <main style={{ maxWidth: 820, margin: "0 auto", display: "grid", gap: 24 }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1 style={{ margin: 0 }}>Veridata</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 14 }}>
          {email && <span style={{ color: "#555" }}>{email}</span>}
          <button
            type="button"
            onClick={() => void logout()}
            style={{ padding: "6px 12px", fontSize: 14, borderRadius: 6, cursor: "pointer" }}
          >
            Log out
          </button>
        </div>
      </header>
      <UploadPanel onUploaded={handleUploaded} />
      <DatasetList datasets={datasets} selectedId={datasetId} onSelect={setDatasetId} />
      <QuestionBox datasetId={datasetId} onAnswer={handleAnswer} />
      {answer && <AnswerCard res={answer} />}
      {datasetId && <HistoryPanel datasetId={datasetId} refreshKey={historyRefresh} />}
    </main>
  );
}
