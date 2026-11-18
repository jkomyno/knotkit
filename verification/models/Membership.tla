---- MODULE Membership ----
EXTENDS Naturals, FiniteSets
CONSTANT Width

Initial == {}

Step(s, op) ==
  IF op <= Width THEN s \cup {op} ELSE s \ {op - Width}

Observe(s) ==
  <<Cardinality(s), [i \in 1..Width |-> IF i \in s THEN 1 ELSE 0]>>

Accept(s, o) == o = Observe(s)
====
