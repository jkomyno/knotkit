---- MODULE HnswDuplicates ----
EXTENDS Naturals, Sequences

\* All points coincide and the first ten sampled levels are zero (M=2,
\* seed 239). New vertices choose the smallest two existing IDs. The
\* entry's reverse list retains its four smallest neighbors when pruned.
Initial == 4
Step(n, op) == n + op
Accept(n, o) ==
  LET reached == IF n < 5 THEN n ELSE 5
      full == [i \in 1..reached |-> <<i-1, 0>>]
  IN o = <<<<reached, full>>, <<reached, <<<<0, 0>>>>>> >>
====
