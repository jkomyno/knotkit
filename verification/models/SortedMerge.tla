---- MODULE SortedMerge ----
EXTENDS Naturals, Sequences

\* Separate buckets by value and source. Each remembers the arrival order of ties.
Initial == << <<>>, <<>>, <<>>, <<>> >>

Step(s, op) ==
  LET ordinal == Len(s[1]) + Len(s[2]) + Len(s[3]) + Len(s[4]) + 1
  IN [s EXCEPT ![op] = Append(@, ordinal)]

Entries(key, source, ids) ==
  [i \in 1..Len(ids) |-> <<key, source, ids[i]>>]

Observe(s) ==
  Entries(0, 0, s[1]) \o Entries(0, 1, s[2]) \o
  Entries(1, 0, s[3]) \o Entries(1, 1, s[4])

Accept(s, o) == o = Observe(s)
====
