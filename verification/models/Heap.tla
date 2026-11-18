---- MODULE Heap ----
EXTENDS Naturals, FiniteSets
CONSTANT Smallest

Initial == <<0, 0, 0>>
Residents(s) == {i \in 1..3 : s[i] > 0}

First(s) ==
  IF Residents(s) = {} THEN 0
  ELSE CHOOSE i \in Residents(s) :
         \A j \in Residents(s) : IF Smallest THEN i <= j ELSE i >= j

Step(s, op) ==
  IF op <= 3 THEN [s EXCEPT ![op] = @ + 1]
  ELSE IF First(s) = 0 THEN s
  ELSE [s EXCEPT ![First(s)] = @ - 1]

Observe(s) == s
Accept(s, o) == o = Observe(s)
====
