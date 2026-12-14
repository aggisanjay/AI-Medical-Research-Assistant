const router = require("express").Router();
const { getUserId } = require("../middleware/clerkAuth");
const { Run, Alert } = require("../models/Research");
const Document = require("../models/Document");
const rag = require("../services/ragService");
const { metrics, infer, sentences } = require("../services/evidence");
function route(fn) {
  return async (req, res) => {
    const userId = getUserId(req);
    if (!userId) return res.sendStatus(401);
    try {
      await fn(req, res, userId);
    } catch {
      res.status(500).json({ error: "Research operation failed" });
    }
  };
}
router.get(
  "/pdf/:id",
  route(async (req, res, userId) => {
    const doc = await Document.findOne({
      userId,
      documentId: req.params.id,
      status: "ready",
      mimeType: "application/pdf",
    }).select("+original");
    if (!doc?.original) return res.sendStatus(404);
    res
      .set({
        "Cache-Control": "private, no-store",
        "Content-Type": "application/pdf",
        "X-Content-Type-Options": "nosniff",
      })
      .send(doc.original);
  }),
);
router.get(
  "/",
  route(async (req, res, userId) => {
    const runs = await Run.find({ userId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    const stats = {};
    for (const key of [
      "recall",
      "precision",
      "mrr",
      "correctness",
      "faithfulness",
      "latency",
      "cost",
    ]) {
      const values = runs.map((r) => r[key]).filter(Number.isFinite);
      stats[key] = {
        n: values.length,
        mean: values.length
          ? values.reduce((s, x) => s + x, 0) / values.length
          : null,
      };
    }
    const alerts = await Alert.find({ userId }).select("-seen").lean();
    res.json({ stats, alerts });
  }),
);
router.post(
  "/alerts",
  route(async (req, res, userId) => {
    const query = String(req.body.query || "")
      .trim()
      .slice(0, 150);
    if (!query || (await Alert.countDocuments({ userId })) >= 10)
      return res.sendStatus(400);
    await Alert.create({ userId, query });
    res.json({ ok: true });
  }),
);
router.delete(
  "/alerts/:id",
  route(async (req, res, userId) => {
    await Alert.deleteOne({ _id: req.params.id, userId });
    res.json({ ok: true });
  }),
);
router.post(
  "/run",
  route(async (req, res, userId) => {
    const query = String(req.body.query || "")
      .trim()
      .slice(0, 600);
    const { expected, compare } = req.body;
    const selected = compare || expected;
    if (
      !query ||
      !Array.isArray(selected) ||
      !selected.length ||
      !selected.every((s) => typeof s === "string") ||
      (compare && (compare.length !== 2 || compare[0] === compare[1]))
    )
      return res.sendStatus(400);
    const docs = (await rag.listDocuments(userId))
      .filter((d) => d.status === "ready")
      .map((d) => d.documentId);
    if (!selected.every((s) => docs.includes(s))) return res.sendStatus(404);
    if (compare) {
      const groups = await Promise.all(
        compare.map((id) => rag.retrieve(query, userId, [id], 3)),
      );
      const pairs = groups[0].flatMap((a) => groups[1].map((b) => [a, b]));
      const hypothesis = (chunk) =>
        sentences(chunk.text)
          .filter((s) => s.length > 30)
          .slice(0, 2)
          .join(" ") || chunk.text;
      const verdicts = await infer(
        "verify",
        pairs.map(([a, b]) => [a.text, hypothesis(b)]),
      );
      return res.json({
        groups,
        conflicts: pairs
          .filter((_, i) => verdicts[i] === "contradicted")
          .map(([a, b]) => [a.chunkId, b.chunkId]),
        checked: verdicts.length,
      });
    }
    const start = Date.now();
    const rows = await rag.retrieve(query, userId, docs, 50);
    const ranked = [...new Set(rows.map((r) => r.documentId))];
    const scores = metrics(ranked, expected);
    await Run.create({
      userId,
      ...scores,
      latency: Date.now() - start,
      ranker: rows[0]?.ranker,
    });
    res.json({
      scores,
      groups: [
        ranked.slice(0, 5).map((id) => rows.find((r) => r.documentId === id)),
      ],
    });
  }),
);
module.exports = router;
