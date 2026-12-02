---- MODULE StronglyConnectedComponents ----
EXTENDS Naturals, Integers, Sequences

Initial == 0
Step(s, op) == op

Vertices == 1..3
Edge(mask, u, v) == (mask \div (2 ^ (3 * (u - 1) + (v - 1)))) % 2 = 1

\* A shortest path between vertices on this graph uses at most two edges.
Reach(mask, u, v) ==
  \/ u = v
  \/ Edge(mask, u, v)
  \/ \E w \in Vertices : Edge(mask, u, w) /\ Edge(mask, w, v)

Accept(mask, observation) ==
  LET count == observation[1]
      component == observation[2]
  IN /\ count \in 1..3
     /\ Len(component) = 3
     /\ {component[u] : u \in Vertices} = 0..(count - 1)
     /\ \A u, v \in Vertices :
          /\ (component[u] = component[v]) = (Reach(mask, u, v) /\ Reach(mask, v, u))
          /\ Edge(mask, u, v) => component[u] <= component[v]
====
