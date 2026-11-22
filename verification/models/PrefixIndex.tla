---- MODULE PrefixIndex ----
EXTENDS Naturals, Sequences, FiniteSets

Keys == <<"", "a", "aa", "ab", "b", "ba">>

\* The namespace is ordered independently of the insertion history.
\* Each query is the set of key positions satisfying that prefix.
Matches == <<1..6, 2..4, {3}, {}, 5..6, {}>>
Limits == <<0, 1, 2, 6>>

Initial == {}
Step(s, op) == s \cup {op}

OrderedKeys(s) ==
  LET positions == SelectSeq(<<1, 2, 3, 4, 5, 6>>, LAMBDA i : i \in s)
  IN [i \in 1..Len(positions) |-> Keys[positions[i]]]

Bounded(s, selected, limit) ==
  LET row == OrderedKeys(s \cap selected)
  IN IF limit >= Len(row) THEN row ELSE SubSeq(row, 1, limit)

Accept(s, o) ==
  o = <<Cardinality(s), OrderedKeys(s),
        [i \in 1..Len(Matches) |->
          [j \in 1..Len(Limits) |-> Bounded(s, Matches[i], Limits[j])]]>>
====
