---- MODULE Partition ----
EXTENDS Naturals, FiniteSets
Initial == <<1, 2, 3>>
Pairs == <<<<1,2>>, <<2,3>>, <<1,3>>>>
Step(s, op) == LET p == Pairs[op]
               IN [i \in 1..3 |-> IF s[i] = s[p[2]] THEN s[p[1]] ELSE s[i]]
Observe(s) == <<Cardinality({s[i] : i \in 1..3}),
                [i \in 1..3 |-> IF s[Pairs[i][1]] = s[Pairs[i][2]] THEN 1 ELSE 0]>>
Accept(s, o) == o = Observe(s)
====
