const terms = (text) =>
  String(text)
    .toLowerCase()
    .match(/[\p{L}\d]{2,}/gu) || [];
// Local deployments score a bounded pool. Atlas uses its BM25 index instead.
function bm25(query, rows) {
  const docs = rows.map((r) => terms(r.text)),
    n = docs.length;
  const avg = docs.reduce((s, d) => s + d.length, 0) / n || 1;
  const weights = Array.from(new Set(terms(query)))
    .slice(0, 32)
    .map((term) => {
      const df = docs.filter((d) => d.includes(term)).length;
      return [term, Math.log(1 + (n - df + 0.5) / (df + 0.5))];
    });
  return rows
    .map((row, i) => {
      const d = docs[i];
      const score = weights.reduce((sum, [term, idf]) => {
        const tf = d.filter((x) => x === term).length;
        return (
          sum + (idf * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * d.length) / avg))
        );
      }, 0);
      return { ...row, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
}
function fuse(...lists) {
  const map = new Map();
  for (const list of lists)
    list.forEach((row, i) => {
      const item = map.get(row.chunkId) || { ...row, score: 0 };
      item.score += 1 / (61 + i);
      map.set(row.chunkId, item);
    });
  return [...map.values()].sort((a, b) => b.score - a.score);
}
async function infer(task, pairs) {
  const url = process.env.EVIDENCE_MODEL_URL;
  if (!url || !pairs.length) return [];
  try {
    const res = await fetch(url.replace(/\/$/, "") + "/" + task, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + (process.env.EVIDENCE_MODEL_KEY || ""),
      },
      body: JSON.stringify({ pairs }),
      signal: AbortSignal.timeout(18000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) && data.length === pairs.length ? data : [];
  } catch {
    return [];
  }
}
async function rerank(query, candidates) {
  const values = await infer(
    "rank",
    candidates.map((c) => [query, c.text]),
  );
  if (!values.length || !values.every(Number.isFinite)) return candidates;
  return candidates
    .map((c, i) => ({ ...c, ranker: "cross-encoder", score: values[i] }))
    .sort((a, b) => b.score - a.score);
}
const clean = (s) =>
  s
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?])/g, "$1")
    .trim()
    .toLowerCase();
function sentences(text) {
  return text
    .split("### ✨ Suggested Follow-Up Questions")[0]
    .split(/\n+/)
    .filter((x) => !/^#|^\s*\|[-:| ]+\|/.test(x))
    .flatMap((x) => x.split(/(?<=[.?!])\s+(?!\[[DPT]\d+\])/))
    .map((x) =>
      x
        .replace(/[*_`]/g, "")
        .replace(/^[-•> ]+/, "")
        .trim(),
    )
    .filter((x) => x.length > 10 && !x.endsWith("?"));
}
async function verify(text, sources) {
  const lines = sentences(text);
  const pairs = [],
    checks = [];
  const claims = lines.map((line) => {
    const ids = [
      ...new Set([...line.matchAll(/\[([DPT]\d+)\]/g)].map((m) => m[1])),
    ];
    const claim = line.replace(/\[[DPT]\d+\]/g, "").trim();
    const refs = ids.map((id) => {
      const source = sources.find((s) => s.id === id);
      const check = { id, status: source ? "unverified" : "missing" };
      if (source?.text && claim.length > 15) {
        // Entire sentences only. A substring can reverse the meaning of a negation.
        if (sentences(source.text).some((s) => clean(s) === clean(claim)))
          check.status = "exact quote";
        else if (pairs.length < 64) {
          pairs.push([source.text, claim]);
          checks.push(check);
        }
      }
      return check;
    });
    return { claim, refs };
  });
  const labels = await infer("verify", pairs);
  labels.forEach((v, i) => {
    if (["supported", "contradicted", "inconclusive"].includes(v))
      checks[i].status = v;
  });
  const ok = (r) => ["supported", "exact quote"].includes(r.status);
  const refs = claims.flatMap((c) => c.refs);
  const supported = claims.filter(
    (c) => c.refs.length && c.refs.every(ok),
  ).length;
  const assessed = refs.some(
    (r) => r.status !== "unverified" && r.status !== "missing",
  );
  return {
    claims,
    sources: sources.filter((s) => refs.some((r) => r.id === s.id)),
    supported,
    citationCorrect: refs.filter(ok).length,
    citationCount: refs.length,
    assessed,
    citationPrecision: assessed ? refs.filter(ok).length / refs.length : null,
    claimsGroundedRate: assessed ? supported / claims.length : null,
  };
}
function metrics(ranked, expected) {
  const truth = new Set(expected);
  if (!truth.size) return {};
  const hits = [...new Set(ranked.slice(0, 5))].filter((x) =>
    truth.has(x),
  ).length;
  const rank = ranked.findIndex((x) => truth.has(x));
  return {
    recall: hits / truth.size,
    precision: hits / 5,
    mrr: rank === -1 ? 0 : 1 / (rank + 1),
  };
}
module.exports = {
  terms,
  bm25,
  fuse,
  infer,
  rerank,
  verify,
  metrics,
  sentences,
};
