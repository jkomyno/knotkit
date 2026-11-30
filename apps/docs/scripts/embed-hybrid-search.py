# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy==2.2.6", "onnxruntime==1.22.0", "tokenizers==0.22.1"]
# ///
"""Refresh the demo snapshot with the current Knotkit capability records.

From the repository root, run:
  uv run apps/docs/scripts/embed-hybrid-search.py > apps/docs/src/guides/hybrid-search-fixture.json
  bunx oxfmt --write apps/docs/src/guides/hybrid-search-fixture.json
"""

import base64
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlretrieve

import numpy as np
from onnxruntime import InferenceSession
from tokenizers import Tokenizer

MODEL = "Xenova/bge-small-en-v1.5"
REVISION = "ea104dacec62c0de699686887e3f920caeb4f3e3"
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "
QUERIES = [
    ("API name", "compressedSparseRowGraph", "graph"),
    ("Customer quotas", "give each customer a separate quota", "rate-limit"),
    ("Sample a stream", "sample from a stream without knowing how many items arrive", "sampling"),
]


def encode(tokenizer: Tokenizer, model: InferenceSession, texts: list[str]) -> list[str]:
    tokens = tokenizer.encode_batch(texts)
    inputs = {
        "input_ids": [token.ids for token in tokens],
        "attention_mask": [token.attention_mask for token in tokens],
        "token_type_ids": [token.type_ids for token in tokens],
    }
    feed = {
        item.name: np.asarray(inputs[item.name], dtype=np.int64)
        for item in model.get_inputs()
    }
    hidden = model.run(["last_hidden_state"], feed)[0]
    vectors = hidden[:, 0]
    vectors = (vectors / np.linalg.norm(vectors, axis=1, keepdims=True)).astype("<f4")
    return [base64.b64encode(row.tobytes()).decode("ascii") for row in vectors]


def main() -> None:
    repo = Path(__file__).resolve().parents[3]
    records = json.loads((repo / "packages/capabilities.json").read_text())["modules"]
    docs = []
    for record in records:
        name = record["module"].removeprefix("knotkit/")
        if name == "testing":
            continue
        text = " ".join([
            record["module"],
            record["oneLiner"],
            *record["solves"],
            *(f'{factory["name"]} {factory["summary"]}' for factory in record["factories"]),
        ])
        docs.append({"name": name, "text": text})

    with TemporaryDirectory() as directory:
        folder = Path(directory)
        base = f"https://huggingface.co/{MODEL}/resolve/{REVISION}"
        for filename in ["tokenizer.json", "onnx/model_quantized.onnx"]:
            urlretrieve(f"{base}/{filename}", folder / Path(filename).name)
        tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
        tokenizer.enable_truncation(max_length=512)
        tokenizer.enable_padding()
        model = InferenceSession(folder / "model_quantized.onnx", providers=["CPUExecutionProvider"])
        doc_vectors = encode(tokenizer, model, [doc["text"] for doc in docs])
        query_vectors = encode(tokenizer, model, [QUERY_PREFIX + text for _, text, _ in QUERIES])

    result = {
        "model": MODEL,
        "revision": REVISION,
        "queryPrefix": QUERY_PREFIX,
        "documents": [
            {**doc, "embedding": vector} for doc, vector in zip(docs, doc_vectors, strict=True)
        ],
        "queries": [
            {"label": label, "text": text, "target": target, "embedding": vector}
            for (label, text, target), vector in zip(QUERIES, query_vectors, strict=True)
        ],
    }
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
