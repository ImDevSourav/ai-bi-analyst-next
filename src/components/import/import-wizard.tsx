"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import type { QualityReport } from "@/modules/ingestion/clean";
import { ENTITIES, ENTITY_LABELS, FIELDS, type Entity, type ImportMapping } from "@/modules/ingestion/mapping";

import { MappingStep, type FilePreview } from "./mapping-step";
import { QualityReportView } from "./quality-report";

type Phase = "choose" | "map" | "running" | "done";

interface JobStatus {
  status: "uploaded" | "queued" | "running" | "completed" | "failed";
  stage: string | null;
  report: QualityReport | null;
  error: string | null;
}

interface UploadResponse {
  id: string;
  files: (FilePreview & { suggestedMapping: Record<string, string | null> })[];
}

const POLL_INTERVAL_MS = 1000;
const STAGES = [
  { key: "reading", label: "Reading your files" },
  { key: "cleaning", label: "Cleaning the rows" },
  { key: "loading", label: "Loading the data" },
] as const;

const emptyMapping = (): ImportMapping =>
  Object.fromEntries(ENTITIES.map((e) => [e, Object.fromEntries(FIELDS[e].map((f) => [f.key, null]))])) as ImportMapping;

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? "Something went wrong. Try again.";
}

export function ImportWizard() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("choose");
  const [files, setFiles] = useState<Partial<Record<Entity, File>>>({});
  const [upload, setUpload] = useState<UploadResponse | null>(null);
  const [mapping, setMapping] = useState<ImportMapping>(emptyMapping);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const polling = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => void (polling.current && clearInterval(polling.current)), []);

  const ready = ENTITIES.every((e) => files[e]);

  async function onUpload(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    const form = new FormData();
    for (const entity of ENTITIES) form.append(entity, files[entity] as File);
    const response = await fetch("/api/imports", { method: "POST", body: form }).catch(() => null);
    setBusy(false);
    if (!response) return setError("Could not reach the server. Check your connection and try again.");
    if (!response.ok) return setError(await readError(response));

    const body = (await response.json()) as UploadResponse;
    setUpload(body);
    setMapping(
      Object.fromEntries(body.files.map((f) => [f.entity, { ...emptyMapping()[f.entity], ...f.suggestedMapping }])) as ImportMapping,
    );
    setPhase("map");
  }

  function poll(id: string) {
    polling.current = setInterval(async () => {
      const response = await fetch(`/api/imports/${id}`).catch(() => null);
      if (!response?.ok) return; // transient: keep trying
      const status = (await response.json()) as JobStatus;
      setJob(status);
      if (status.status === "completed" || status.status === "failed") {
        if (polling.current) clearInterval(polling.current);
        setPhase("done");
        router.refresh();
      }
    }, POLL_INTERVAL_MS);
  }

  async function onStart() {
    if (!upload) return;
    setError(null);
    setBusy(true);
    const response = await fetch(`/api/imports/${upload.id}/start`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mapping }),
    }).catch(() => null);
    setBusy(false);
    if (!response) return setError("Could not reach the server. Check your connection and try again.");
    if (!response.ok) return setError(await readError(response));
    setJob({ status: "queued", stage: null, report: null, error: null });
    setPhase("running");
    poll(upload.id);
  }

  function reset() {
    setPhase("choose");
    setFiles({});
    setUpload(null);
    setJob(null);
    setError(null);
  }

  if (phase === "choose") {
    return (
      <form onSubmit={onUpload} className="flex flex-col gap-5">
        <p className="max-w-2xl text-muted">
          Upload one file for each of the four tables (CSV or Excel, up to 10 MB each). The new data replaces what this workspace has now.
        </p>
        <div className="flex max-w-2xl flex-col divide-y divide-rule border-y border-rule">
          {ENTITIES.map((entity) => (
            <label key={entity} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span>
                <span className="font-semibold">{ENTITY_LABELS[entity]}</span>
                <span className="block text-sm text-muted">
                  Needs: {FIELDS[entity].filter((f) => f.required).map((f) => f.label.toLowerCase()).join(", ")}
                </span>
              </span>
              <input
                type="file"
                accept=".csv,.tsv,.txt,.xlsx"
                required
                onChange={(e) => setFiles((current) => ({ ...current, [entity]: e.target.files?.[0] }))}
                className="max-w-64 text-sm"
              />
            </label>
          ))}
        </div>
        {error && <p role="alert" className="text-loss">{error}</p>}
        <button type="submit" disabled={!ready || busy} className="w-fit rounded bg-accent px-4 py-2 font-semibold text-paper disabled:opacity-50">
          {busy ? "Uploading" : "Upload and preview"}
        </button>
      </form>
    );
  }

  if (phase === "map" && upload) {
    return (
      <div className="flex flex-col gap-8">
        <p className="max-w-2xl text-muted">
          Check that each field points at the right column. We matched what we could from your headers.
        </p>
        <MappingStep
          previews={upload.files}
          mapping={mapping}
          onChange={(entity, field, column) =>
            setMapping((current) => ({ ...current, [entity]: { ...current[entity], [field]: column } }))
          }
        />
        {error && <p role="alert" className="text-loss">{error}</p>}
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => void onStart()} disabled={busy} className="rounded bg-accent px-4 py-2 font-semibold text-paper disabled:opacity-60">
            Import data
          </button>
          <button type="button" onClick={reset} className="text-muted underline underline-offset-4 hover:text-ink">
            Start over
          </button>
        </div>
      </div>
    );
  }

  if (phase === "running") {
    const current = STAGES.findIndex((s) => s.key === job?.stage);
    return (
      <div role="status" className="flex max-w-md flex-col gap-3">
        <p className="text-lg font-semibold">Importing your data</p>
        <ol className="flex flex-col gap-2">
          {STAGES.map((stage, i) => (
            <li key={stage.key} className={i <= current ? "text-ink" : "text-muted"}>
              {i < current ? "Done: " : i === current ? "Now: " : "Next: "}
              {stage.label}
            </li>
          ))}
        </ol>
        <p className="text-sm text-muted">You can leave this page. The import keeps running.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {job?.status === "failed" ? (
        <>
          <p role="alert" className="text-lg font-semibold text-loss">The import did not finish</p>
          <p className="max-w-2xl">{job.error}</p>
          <p className="text-muted">Nothing in this workspace was changed.</p>
        </>
      ) : (
        <>
          <p className="text-lg font-semibold text-gain">Import finished</p>
          {job?.report && <QualityReportView report={job.report} />}
          <Link href="/" className="w-fit rounded bg-accent px-4 py-2 font-semibold text-paper">View the dashboard</Link>
        </>
      )}
      <button type="button" onClick={reset} className="w-fit text-muted underline underline-offset-4 hover:text-ink">
        Import different files
      </button>
    </div>
  );
}
