# What ParetoQ contributes to Knotkit

Knotkit already has an example of lossy compression for vector search. ParetoQ adds a different exercise worth keeping
under `problems/`. Given one row of two-bit weights, compute its dot product with an ordinary activation vector. A
reader can trace every bit in a byte, see how rounding changes the answer, and measure how much it costs to expand the
weights before each query. [Knotkit problem collection](../../README.md) · [Worked problem](../README.md)

## What the paper establishes

Liu et al. compare five weight precisions across MobileLLM and LLaMA models. In their experiments, ternary, two-bit and
three-bit models offered similar accuracy at comparable effective model sizes. The training details matter. The authors
observed a larger change from the original weights at two bits and below. They learn the scale during quantization-aware
training and use a symmetric grid for ternary and two-bit weights. Their three- and four-bit quantizers retain an exact
zero. The execution results also depend on the kernel and hardware. Their CPU experiment measured generated tokens per
second on a six-thread Apple M1 setup. [Paper, Figures 4–7 and Appendix A.3](https://arxiv.org/pdf/2502.02631v2)

## What Knotkit already shows

| Where to look                                                                                                                            | What a reader can learn                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Nearest-neighbors layouts](../../nearest-neighbors/README.md#layouts) and [product codes](../../nearest-neighbors/src/product-codes.ts) | IVF-PQ splits each vector's residual into blocks. Each block stores one byte selecting a learned centroid. A query sums precomputed distances for those codes. Approximation can change the neighbors returned even when every cluster is searched. |
| [Filter-aware vector search](../../nearest-neighbors/research/filter-aware-vector-search.md)                                             | An existing research note connects compressed candidate scoring to full-precision reranking and disk reads.                                                                                                                                         |
| [Distance](../../../packages/distance/README.md) and [bitset](../../../packages/bitset/README.md)                                        | Distance already measures reconstruction error with `meanSquaredError(original, reconstructed)`. Bitset packs exact membership flags. Neither interface specifies how a real-valued weight maps to a two-bit reconstruction level.                  |

The fixed-grid encoder belongs in the private problem. A centroid ID in the nearest-neighbors index names an entire
subvector and needs its codebook. A two-bit weight indexes four scalar levels shared across the row. Sharing the
representation would change what the existing distance scorer computes. The current module catalog also lists no
consumer-facing weight quantizer. [Product scorer](../../nearest-neighbors/src/product-codes.ts) ·
[Knotkit module catalog](../../../packages/README.md)

## One weight row, one dot product

Fix the SEQ scale at α = 1. In ascending code order the four reconstruction levels are −0.75, −0.25, +0.25 and +0.75.
There is no code for zero. The exact midpoint cases deserve a test. The released forward pass clips the normalized input
to ±0.99 before shifting and rounding to the nearest even integer. This gives −0.5 → −0.75, 0 → +0.25 and +0.5 → +0.25.
Values outside the grid saturate at its ends. Equation 3 describes the grid and the author implementation resolves its
endpoint behavior. [Paper, §3.2.2](https://arxiv.org/pdf/2502.02631v2#page=6) ·
[Forward pass](https://github.com/facebookresearch/ParetoQ/blob/7b36b8de958aada6508e620c8dc544e6ed6c39b4/models/utils_quant.py#L132-L161)
· [PyTorch rounding](https://docs.pytorch.org/docs/stable/generated/torch.round.html)

For example, weights `[-0.9, -0.3, 0.1, 0.8]` receive codes `[0, 1, 2, 3]`. With the first code in the low two bits,
they fit in one byte, `0xe4`. Against activations `[2, -1, 3, 1]`, the original dot product is −0.4 to decimal
precision. The reconstructed weights give +0.25. That sign change is quantization error. Every correct solver for the
packed row must compute the latter value. [Grid definition](https://arxiv.org/pdf/2502.02631v2#page=6) ·
[TypeScript example and solvers](../README.md)

An expand-then-dot reference allocates a row and traverses it again. A fused loop reads one code and immediately
accumulates its contribution. A byte-wise loop extracts four contributions per complete byte and handles a final partial
byte according to the row length. All three do linear work. Fusing removes the linear temporary allocation. Timing them
on identical prepacked inputs measures the cost of the scoring paths. If an expanded row can be cached across queries,
its allocation can be amortized. The packed payload alone takes ⌈n/4⌉ bytes for n weights. The activation vector and row
metadata have their own storage costs. [Problem contract and benchmark](../README.md)

The fixed-scale example measures arithmetic error and runtime for one row. Model quality and generation throughput
depend on training, the other layers, and deployment kernels. Reproducing those results would require the authors' model
evaluation and inference workloads. [Training implementation](https://github.com/facebookresearch/ParetoQ) ·
[Paper, §4 and Appendices A.3–A.4](https://arxiv.org/pdf/2502.02631v2)
