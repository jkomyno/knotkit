# Monotone submodular maximization

Most fast algorithms for monotone submodular maximization rely on a data structure Knotkit already ships. Lazy greedy is
a max-heap of stale upper bounds. Stochastic greedy is a uniform subsample per step. Reverse-reachable influence
maximization is maximum coverage over an inverted index of sampled sets. Sketch-based coverage is a hash threshold or a
min-hash. This note maps the literature to those packages and ranks the workloads that would measure them. It explains
why [`problems/budget-allocation`](../../problems/budget-allocation/README.md) came first. Citations were checked
against the publisher, arXiv, PMLR, NeurIPS, or ACL Anthology record. Statements marked _unverified_ were not.

## Algorithms and the structures they use

| Paper                                                        | Algorithm and guarantee                                                                                                                                                             | Structure                                                                | Knotkit                                             |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------- |
| Nemhauser, Wolsey, and Fisher, 1978 [1]                      | greedy under a cardinality limit, `1 − 1/e`                                                                                                                                         | a full scan of marginal gains per step                                   | `bitset` for covered elements                       |
| Minoux, 1978 [2]                                             | accelerated (lazy) greedy, the same guarantee                                                                                                                                       | a max-heap of stale gains; re-evaluate the root and replace it           | `heap` `maxBinaryHeap`, `maxKHeap`, `replaceRoot`   |
| Leskovec et al., 2007 [3]                                    | CELF: lazy greedy for unit and benefit-per-cost rules, the better of the two, `½(1 − 1/e)` with costs                                                                               | the lazy heap                                                            | `heap`, `frequency-table` for cost prefix sums      |
| Mirzasoleiman et al., 2015 [4]                               | stochastic greedy: best of `(n/k) log(1/ε)` uniform samples per step, `1 − 1/e − ε` in expectation                                                                                  | a uniform subsample per step                                             | `sampling`, `prng`                                  |
| Badanidiyuru and Vondrák, 2014 [5]                           | decreasing-threshold greedy, `1 − 1/e − ε` with `O((n/ε) log(n/ε))` queries                                                                                                         | a geometric threshold and linear scans                                   | `bitset`                                            |
| Badanidiyuru et al., 2014 [6]; Kazemi et al., 2019 [7]       | sieve-streaming, `½ − ε` in one pass; sieve-streaming++, `½ − ε` keeping `O(k)` elements                                                                                            | one candidate set per threshold `(1 + ε)^i`, pruned as the maximum grows | `ordered-map`, `bitset`                             |
| Kempe, Kleinberg, and Tardos, 2003 [8]                       | greedy over Monte Carlo spread under independent cascade, within 63% of optimal                                                                                                     | live-edge sampling and reachability search                               | `graph`, `prng`, `sampling`                         |
| Borgs et al., 2014 [9]; Tang et al., 2014 [10] and 2015 [11] | reverse-reachable (RR) sets, then greedy maximum coverage, `1 − 1/e − ε` in near-linear time                                                                                        | reverse breadth-first search with coin-flip edges; node to RR-set ids    | `graph`, `prng`, `inverted-index`, `bitset`, `heap` |
| Cohen et al., 2014 [12]                                      | SKIM: greedy over sketched combined reachability                                                                                                                                    | a bottom-k min-hash per node                                             | `graph`, `prng`; `scalar-sketch` lacks bottom-k     |
| Bateni, Esfandiari, and Mirrokni, 2017 [13]                  | a sketch turning an α-approximate k-cover into `α − ε` in `Õ(n)` space                                                                                                              | elements hashed below a threshold, capped degree                         | `hash`, `heap.replaceRoot`, `inverted-index`        |
| McGregor and Vu, 2019 [14]                                   | streaming maximum k-cover, `1 − 1/e − ε` in `O(1/ε)` passes                                                                                                                         | universe subsampling and thresholds                                      | `bitset`, `sampling`                                |
| Soma et al., 2014 [15]                                       | budget allocation on the integer lattice, `1 − 1/e`                                                                                                                                 | greedy over channel gains on a bipartite influence graph                 | `heap`, `graph`                                     |
| Soma and Yoshida, 2015 [16]                                  | DR-submodular cover on the lattice, a bicriteria logarithmic guarantee                                                                                                              | decreasing thresholds and a binary search over the step size             | `heap` or a scan                                    |
| Soma and Yoshida, 2018 [17]                                  | monotone maximization on the lattice, `1 − 1/e − ε`                                                                                                                                 | the same threshold and binary-search pattern                             | `heap` or a scan                                    |
| Schiabel, Kungurtsev, and Marecek, 2021 [18]                 | SGL-III, stochastic greedy on the lattice with a binary search for how many units to add, `1 − 1/e − ε` with probability above ½; the thesis code's SGL-I spends one unit per batch | a uniform batch per step                                                 | `sampling`, `prng`                                  |
| Lin and Bilmes, 2011 [19]                                    | coverage plus diversity under a summary-length knapsack                                                                                                                             | a lazy heap over sentences, word-to-sentence postings                    | `heap`, `inverted-index`                            |

## Candidate workloads

1. **Budget allocation on the integer lattice** [15, 17, 18]. This shipped first. It ports the author's MIT thesis
   repository, as `mst` and `min-cut` port earlier coursework, and it is the only candidate whose upstream code already
   exists. Its objective is the one DR-submodular case the other two candidates cannot express. On small instances the
   optimum is a direct enumeration. It exercises `heap`, `graph`, `prng`, and `sampling`. The measurement found that
   heap arity and graph layout barely matter, because the heap holds one entry per channel, and that customer overlap
   decides whether lazy or stochastic greedy is cheaper.
2. **Influence maximization over RR sets** [9–11]. This reaches the most packages. RR sets are sampled before any query,
   so the build-once `inverted-index` fits node-to-set postings. Covered sets suit a `bitset`, and the coverage greedy
   can use a lazy heap or an indexed priority queue with decrease-key. Exact checks exist on small graphs: maximum
   coverage over a fixed RR collection by enumerating seed sets, and expected spread by enumerating every live-edge
   world. It is the likely second caller that would justify extracting the solvers below.
3. **Maximum k-cover in three regimes**: offline lazy greedy, stochastic greedy, and a streaming sieve or hash-threshold
   sketch [4, 6, 13]. It has the cleanest ratio assertions against a brute-force optimum, and it would exercise
   `ordered-map` and `scalar-sketch`. The streaming half raises accuracy questions of its own, so it follows the offline
   problems.

Summarization and exemplar clustering were set aside. The DUC corpora require a NIST agreement, and exemplar clustering
spends its time in floating-point distances, not in data structures.

## Variations and exact methods for budget allocation

Most budget allocation papers date from 2014 to 2019. Later work is mostly theory for related lattice problems. Each
variation below is a realistic feature the fixtures lack.

| Variation                                    | Papers                                                     | What changes                                                                                                                                                                           |
| -------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a price per unit, with the budget as money   | Avigdor-Elgrabli et al. [24]; Chen, Liu, and Du, 2023 [25] | a lattice knapsack; a benefit-per-cost greedy alone has no guarantee, so the standard fix keeps the better of it and the unit greedy                                                   |
| a probability that falls with each unit      | Soma et al., 2014 [15]                                     | the generalized model of that paper: repeated exposure wears off                                                                                                                       |
| slot limits per channel, several advertisers | Hatano et al., 2015 [26]; Maehara et al., 2015 [27]        | advertisers compete for the same customers and slots; [27] treats it as a game                                                                                                         |
| uncertain probabilities                      | Staib and Jegelka, 2017 [28]                               | maximize the worst case over a confidence set                                                                                                                                          |
| spending in rounds                           | Hatano et al., 2016 [29]                                   | adaptive allocation that observes which customers activated                                                                                                                            |
| spend subtracted from reach                  | Tran and Pham, 2025 [30]                                   | the objective is no longer monotone, so greedy loses its guarantee                                                                                                                     |
| practice                                     | Gangopadhyay et al., 2025 [31]                             | saturating response curves, non-stationary markets, and bandit exploration; one multiple-choice knapsack over budget levels, shared by every channel and solved by dynamic programming |

Exact solvers for submodular maximization pair a search with an upper bound: constraint generation inside branch and cut
[21], best-first search with greedy-time upper bounds [22], and branch and bound for the knapsack version [23].
`problems/budget-allocation` takes a route specific to this objective. With `a_st = −ln(1 − p_st)`, it is a sum of
concave functions of linear forms, so its relaxation over fractional allocations is a concave maximization. Frank–Wolfe
ascends it with a sort as its linear step and certifies a bound at every iteration through its duality gap [20]. That
bound drives the problem's branch and bound.

## Data

Vendor nothing these papers measured on. KONECT's WikiLens and MovieLens ratings are third-party data. The SNAP networks
used for influence maximization have no named data licence on their pages (_unverified_ whether redistribution is
allowed). Network Repository is CC BY-SA, which is share-alike. Seeded synthetic instances from `@knotkit/prng` keep
every fixture reproducible and MIT-compatible.

## Gaps this exposes

- A reusable solver contract. Greedy, lazy greedy, and stochastic greedy over an injected gain oracle would form an L3
  package. The trigger is a second problem needing the same contract. See [FUTURE.md](../../FUTURE.md).
- A bottom-k MinHash. `scalar-sketch`'s `minhash` keeps one minimum per hash function, and SKIM needs the k smallest
  values of one hash. See [deferred work](../deferred-work.md).

## References

1. Nemhauser, Wolsey, Fisher. An analysis of approximations for maximizing submodular set functions—I. _Math.
   Programming_ 14, 1978. https://doi.org/10.1007/BF01588971
2. Minoux. Accelerated greedy algorithms for maximizing submodular set functions. _Optimization Techniques_, LNCIS 7.
   https://doi.org/10.1007/BFb0006528 (year and volume from search metadata, _unverified_)
3. Leskovec, Krause, Guestrin, Faloutsos, VanBriesen, Glance. Cost-effective outbreak detection in networks. KDD 2007.
   https://doi.org/10.1145/1281192.1281239
4. Mirzasoleiman, Badanidiyuru, Karbasi, Vondrák, Krause. Lazier Than Lazy Greedy. AAAI 2015.
   https://doi.org/10.1609/aaai.v29i1.9486
5. Badanidiyuru, Vondrák. Fast algorithms for maximizing submodular functions. SODA 2014.
   https://doi.org/10.1137/1.9781611973402.110
6. Badanidiyuru, Mirzasoleiman, Karbasi, Krause. Streaming submodular maximization: massive data summarization on the
   fly. KDD 2014. https://doi.org/10.1145/2623330.2623637
7. Kazemi, Mitrovic, Zadimoghaddam, Lattanzi, Karbasi. Submodular Streaming in All Its Glory. ICML 2019.
   https://proceedings.mlr.press/v97/kazemi19a.html
8. Kempe, Kleinberg, Tardos. Maximizing the spread of influence through a social network. KDD 2003.
   https://doi.org/10.1145/956750.956769
9. Borgs, Brautbar, Chayes, Lucier. Maximizing Social Influence in Nearly Optimal Time. SODA 2014.
   https://doi.org/10.1137/1.9781611973402.70
10. Tang, Xiao, Shi. Influence Maximization: Near-Optimal Time Complexity Meets Practical Efficiency. SIGMOD 2014.
    https://doi.org/10.1145/2588555.2593670
11. Tang, Shi, Xiao. Influence Maximization in Near-Linear Time: A Martingale Approach. SIGMOD 2015.
    https://doi.org/10.1145/2723372.2723734
12. Cohen, Delling, Pajor, Werneck. Sketch-based Influence Maximization and Computation. CIKM 2014.
    https://doi.org/10.1145/2661829.2662077
13. Bateni, Esfandiari, Mirrokni. Almost Optimal Streaming Algorithms for Coverage Problems. SPAA 2017.
    https://doi.org/10.1145/3087556.3087585
14. McGregor, Vu. Better Streaming Algorithms for the Maximum Coverage Problem. _Theory Comput. Syst._ 63, 2019.
    https://doi.org/10.1007/s00224-018-9878-x
15. Soma, Kakimura, Inaba, Kawarabayashi. Optimal Budget Allocation: Theoretical Guarantee and Efficient Algorithm.
    ICML 2014. https://proceedings.mlr.press/v32/soma14.html
16. Soma, Yoshida. A Generalization of Submodular Cover via the Diminishing Return Property on the Integer Lattice.
    NeurIPS 2015. https://papers.nips.cc/paper_files/paper/2015/hash/7bcdf75ad237b8e02e301f4091fb6bc8-Abstract.html
17. Soma, Yoshida. Maximizing monotone submodular functions over the integer lattice. _Math. Programming_ 172, 2018.
    https://doi.org/10.1007/s10107-018-1324-y
18. Schiabel, Kungurtsev, Marecek. Randomized Algorithms for Monotone Submodular Function Maximization on the Integer
    Lattice. arXiv:2111.10175, 2021. https://arxiv.org/abs/2111.10175
19. Lin, Bilmes. A Class of Submodular Functions for Document Summarization. ACL-HLT 2011.
    https://aclanthology.org/P11-1052/
20. Jaggi. Revisiting Frank-Wolfe: Projection-Free Sparse Convex Optimization. ICML 2013.
    https://proceedings.mlr.press/v28/jaggi13.html
21. Uematsu, Umetani, Kawahara. An efficient branch-and-cut algorithm for submodular function maximization. _J. Oper.
    Res. Soc. Japan_ 63(2), 2020. Preprint of the branch-and-bound version: https://arxiv.org/abs/1811.04177
22. Sakaue, Ishihata. Accelerated Best-First Search With Upper-Bound Computation for Submodular Function Maximization.
    AAAI 2018. https://ojs.aaai.org/index.php/AAAI/article/view/11521
23. Münch, Raach. An Exact Solver for Submodular Knapsack Problems. arXiv:2507.16149, 2025.
    https://arxiv.org/abs/2507.16149
24. Avigdor-Elgrabli, Blocq, Gamzu, Orda. Offline and Online Models of Budget Allocation for Maximizing Influence
    Spread. arXiv:1508.01059, revised 2018. https://arxiv.org/abs/1508.01059
25. Chen, Liu, Du. Streaming submodular maximization under d-knapsack constraints. _J. Comb. Optim._ 45, 2023.
    https://doi.org/10.1007/s10878-022-00951-1
26. Hatano, Fukunaga, Maehara, Kawarabayashi. Lagrangian Decomposition Algorithm for Allocating Marketing Channels.
    AAAI 2015. https://doi.org/10.1609/aaai.v29i1.9358
27. Maehara, Yabe, Kawarabayashi. Budget Allocation Problem with Multiple Advertisers: A Game Theoretic View. ICML 2015.
    https://proceedings.mlr.press/v37/maehara15.html
28. Staib, Jegelka. Robust Budget Allocation via Continuous Submodular Functions. ICML 2017.
    https://proceedings.mlr.press/v70/staib17a.html
29. Hatano, Fukunaga, Kawarabayashi. Adaptive Budget Allocation for Maximizing Influence of Advertisements. IJCAI 2016.
    https://www.ijcai.org/proceedings/2016/507
30. Tran, Pham. Fast Approximation Algorithm for Non-Monotone DR-submodular Maximization under Size Constraint.
    arXiv:2511.02254, 2025. https://arxiv.org/abs/2511.02254
31. Gangopadhyay, Wang, Chiappa, Takamatsu. Adaptive Budget Optimization for Multichannel Advertising Using
    Combinatorial Bandits. arXiv:2502.02920, 2025. https://arxiv.org/abs/2502.02920
