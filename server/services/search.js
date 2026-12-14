const Chunk = require("../models/DocumentChunk");
const embeddings = require("./embeddingService");
const { terms, bm25, fuse, rerank } = require("./evidence");

async function search(query, userId, docs, k) {
  const names = new Map(docs.map((d) => [d.documentId, d.filename]));
  const filter = { userId, documentId: { $in: [...names.keys()] } };
  const compatible = docs
    .filter((d) => d.embeddingModel === embeddings.modelName)
    .map((d) => d.documentId);
  const cap = Math.min(64, Math.max(24, k * 4));
  const fields = {
    _id: 0,
    chunkId: 1,
    documentId: 1,
    text: 1,
    page: 1,
    index: 1,
    score: 1,
  };
  async function lexical() {
    if (process.env.ATLAS_TEXT_INDEX) {
      return Chunk.aggregate([
        {
          $search: {
            index: process.env.ATLAS_TEXT_INDEX,
            compound: {
              must: [{ text: { path: "text", query } }],
              filter: [
                { equals: { path: "userId", value: userId } },
                { in: { path: "documentId", value: [...names.keys()] } },
              ],
            },
          },
        },
        { $match: filter },
        { $limit: cap },
        { $project: fields },
      ]);
    }
    const keys = [...new Set(terms(query))].slice(0, 32);
    const rows = await Chunk.find(
      {
        ...filter,
        $or: [{ terms: { $in: keys } }, { terms: { $exists: false } }],
      },
      fields,
    )
      .limit(250)
      .lean();
    return bm25(query, rows).slice(0, cap);
  }
  async function vector() {
    if (!compatible.length) return [];
    const q = await embeddings.embed(query);
    const scope = { userId, documentId: { $in: compatible } };
    if (process.env.ATLAS_VECTOR_INDEX) {
      return Chunk.aggregate([
        {
          $vectorSearch: {
            index: process.env.ATLAS_VECTOR_INDEX,
            path: "embedding",
            queryVector: q,
            numCandidates: cap * 12,
            limit: cap,
            filter: scope,
          },
        },
        { $match: scope },
        { $project: fields },
      ]);
    }
    // Database-side cosine for standalone MongoDB. No embedding arrays cross the wire.
    const sum = (input) => ({
      $sum: {
        $map: {
          input,
          in: {
            $multiply: [
              { $arrayElemAt: ["$$this", 0] },
              { $arrayElemAt: ["$$this", 1] },
            ],
          },
        },
      },
    });
    const norm = Math.hypot(...q);
    if (!norm) return [];
    return Chunk.aggregate([
      { $match: scope },
      {
        $project: {
          ...fields,
          dot: sum({ $zip: { inputs: ["$embedding", q] } }),
          norm: {
            $sqrt: sum({ $zip: { inputs: ["$embedding", "$embedding"] } }),
          },
        },
      },
      { $match: { norm: { $gt: 0 } } },
      {
        $set: { score: { $divide: ["$dot", { $multiply: [norm, "$norm"] }] } },
      },
      { $match: { score: { $gt: 0 } } },
      { $sort: { score: -1 } },
      { $limit: cap },
      { $project: fields },
    ]);
  }
  const [a, b] = await Promise.allSettled([lexical(), vector()]);
  if (a.status === "rejected" && b.status === "rejected")
    throw new Error("Both retrieval indexes are unavailable");
  if (a.status === "rejected" || b.status === "rejected")
    console.warn("Retrieval degraded", a.status, b.status);
  const merged = fuse(a.value || [], b.value || []).slice(0, Math.max(k, 20));
  const sorted = await rerank(query, merged);
  return sorted
    .slice(0, k)
    .map((r) => ({
      ...r,
      filename: names.get(r.documentId),
      ranker: r.ranker || "RRF",
    }));
}
module.exports = search;
