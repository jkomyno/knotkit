---- MODULE EGraph ----
EXTENDS Naturals, FiniteSets

\* The four terms are a, b, f(a), f(b). Relabel the entire partition on union.
Terms == 1..4
Initial == <<1, 2, 3, 4>>
Pairs == << <<1,2>>, <<3,4>>, <<1,3>>, <<2,3>> >>
Merge(s, x, y) == [i \in Terms |-> IF s[i] = s[y] THEN s[x] ELSE s[i]]
Step(s, op) ==
  LET p == Pairs[op]
      joined == Merge(s, p[1], p[2])
  IN IF joined[1] = joined[2] THEN Merge(joined, 3, 4) ELSE joined

\* Enumerate finite tree costs by height. Positive prices make any repeated
\* class on a minimum-cost path removable, so four levels suffice.
Cheaper(x, y) == IF x < y THEN x ELSE y
Relax(s, previous) ==
  [i \in Terms |->
    Cheaper(previous[i], Cheaper(IF s[i] = s[3] THEN 1 + previous[1] ELSE 100,
                                 IF s[i] = s[4] THEN 1 + previous[2] ELSE 100))]
Costs(s) ==
  LET leaves == [i \in Terms |-> IF s[i] = s[1] THEN 1 ELSE IF s[i] = s[2] THEN 5 ELSE 100]
  IN Relax(s, Relax(s, Relax(s, leaves)))

\* Evaluate the returned tree independently, starting at its leaf. The only
\* stored unary applications have children a and b, respectively.
Parents(s, classes) == {s[k+2] : k \in {j \in 1..2 : s[j] \in classes}}
ValidWitness(s, i, w, minimum) ==
  LET leaf == {s[w[1]]}
      one == Parents(s, leaf)
      two == Parents(s, one)
      layers == <<leaf, one, two, Parents(s, two)>>
  IN /\ w[2] \in 0..3
     /\ s[i] \in layers[w[2]+1]
     /\ w[3] = (IF w[1] = 1 THEN 1 ELSE 5) + w[2]
     /\ w[3] = minimum

Accept(s, o) ==
  /\ o[1] = Cardinality({s[i] : i \in Terms})
  /\ o[2] = [i \in Terms |-> [j \in Terms |-> s[i] = s[j]]]
  /\ LET minima == Costs(s) IN \A i \in Terms : ValidWitness(s, i, o[3][i], minima[i])
====
