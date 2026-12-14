const { test } = require("node:test");
const assert = require("node:assert/strict");
const { bm25, fuse, verify, metrics, rerank } = require("../services/evidence");
process.env.EMBEDDING_PROVIDER = "local";
delete process.env.EVIDENCE_MODEL_URL;
test("BM25 ranks the matching paragraph and fusion rewards overlap", () => {
  const a = { chunkId: "a", text: "forecast forecast and analysis" },
    b = { chunkId: "b", text: "appendix" },
    c = { chunkId: "c", text: "forecast" };
  const results = bm25("forecast", [a, b, c]);
  assert.equal(results.length, 2);
  assert.equal(fuse([b, c], [a, c])[0].chunkId, "c");
});
test("ranking metrics account for missing relevant papers and rank", () => {
  assert.deepEqual(metrics(["x", "a", "b"], ["a", "b", "c", "d"]), {
    precision: 0.4,
    recall: 0.5,
    mrr: 0.5,
  });
  assert.deepEqual(metrics(["x"], ["a"]), { precision: 0, recall: 0, mrr: 0 });
});
test("shared words, missing citations and negation do not establish support", async () => {
  const sources = [{ id: "D1", text: "The model did not improve the score." }];
  const audit = await verify(
    "The model improved the score [D1]. The model did not improve the score [D1]. The score increased [D9].",
    sources,
  );
  assert.equal(audit.supported, 1);
  assert.equal(audit.citationPrecision, 1 / 3);
  assert.equal(audit.claims[2].refs[0].status, "missing");
  assert.equal(
    (await verify("The model improved the score [D1].", sources))
      .claimsGroundedRate,
    null,
  );
});
test("reranker order and contradiction verdicts use model outputs", async (t) => {
  process.env.EVIDENCE_MODEL_URL = "http://localhost";
  t.after(() => delete process.env.EVIDENCE_MODEL_URL);
  t.mock.method(global, "fetch", async (url) =>
    Response.json(url.endsWith("/rank") ? [0.1, 0.9] : ["contradicted"]),
  );
  const rows = await rerank("a", [{ text: "a" }, { text: "b" }]);
  assert.equal(rows[0].text, "b");
  assert.equal(
    (
      await verify("The score increased [D1].", [
        { id: "D1", text: "The score decreased." },
      ])
    ).claims[0].refs[0].status,
    "contradicted",
  );
});
test("PDF ingestion retains page numbers but never exposes the original in default queries", async (t) => {
  const Document = require("../models/Document"),
    Chunk = require("../models/DocumentChunk");
  const rag = require("../services/ragService");
  const buffer = require("node:fs").readFileSync(
    "node_modules/pdf-parse/test/data/01-valid.pdf",
  );
  let rows;
  t.mock.method(Document.prototype, "save", async function () {
    return this;
  });
  t.mock.method(Chunk, "insertMany", async (data) => {
    rows = data;
  });
  const record = await rag.ingestFile(
    {
      originalname: "sample.pdf",
      mimetype: "application/pdf",
      buffer,
      size: buffer.length,
    },
    "owner",
  );
  assert.equal(record.status, "ready");
  assert.equal(Document.schema.path("original").options.select, false);
  assert.equal(rows[0].page, 1);
  assert.ok(rows.at(-1).page > 1);
  assert.ok(
    rows.every((row) => row.userId === "owner" && row.embedding.length === 384),
  );
});
test("both Atlas stages filter owner and authorized documents before ranking", async (t) => {
  const Chunk = require("../models/DocumentChunk");
  const search = require("../services/search");
  process.env.ATLAS_VECTOR_INDEX = "vector";
  process.env.ATLAS_TEXT_INDEX = "text";
  t.after(() => {
    delete process.env.ATLAS_VECTOR_INDEX;
    delete process.env.ATLAS_TEXT_INDEX;
  });
  const plans = [];
  t.mock.method(Chunk, "aggregate", async (stages) => {
    plans.push(stages);
    return [];
  });
  await search(
    "example",
    "owner",
    [{ documentId: "one", embeddingModel: "local-hash-v1" }],
    5,
  );
  assert.equal(plans.length, 2);
  for (const plan of plans)
    assert.deepEqual(plan[1].$match, {
      userId: "owner",
      documentId: { $in: ["one"] },
    });
  const vector = plans.find((p) => p[0].$vectorSearch)[0].$vectorSearch;
  assert.equal(vector.filter.userId, "owner");
  assert.ok(vector.limit <= 64);
});
