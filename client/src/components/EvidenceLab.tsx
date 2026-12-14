/// <reference types="vite/client" />
import { useEffect, useRef, useState } from "react";
import { api, type ChatMessage, type DocumentSummary } from "@/lib/api";
import { BookOpen, ArrowUpRight } from "lucide-react";

type Source = {
  id?: string;
  documentId?: string;
  chunkId?: string;
  filename: string;
  text: string;
  page?: number;
  url?: string;
  ranker?: string;
};
type Verification = {
  claims: Array<{ claim: string; refs: { id: string; status: string }[] }>;
  sources: Source[];
};
type Result = { groups: Source[][]; checked?: number; conflicts?: string[][] };
type Lab = {
  stats: Record<string, { mean: number | null; n: number }>;
  alerts: {
    _id: string;
    query: string;
    checked?: string;
    fresh?: number;
    items: { title: string; url: string }[];
  }[];
};
const button =
  "rounded-lg border border-sky-300/25 bg-sky-400/10 px-3 py-2 text-sm text-sky-100 hover:bg-sky-400/20 disabled:opacity-40";
const safe = (url?: string) => (url && /^https?:\/\//i.test(url) ? url : undefined);

function Paper({ item }: { item: Source }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState("Loading paper…");
  useEffect(() => {
    let disposed = false,
      close = () => {};
    async function render() {
      const pdf = await import("pdfjs-dist");
      pdf.GlobalWorkerOptions.workerSrc = (
        await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
      ).default;
      const data = await api.pdf(item.documentId!);
      if (disposed) return;
      const task = pdf.getDocument({ data });
      close = () => {
        void task.destroy();
      };
      const page = await (await task.promise).getPage(item.page!);
      const el = canvas.current;
      if (!el || disposed) return;
      const view = page.getViewport({
        scale: Math.min(2, 1600 / page.getViewport({ scale: 1 }).width),
      });
      el.width = view.width;
      el.height = view.height;
      const ctx = el.getContext("2d")!;
      await page.render({ canvas: el, viewport: view, canvasContext: ctx }).promise;
      const content = await page.getTextContent();
      if (disposed) return;
      const normalize = (s: string) => s.toLowerCase().replace(/\s/g, "");
      let text = "";
      const spans = content.items.flatMap((part) => {
        if (!("str" in part)) return [];
        const from = text.length;
        text += normalize(part.str);
        return [{ from, to: text.length, part }];
      });
      const needle = normalize(item.text);
      const start = text.indexOf(needle);
      if (start < 0 || !needle)
        return setStatus("Passage alignment unavailable. Check the page manually.");
      ctx.fillStyle = "rgba(255,198,32,.38)";
      for (const { from, to, part } of spans) {
        if (to <= start || from >= start + needle.length || !part.str.trim()) continue;
        const [, , , , x, y] = pdf.Util.transform(view.transform, part.transform);
        ctx.fillRect(
          x,
          y - part.height * view.scale * 0.85,
          part.width * view.scale,
          part.height * view.scale,
        );
      }
      setStatus("Highlighted passage");
    }
    render().catch(() => {
      if (!disposed) setStatus("Page unavailable. The retrieved passage is shown above.");
    });
    return () => {
      disposed = true;
      close();
    };
  }, [item.documentId, item.page, item.text]);
  return (
    <>
      <p className="my-3 text-xs text-amber-200">{status}</p>
      <canvas className="w-full rounded-lg" ref={canvas} />
    </>
  );
}
export function Passage({ item }: { item: Source }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="mt-2 inline-flex gap-1.5 items-center text-sm text-sky-300 hover:underline"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <BookOpen size={14} /> {item.page ? "Open page " + item.page : "Read passage"}
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        className="m-auto max-h-[88dvh] w-[94vw] max-w-3xl overflow-y-auto rounded-2xl border border-white/15 bg-[#09131f] p-5 text-left text-white backdrop:bg-black/80"
      >
        <header className="flex gap-3 justify-between items-center">
          <b className="break-all">
            {item.filename}
            {item.page ? " · p. " + item.page : ""}
          </b>
          <button autoFocus className={button} onClick={() => dialog.current?.close()}>
            Close
          </button>
        </header>
        <blockquote className="my-4 rounded-lg border-l-2 border-sky-300 bg-sky-400/10 p-4 text-sm leading-relaxed">
          {item.text || "No passage available."}
        </blockquote>
        {safe(item.url) && (
          <a className="text-sky-300" rel="noreferrer" target="_blank" href={item.url}>
            View publication ↗
          </a>
        )}
        {open && item.page && item.documentId && <Paper item={item} />}
      </dialog>
    </>
  );
}
export function ClaimReview({ message }: { message: ChatMessage }) {
  const report = message.workflowSteps?.find((s) => s.agent === "Citation Verification Agent")
    ?.metadata as Verification | undefined;
  if (!report?.claims?.length) return null;
  return (
    <section className="rounded-xl border border-sky-200/15 p-4 text-sm text-white/80">
      <h3 className="font-medium text-sky-200">Inspect claims · {report.claims.length}</h3>
      <p className="my-2 text-xs text-white/60">
        Open a claim to inspect the evidence. Model assessments need human review.
      </p>
      <div className="max-h-80 overflow-auto">
        {report.claims.map((c, i) => (
          <details key={i} className="border-t border-white/10 py-3">
            <summary className="cursor-pointer leading-relaxed">
              {c.claim}{" "}
              <span className="text-xs text-amber-200">
                {c.refs.map((r) => r.id + " · " + r.status).join(" / ") || "Uncited"}
              </span>
            </summary>
            {c.refs.length === 0 && (
              <p className="mt-2 text-white/60">No source tag in this sentence.</p>
            )}
            {c.refs.map((r) => {
              const src = report.sources.find((s) => s.id === r.id);
              return src ? (
                <div key={r.id} className="mt-2 rounded-lg bg-white/5 p-3">
                  <b>{src.filename}</b>
                  <p className="line-clamp-3">{src.text}</p>
                  <Passage item={src} />
                </div>
              ) : (
                <p key={r.id}>No matching source.</p>
              );
            })}
          </details>
        ))}
      </div>
    </section>
  );
}
const labels: Record<string, string> = {
  recall: "Recall@5",
  precision: "Precision@5",
  mrr: "MRR",
  correctness: "Citation correctness",
  faithfulness: "Faithfulness",
  latency: "Retrieval latency",
  cost: "LLM cost / query",
};
export function EvidenceLab({ documents }: { documents: DocumentSummary[] }) {
  const [lab, setLab] = useState<Lab>(),
    [mode, setMode] = useState("Compare"),
    [q, setQ] = useState(""),
    [ids, setIds] = useState<string[]>([]),
    [result, setResult] = useState<Result>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function refresh() {
    try {
      setLab(await api.lab<Lab>());
    } catch {
      setError("Could not load evaluations. Try again.");
    }
  }
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 60000);
    return () => clearInterval(t);
  }, []);
  const ready = documents.filter((d) => d.status === "ready");
  const selected = ids.filter((x) => ready.some((d) => d.documentId === x));
  async function run(remove?: string) {
    setError("");
    setBusy(true);
    setResult(undefined);
    try {
      if (remove) await api.lab("/alerts/" + remove, undefined, "DELETE");
      else if (mode === "Alerts") {
        await api.lab("/alerts", { query: q });
        setQ("");
      } else
        setResult(
          await api.lab<Result>("/run", {
            query: q,
            [mode === "Compare" ? "compare" : "expected"]: selected,
          }),
        );
      await refresh();
    } catch {
      setError("Could not complete the request. Check your selection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4 rounded-2xl border border-sky-100/15 bg-gradient-to-br from-sky-400/10 to-transparent p-5 text-white">
      <div className="flex flex-wrap gap-2 items-center">
        <h2 className="mr-auto text-lg font-medium">Evidence lab</h2>
        {["Compare", "Evaluate", "Alerts"].map((m) => (
          <button
            key={m}
            disabled={busy}
            aria-pressed={mode === m}
            className={mode === m ? button : "p-2 text-sm text-white/60"}
            onClick={() => {
              setResult(undefined);
              setIds([]);
              setMode(m);
              setError("");
            }}
          >
            {m}
          </button>
        ))}
      </div>
      {mode === "Evaluate" && (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {Object.entries(labels).map(([key, label]) => {
              const m = lab?.stats[key],
                n = m?.mean;
              return (
                <div key={key} className="bg-black/25 rounded-xl p-3">
                  <small className="text-white/65">{label}</small>
                  <p className="text-xl tabular-nums">
                    {n == null
                      ? "—"
                      : key === "cost"
                        ? "$" + n.toFixed(5)
                        : key === "latency"
                          ? n.toFixed(0) + " ms"
                          : key === "mrr"
                            ? n.toFixed(2)
                            : (n * 100).toFixed(1) + "%"}
                  </p>
                  <small className="text-white/50">{m?.n || 0} samples</small>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-white/65">
            Last 100 runs. Label all relevant papers before testing. Ranking uses distinct papers
            from up to 50 passages. Precision uses five slots. Support rates use assessed chat runs,
            including unverified claims as misses. Cost is the estimated synthesis cost only.
          </p>
        </>
      )}
      <p className="text-sm text-white/70">
        {mode === "Compare"
          ? "Select two papers and enter a question to compare the most relevant passages."
          : mode === "Alerts"
            ? "Watch a topic for new OpenAlex matches. Only your topic is sent. Checks run hourly while the server is online."
            : "Choose all expected papers. Search runs against your entire visible collection."}
      </p>
      {mode !== "Alerts" && (
        <div className="flex gap-2 flex-wrap">
          {ready.map((d) => (
            <label
              key={d.documentId}
              className="max-w-full truncate rounded-lg bg-white/5 p-2 text-sm"
            >
              <input
                type="checkbox"
                className="mr-2"
                checked={selected.includes(d.documentId)}
                disabled={busy}
                onChange={(e) => {
                  setIds(
                    e.target.checked
                      ? [...selected, d.documentId]
                      : selected.filter((i) => i !== d.documentId),
                  );
                  setResult(undefined);
                }}
              />
              {d.filename}
            </label>
          ))}
          {!ready.length && <small>Upload a paper below to begin.</small>}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <input
          aria-label="Research question"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setResult(undefined);
          }}
          disabled={busy}
          placeholder={
            mode === "Alerts" ? "Topic to watch" : "What outcomes did the authors report?"
          }
          className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm"
        />
        <button
          className={button}
          disabled={
            busy ||
            !q.trim() ||
            (mode === "Compare" && selected.length !== 2) ||
            (mode === "Evaluate" && !selected.length)
          }
        >
          {busy ? "Working…" : mode === "Alerts" ? "Watch topic" : mode}
        </button>
      </form>
      {error && (
        <p role="alert" className="text-amber-200">
          {error}
        </p>
      )}
      {mode === "Alerts" &&
        lab?.alerts.map((a) => (
          <details key={a._id}>
            <summary className="cursor-pointer">
              {a.query} ·{" "}
              {a.checked
                ? (a.fresh || 0) + " new · " + new Date(a.checked).toLocaleString()
                : "Awaiting first results"}
            </summary>
            {a.items.map((i) => (
              <a
                href={safe(i.url)}
                rel="noreferrer"
                target="_blank"
                key={i.url}
                className="flex text-sm gap-1 py-2 text-sky-300"
              >
                {i.title}
                <ArrowUpRight size={15} />
              </a>
            ))}
            <button className={button} onClick={() => run(a._id)}>
              Stop watching
            </button>
          </details>
        ))}
      {result && mode === "Compare" && (
        <p className="text-sm text-amber-100">
          {result.checked
            ? result.conflicts?.length
              ? "Possible contradictions highlighted below. Review both sources."
              : "No contradictions flagged in checked excerpts."
            : "Conflict model unavailable. Compare the passages manually."}
        </p>
      )}
      {result && (
        <div className={mode === "Compare" ? "grid gap-3 md:grid-cols-2" : "grid gap-3"}>
          {result.groups.map((rows, i) => (
            <div key={i} className="grid gap-2 content-start">
              {!rows.length && "No passages retrieved."}
              {rows.map((row) => (
                <article
                  className={
                    "rounded-xl p-4 text-sm " +
                    (result.conflicts?.some((pair) => pair.includes(row.chunkId!))
                      ? "bg-amber-500/15"
                      : "bg-black/25")
                  }
                  key={row.chunkId}
                >
                  <b>{row.filename}</b>
                  <span className="ml-2 text-xs text-white/50">{row.ranker}</span>
                  <p className="my-2 line-clamp-5 text-white/70">{row.text}</p>
                  <Passage item={row} />
                </article>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
