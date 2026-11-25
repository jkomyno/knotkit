---- MODULE SortedBlock ----
EXTENDS Integers, Sequences, FiniteSets

\* A history lists the keys handed to the builder, in call order. Action i chooses Vocabulary[i], stored with the
\* one-byte value <<i>>. The vocabulary is deliberately out of key order and shares prefixes.
Vocabulary == << <<1, 2>>, <<>>, <<1>>, <<1, 2, 0>>, <<1, 1>>, <<2>> >>

\* Every stored key is probed, then misses before, between, and after them.
Probes == Vocabulary \o << <<0>>, <<1, 0>>, <<1, 1, 255>>, <<1, 3>>, <<2, 0>>, <<255>> >>

Sign(x) == IF x < 0 THEN -1 ELSE IF x > 0 THEN 1 ELSE 0

\* Lexicographic byte order with a proper prefix first.
RECURSIVE Cmp(_, _)
Cmp(a, b) ==
  IF a = <<>> /\ b = <<>> THEN 0
  ELSE IF a = <<>> THEN -1
  ELSE IF b = <<>> THEN 1
  ELSE IF Head(a) # Head(b) THEN Sign(Head(a) - Head(b))
  ELSE Cmp(Tail(a), Tail(b))

Initial == <<>>
Step(s, op) == Append(s, op)

\* Building from the history as given succeeds only when its keys strictly ascend; the first adjacent pair that does
\* not decides the error.
RECURSIVE Build(_)
Build(s) ==
  IF Len(s) < 2 THEN "OK"
  ELSE LET c == Cmp(Vocabulary[s[1]], Vocabulary[s[2]])
       IN IF c = 0 THEN "DUPLICATE_KEY" ELSE IF c > 0 THEN "UNSORTED_KEY" ELSE Build(Tail(s))

Entry(i) == <<Vocabulary[i], <<i>>>>

\* The abstract map: the distinct chosen keys ordered by rank under Cmp, independent of the history order.
Sorted(s) ==
  LET chosen == {s[i] : i \in 1..Len(s)}
      rank(k) == Cardinality({j \in chosen : Cmp(Vocabulary[j], Vocabulary[k]) < 0})
  IN [i \in 1..Cardinality(chosen) |-> Entry(CHOOSE k \in chosen : rank(k) = i - 1)]

Option(row) == IF row = <<>> THEN <<>> ELSE <<Head(row)>>

Accept(s, o) ==
  LET all == Sorted(s)
      n == Len(all)
      from(p) == SelectSeq(all, LAMBDA e : Cmp(p, e[1]) <= 0)
      exact(p) == SelectSeq(all, LAMBDA e : e[1] = p)
      within(p, q) == SelectSeq(all, LAMBDA e : Cmp(p, e[1]) <= 0 /\ Cmp(e[1], q) < 0)
  IN o = <<
       Build(s),
       n,
       IF n = 0 THEN <<>> ELSE <<all[1][1]>>,
       IF n = 0 THEN <<>> ELSE <<all[n][1]>>,
       all,
       [i \in 1..Len(Probes) |->
         <<[j \in 1..Len(exact(Probes[i])) |-> exact(Probes[i])[j][2]],
           exact(Probes[i]) # <<>>,
           Option(from(Probes[i])),
           from(Probes[i])>>],
       [i \in 1..Len(Probes) |-> [j \in 1..Len(Probes) |->
         IF Cmp(Probes[j], Probes[i]) < 0 THEN <<FALSE, <<>>>> ELSE <<TRUE, within(Probes[i], Probes[j])>>]]
     >>
====
