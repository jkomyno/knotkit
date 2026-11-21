---- MODULE DijkstraTargets ----
EXTENDS Naturals, Integers, Sequences

Initial == 0
Step(s, op) == op

Has(mask, bit) == (mask \div bit) % 2 = 1
GoalDistances(distances, goals) == {distances[i + 1] : i \in goals}

\* Enumerate the possible paths on the four-vertex directed acyclic graph.
\* Use 100 for no path, above the cost of every path in this graph.
Observe(s) ==
  LET roads == s % 32
      targets == s \div 32
      goals == {i \in 1..3 : Has(targets, 2 ^ (i - 1))}
      d1 == IF Has(roads, 1) THEN 1 ELSE 100
      via1 == d1 < 100 /\ Has(roads, 4)
      d2 == IF via1 THEN 3 ELSE IF Has(roads, 2) THEN 8 ELSE 100
      via2 == d2 < 100 /\ Has(roads, 16)
      d3 == IF via2 THEN d2 + 20 ELSE IF Has(roads, 8) THEN 50 ELSE 100
      distances == <<0, d1, d2, d3>>
      parents == <<-1, 0, IF via1 THEN 1 ELSE 0, IF via2 THEN 2 ELSE 0>>
      requested == GoalDistances(distances, goals)
      cutoff == IF requested = {} THEN 100
                ELSE CHOOSE d \in requested : \A other \in requested : other <= d
      final(i) == distances[i] < 100 /\ distances[i] <= cutoff
      outgoing == <<Has(roads, 1) \/ Has(roads, 2) \/ Has(roads, 8), Has(roads, 4), Has(roads, 16), FALSE>>
      expanded == {i \in 1..4 : outgoing[i] /\ distances[i] < cutoff}
  IN << [i \in 1..4 |-> IF final(i) THEN distances[i] ELSE -1],
        [i \in 1..4 |-> IF final(i) THEN parents[i] ELSE -1],
        SelectSeq(<<0, 1, 2, 3>>, LAMBDA vertex : vertex + 1 \in expanded) >>

Accept(s, observation) == observation = Observe(s)
====
