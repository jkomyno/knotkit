---- MODULE HnswLine ----
EXTENDS Integers, Sequences, FiniteSets
CONSTANT UpperLayer

Initial == <<0,2,4,6>>
Step(s, op) == Append(s, s[Len(s)] + (IF op = 1 THEN 1 ELSE 3))
Queries == <<0,3,8,19>>

\* M=2 on a strictly increasing line. Each new rightmost point links to its two
\* predecessors. Reverse links fit the 2M base degree. A width-one search
\* visits the nearest point's row, scoring from the routing entry through
\* the winner and two neighbors on either side. Midpoint ties favor lower IDs.
Answer(s, q) ==
  LET d(i) == (s[i]-q)*(s[i]-q)
      winner == CHOOSE i \in 1..Len(s) :
        \A j \in 1..Len(s) : d(i) < d(j) \/ (d(i) = d(j) /\ i <= j)
      \* The second seed gives ID 0 level 2 and ID 4 level 1. At level 1
      \* both are scored, and the closer one starts the base traversal.
      routed == IF UpperLayer /\ Len(s) >= 5 THEN {1,5} ELSE {1}
      start == IF 5 \in routed THEN (IF d(5) < d(1) THEN 5 ELSE 1) ELSE 1
      left == IF start < winner THEN start ELSE winner
      right == IF start > winner THEN start ELSE winner
      base == {i \in 1..Len(s) : left-2 <= i /\ i <= right+2}
      scored == Cardinality(routed \cup base)
  IN <<scored, <<<<winner-1, d(winner)>>>> >>
Accept(s, o) == o = [i \in 1..Len(Queries) |-> Answer(s, Queries[i])]
====
