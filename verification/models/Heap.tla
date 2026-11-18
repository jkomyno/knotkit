---- MODULE Heap ----
EXTENDS Naturals, FiniteSets
CONSTANT Smallest

Initial == <<<<0, 0, 0>>, 0>>
Residents(s) == {i \in 1..3 : s[i] > 0}

First(s) ==
  IF Residents(s) = {} THEN 0
  ELSE CHOOSE i \in Residents(s) :
         \A j \in Residents(s) : IF Smallest THEN i <= j ELSE i >= j

Step(s, op) ==
  LET counts == s[1]
      root == First(counts)
      rest == IF root = 0 THEN counts ELSE [counts EXCEPT ![root] = @ - 1]
  IN IF op <= 3 THEN <<[counts EXCEPT ![op] = @ + 1], 0>>
     ELSE IF op = 4 \/ root = 0 THEN <<rest, root>>
     ELSE <<[rest EXCEPT ![2] = @ + 1], root>>

Accept(s, o) == o = s
====
