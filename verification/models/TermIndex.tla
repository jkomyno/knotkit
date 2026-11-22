---- MODULE TermIndex ----
EXTENDS Naturals, Sequences, FiniteSets

Rows == << <<>>, <<"a", "a">>, <<"b">>, <<"b", "a", "b">>, <<"a", "b", "b", "b", "b", "b">> >>
Initial == <<>>
Step(s, op) == Append(s, Rows[op])

RECURSIVE Tokens(_)
Tokens(s) == IF s = <<>> THEN <<>> ELSE Head(s) \o Tokens(Tail(s))

Count(row, term) == Cardinality({i \in 1..Len(row) : row[i] = term})

Vocabulary(tokens) ==
  LET first == SelectSeq([i \in 1..Len(tokens) |-> i],
                         LAMBDA i : \A j \in 1..(i - 1) : tokens[j] # tokens[i])
  IN [i \in 1..Len(first) |-> tokens[first[i]]]

Postings(s, term) ==
  LET ids == SelectSeq([i \in 1..Len(s) |-> i], LAMBDA i : Count(s[i], term) > 0)
  IN [i \in 1..Len(ids) |-> <<ids[i] - 1, Count(s[ids[i]], term)>>]

\* For one term, IDF, k1 and common factors cancel from the ordering.
\* With b = 3/4, compare TF / (total tokens + 3 * length * document count).
AtLeast(s, term, i, j) ==
  LET total == Len(Tokens(s))
      left == Count(s[i], term) * (total + 3 * Len(s[j]) * Len(s))
      right == Count(s[j], term) * (total + 3 * Len(s[i]) * Len(s))
  IN left > right \/ (left = right /\ i <= j)

RECURSIVE TakeBest(_, _, _, _)
TakeBest(s, term, candidates, limit) ==
  IF limit = 0 \/ candidates = {} THEN <<>>
  ELSE LET best == CHOOSE i \in candidates : \A j \in candidates : AtLeast(s, term, i, j)
       IN <<best - 1>> \o TakeBest(s, term, candidates \ {best}, limit - 1)

Observe(s) ==
  LET keys == Vocabulary(Tokens(s))
      terms == <<"a", "b", "missing">>
      rows == [i \in 1..Len(terms) |-> Postings(s, terms[i])]
      a == {i \in 1..Len(s) : Count(s[i], "a") > 0}
      bEligible == {i \in 1..Len(s) : i % 2 = 0 /\ Count(s[i], "b") > 0}
  IN <<Len(keys), Len(s), Len(Tokens(s)), keys,
       [i \in 1..Len(s) |-> Len(s[i])],
       [i \in 1..Len(rows) |-> Len(rows[i])],
       rows, TakeBest(s, "a", a, 2), TakeBest(s, "b", bEligible, 1)>>

Accept(s, o) == Observe(s) = o
====
