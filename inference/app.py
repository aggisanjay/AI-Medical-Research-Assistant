"""Optional private inference service. Keep model weights and paper text inside your network."""

import os
import secrets
from functools import lru_cache
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from sentence_transformers import CrossEncoder
import torch

import utils.transport
import utils.session
app = FastAPI()


class Batch(BaseModel):
    pairs: list[tuple[str, str]] = Field(min_length=1, max_length=64)


@lru_cache(maxsize=2)
def model(name):
    return CrossEncoder(name, max_length=512, trust_remote_code=False)


@app.post("/{task}")
def run(task: str, batch: Batch, authorization: str = Header(default="")):
    key = os.getenv("EVIDENCE_MODEL_KEY")
    if not key or not secrets.compare_digest(authorization, "Bearer " + key):
        raise HTTPException(401)
    if task == "rank":
        return (
            model("cross-encoder/ms-marco-MiniLM-L-6-v2").predict(batch.pairs).tolist()
        )
    if task != "verify":
        raise HTTPException(404)
    nli = model("cross-encoder/nli-deberta-v3-small")
    outputs = nli.predict(
        batch.pairs, activation_fn=torch.nn.Identity(), apply_softmax=True
    )
    labels = {"entailment": "supported", "contradiction": "contradicted"}
    return [
        labels.get(
            nli.model.config.id2label[int(scores.argmax())].lower(), "inconclusive"
        )
        if scores.max() >= 0.85
        else "inconclusive"
        for scores in outputs
    ]
