---- MODULE Cache ----
EXTENDS Naturals, FiniteSets
CONSTANT Weighted
\* Track every possible resident set under capacity. A concrete policy picks
\* one victim order. The executable policy oracle separately checks that order.
Weight(k) == IF Weighted THEN k ELSE 1
Capacity == IF Weighted THEN 4 ELSE 2
Total(r) == (IF 1 \in r THEN Weight(1) ELSE 0)
          + (IF 2 \in r THEN Weight(2) ELSE 0)
          + (IF 3 \in r THEN Weight(3) ELSE 0)
Fits(r, k) == Total(r \cup {k}) <= Capacity
Survivors(r,k) == IF Fits(r,k) THEN {r \cup {k}} ELSE
  {q \in SUBSET (r \cup {k}) : /\ k \in q /\ Total(q) <= Capacity
      /\ \E last \in r \ q : Total(q \cup {last}) > Capacity}
Initial == {{}}
Step(s, op) == CASE op <= 3 -> UNION {Survivors(r,op) : r \in s}
                 [] op = 5 -> {r \ {2} : r \in s}
                 [] op = 6 -> {{}}
                 [] OTHER -> s
\* The replay peeks at every key after each history. One tick is a full TTL.
Accept(s, o) == LET r == {k \in 1..3 : o[3][k] = 1}
                IN /\ r \in s /\ o[1] = Cardinality(r) /\ o[2] = Total(r)
====
