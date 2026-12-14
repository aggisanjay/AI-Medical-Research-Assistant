# Evidence lab

Open **Documents** to upload PDF or TXT papers. Choose **Compare** to inspect passages side by side, **Evaluate** to label the papers expected for a query, or **Alerts** to watch a topic. In a generated report, expand **Inspect claims** to see tagged sources and open the matching passage.

## Retrieval

The default standalone MongoDB path limits BM25 scoring to 250 keyword candidates. It calculates exact cosine in a database aggregation over the selected papers and returns a bounded shortlist. It still scans scoped vectors. Local hash embeddings are a development fallback. Use the same embedding provider and model for ingestion and retrieval.

For an indexed deployment, create the following two indexes on the DocumentChunk collection. Set `ATLAS_TEXT_INDEX` and `ATLAS_VECTOR_INDEX` to their names. Replace 384 with the configured embedding dimensions if needed.

Search index

```json
{"mappings":{"dynamic":false,"fields":{"text":{"type":"string"},"userId":{"type":"token"},"documentId":{"type":"token"}}}}
```

Vector Search index

```json
{"fields":[{"type":"vector","path":"embedding","numDimensions":384,"similarity":"cosine"},{"type":"filter","path":"userId"},{"type":"filter","path":"documentId"}]}
```

Both paths constrain candidates to the current user and authorized ready documents. Reciprocal rank fusion combines keyword and vector results. A failed search branch leaves the other usable. Search returns rank scores, not probability estimates.

## Optional private reranking and claim checks

Install the sidecar in a separate environment. Set a strong matching `EVIDENCE_MODEL_KEY` in that service and the Node backend. Set `EVIDENCE_MODEL_URL` on the backend to the sidecar base URL. Keep this endpoint private. Use protected transport between hosts. The model process receives passage text, never the full PDF.

```sh
cd inference
python -m pip install -r requirements.txt
python -m uvicorn app:app --host 127.0.0.1 --port 8090
```

Preload and review both model weights before routing traffic. The first prediction may take longer than the 18-second request timeout. The ranker uses MS MARCO MiniLM. The NLI model uses DeBERTa v3 small and treats scores below 0.85 as inconclusive. A model signal or a verbatim match is not a clinical conclusion. Always inspect the source and study methods. Without model service access the app uses fused ranks and only checks exact full-sentence quotations. It leaves other claims unverified.

Chat uses D, P and T source tags. The review panel shows uncited sentences, unknown references, contradictions and passages. Comparison checks pairs among the top three passages per paper, using the first paper as premise and a short excerpt of the second as hypothesis. It can miss conflicts. Older uploads do not have original PDF bytes or page metadata. Reimport them to enable page previews. Page-less parser fallbacks still display text. Deleting an upload removes the original and chunks. Previously saved conversation excerpts remain in history.

## Metrics and alerts

The dashboard averages the last 100 retrieval runs per user and displays a sample count per measure. Recall@5 and Precision@5 use distinct papers from a shortlist of 50 passages. Recall divides hits by all marked papers. Precision divides by five even when fewer papers were returned. MRR uses the reciprocal rank of the first marked paper, or zero for no hit. Select all relevant papers from the 50 most recent uploads before running a labeled test.

Chat contributes estimated synthesis cost, retrieval time and automatic claim metrics. Citation correctness is the supported share of tagged references. Faithfulness is the share of parsed sentences with every reference supported. Unassessed runs have no support score. These are screening signals, not human adjudications. Costs exclude embeddings, hosting and local inference.

Watching a topic shares its query with OpenAlex. Set `OPENALEX_API_KEY` for the existing OpenAlex integration. While the backend runs it polls due topics roughly hourly, retaining recent results in the app. No email is sent. Only use non-sensitive topics.

Run `node --test tests/evidence.test.js` from server for isolated checks and `npm test` against a dedicated MongoDB database for the existing integration suite. Run `npm run build` from client.
