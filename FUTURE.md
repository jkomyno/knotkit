# Future work

Work the tree has knowingly not started, with the trigger that would justify starting it. This file is tree-level:
[`docs/deferred-work.md`](./docs/deferred-work.md) holds per-package work a shipping package leaves undone, and
[`docs/design/`](./docs/design) holds the reasoning behind what already ships.

A reader deciding whether to open an issue can use this file to see that a gap is known, what it would cost, and what
evidence would move it. Nothing here is promised; an entry without a trigger is a wish, and wishes do not belong here.

## Missing breadth exactly where agents ask first

Knotkit's five invariants make it predictable, but predictability only helps if the tree covers the problems a caller
arrives with. Today it does not, and the missing packages are not the obscure ones: they are the structures a coding
agent reaches for in the first minute of a task, before it has any evidence that a sketch, a trie, or an evolutionary
search is the right shape. Where the tree has no answer it routes those callers outward, which means the invariants an
agent learned on `knotkit/heap` stop applying at exactly the moment it leaves.

Two things are missing, and they cost differently.

The first is **breadth of the shipped contracts**. The candidates below are ordered by how often a caller asks for them
and by how cheaply they fit the existing layers. Each extends a layer of the tower that already exists, not a new
concept.

| Need                                        | Shape it would take                                                                                               | Trigger                                                                                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| ordered set over comparator keys            | a set view of the indexed ordered map                                                                             | a caller needs ordered set operations over noninteger keys and carries a dummy value in the map                 |
| range minima or maxima over a mutable array | `knotkit/segment-tree` for aggregates beyond the frequency sums in [frequency tables](./packages/frequency-table) | a benchmarked workload needs range minima or maxima after point updates                                         |
| descriptive sample statistics               | mean, variance, quantiles, and summary of a sample, beside the distributions in `knotkit/distribution`            | a caller computes sample moments or quantiles by hand before passing them to a distribution or test             |
| Student's t-distribution and t-tests        | a `t` distribution kind and one-sample, paired, and Welch two-sample tests in `knotkit/hypothesis-test`           | a caller needs a p-value for a mean comparison and leaves for SciPy, with a fixture to verify against it        |
| F-distribution and one-way ANOVA            | an `f` distribution kind and a one-way ANOVA in `knotkit/hypothesis-test`                                         | a caller compares more than two group means and has a SciPy-verified fixture                                    |
| nonparametric two-sample tests              | Mann–Whitney U and Kolmogorov–Smirnov two-sample tests in `knotkit/hypothesis-test`                               | a caller compares two samples without a normality assumption and has a SciPy-verified fixture                   |
| budgeted monotone submodular maximization   | an L3 package of `greedy`, `lazy-greedy`, and `stochastic-greedy` solvers over an injected marginal-gain oracle   | a second problem, likely RR-set influence maximization, needs the contract `problems/budget-allocation` defines |

The second is **density inside the packages that do ship**. `knotkit/heap` has no `delete`, so a scheduler can lower a
key but cannot cancel an entry, and it exposes no iterator, so the first line a caller writes —
`for (const value of heap)` — does not compile. Both are recorded per package in
[`docs/deferred-work.md`](./docs/deferred-work.md) rather than here, because they need a design pass on a package that
exists, not a new package. They are named in this section only because they decide whether a caller stays, which is the
same question the table above answers.

Triggers, not dates. A row moves when the stated evidence appears, and not because the tree looks incomplete without it:
a package that ships because a table had a gap is a package somebody has to keep correct forever.

## Research leads

- **Dense output and event location for ODEs.** Start with an RK23 step and cubic Hermite interpolation, then locate a
  damped oscillator's zero crossings against its analytic solution. Start when a consumer needs queries between accepted
  steps or needs to locate events without shrinking every step.
  [Continuous Extensions](https://homepage.math.uiowa.edu/~ljay/publications.dir/ContinuousExtensions.pdf)
- **EV charging-site coverage.** Given candidate sites and a budget, choose the sites that cover the most demand and
  compare greedy and lazy greedy with `problems/budget-allocation`. Start when a reproducible demand and coverage
  fixture can test whether both problems need the same marginal-gain contract.
  [AIC charging project](https://www.aic.fel.cvut.cz/projects/skoda-auto-ev-fleet-charging)
- **Online fixed-lag forecasting.** Compare a bounded-window predictor with persistence and a Kalman filter. Start when
  a reproducible stream with a known shift or noise change supports a sweep over lag, process noise, and forecast error.
  [Forecasting paper](https://arxiv.org/abs/1809.05870)
- **Coupled AIMD under shared capacity.** Simulate flows competing for one resource under injected policies, then
  compare utilization and allocation fairness. Start when a bounded deterministic trace can expose differences between
  policies that a single flow cannot. [AIMD paper](https://arxiv.org/abs/2209.13273)
