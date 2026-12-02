---- MODULE LeastFixpoint ----
EXTENDS Naturals

Initial == 0
Step(s, op) == op
Bit(s, bit) == (s \div (2^bit)) % 2 = 1
Edge(s, from, to) == Bit(s, 2*from + to)
Seed(s, id) == Bit(s, 4 + id)
Root(s, id) == Bit(s, 6 + id)
\* A simple path on two vertices either stays at its origin or takes one edge.
Reached(s, id) == Root(s, id) \/ (Root(s, 1-id) /\ Edge(s, 1-id, id))
Accepts(s, id) == Seed(s, id) \/ (Edge(s, id, 1-id) /\ Seed(s, 1-id))
Fact(s, id) == IF Reached(s, id) THEN Accepts(s, id) ELSE "unreached"
Accept(s, o) == o = <<Fact(s, 0), Fact(s, 1)>>
====
