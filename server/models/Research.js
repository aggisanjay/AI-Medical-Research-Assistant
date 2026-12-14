const { model, Schema } = require("mongoose");
const Run = model(
  "RetrievalRun",
  new Schema({
    userId: { type: String, required: true, index: true },
    latency: Number,
    cost: Number,
    correctness: Number,
    faithfulness: Number,
    recall: Number,
    precision: Number,
    mrr: Number,
    ranker: String,
    createdAt: { type: Date, default: Date.now },
  }),
);
const Alert = model(
  "ResearchAlert",
  new Schema({
    userId: { type: String, required: true, index: true },
    query: String,
    next: { type: Date, index: true, default: Date.now },
    checked: Date,
    items: [{ title: String, url: String, year: Number }],
    seen: [String],
    fresh: Number,
  }),
);
module.exports = { Run, Alert };
