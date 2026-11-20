"""Read the pinned llama2.c TinyStories checkpoint and tokenizer."""

import itertools
import struct
from pathlib import Path

import torch
from transformers import LlamaConfig, LlamaForCausalLM

MODEL_REVISION = "0bd21da7698eaf29a0d7de3992de8a46ef624add"
WEIGHTS_SHA256 = "b0a507e7ad0f626624f17112325e66691f9076d622e1d3274d103d00299f2696"
TOKENIZER_SHA256 = "037cb335abb25d1fa9e8ecae30ed2a3a8ace9302862ebcdc05d51a6bbb10c312"


class Tokenizer:
    def __init__(self, path, vocabulary_size):
        data = Path(path).read_bytes()
        offset = 4
        self.pieces = []
        self.scores = []
        for _ in range(vocabulary_size):
            score, length = struct.unpack_from("<fi", data, offset)
            offset += 8
            self.pieces.append(data[offset : offset + length])
            self.scores.append(score)
            offset += length
        if offset != len(data):
            raise ValueError("Extra bytes in the tokenizer")
        self.ids = {piece: token for token, piece in enumerate(self.pieces)}

    def encode(self, text):
        tokens = [1]
        if text:
            tokens.append(self.ids[b" "])
        for character in text:
            piece = character.encode("utf-8")
            token = self.ids.get(piece)
            if token is None:
                tokens.extend(byte + 3 for byte in piece)
            else:
                tokens.append(token)

        while True:
            best_score = float("-inf")
            best_index = best_token = None
            for index, (left, right) in enumerate(itertools.pairwise(tokens)):
                combined = self.ids.get(self.pieces[left] + self.pieces[right])
                if combined is not None and self.scores[combined] > best_score:
                    best_index = index
                    best_token = combined
                    best_score = self.scores[combined]
            if best_index is None:
                return tokens
            tokens[best_index : best_index + 2] = [best_token]


def load_target(path, device):
    data = bytearray(Path(path).read_bytes())
    width, hidden, layers, heads, kv_heads, vocab, context = struct.unpack_from(
        "<7i", data
    )
    tied = vocab > 0
    vocab = abs(vocab)
    head_width = width // heads
    kv_width = head_width * kv_heads
    offset = 28

    def take(*shape):
        nonlocal offset
        count = 1
        for dimension in shape:
            count *= dimension
        tensor = torch.frombuffer(
            data, dtype=torch.float32, count=count, offset=offset
        ).clone()
        offset += 4 * count
        return tensor.view(shape)

    def rotary_layout(weight, head_count):
        # llama2.c pairs adjacent coordinates. Transformers pairs the two halves.
        return (
            weight.reshape(head_count, head_width // 2, 2, width)
            .transpose(1, 2)
            .reshape(head_count * head_width, width)
        )

    embeddings = take(vocab, width)
    attention_norm = take(layers, width)
    query = take(layers, width, width)
    key = take(layers, kv_width, width)
    value = take(layers, kv_width, width)
    output = take(layers, width, width)
    feedforward_norm = take(layers, width)
    gate = take(layers, hidden, width)
    down = take(layers, width, hidden)
    up = take(layers, hidden, width)
    final_norm = take(width)
    offset += 4 * context * head_width  # Legacy precomputed rotary tables.
    classifier = embeddings if tied else take(vocab, width)
    if offset != len(data):
        raise ValueError("Extra bytes in the model checkpoint")

    config = LlamaConfig(
        vocab_size=vocab,
        hidden_size=width,
        intermediate_size=hidden,
        num_hidden_layers=layers,
        num_attention_heads=heads,
        num_key_value_heads=kv_heads,
        max_position_embeddings=context,
        rms_norm_eps=1e-5,
        tie_word_embeddings=tied,
        attn_implementation="sdpa",
    )
    weights = {
        "model.embed_tokens.weight": embeddings,
        "model.norm.weight": final_norm,
        "lm_head.weight": classifier,
    }
    for index in range(layers):
        prefix = f"model.layers.{index}."
        weights.update(
            {
                prefix + "input_layernorm.weight": attention_norm[index],
                prefix + "post_attention_layernorm.weight": feedforward_norm[index],
                prefix + "self_attn.q_proj.weight": rotary_layout(query[index], heads),
                prefix + "self_attn.k_proj.weight": rotary_layout(key[index], kv_heads),
                prefix + "self_attn.v_proj.weight": value[index],
                prefix + "self_attn.o_proj.weight": output[index],
                prefix + "mlp.gate_proj.weight": gate[index],
                prefix + "mlp.down_proj.weight": down[index],
                prefix + "mlp.up_proj.weight": up[index],
            }
        )
    target = LlamaForCausalLM(config)
    target.load_state_dict(weights)
    return target.to(device).eval()
