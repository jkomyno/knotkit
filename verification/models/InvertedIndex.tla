---- MODULE InvertedIndex ----
EXTENDS Naturals, Sequences

\* Record count, postings for the first and second keys, and their union.
Initial == <<0, <<>>, <<>>, <<>>>>

\* Append an empty record, a record with the first key twice, a record with
\* the second key, or a record carrying both keys and a duplicate.
Step(s, op) ==
  LET id == s[1]
  IN <<id + 1,
       IF op \in {2, 4} THEN Append(s[2], id) ELSE s[2],
       IF op \in {3, 4} THEN Append(s[3], id) ELSE s[3],
       IF op = 1 THEN s[4] ELSE Append(s[4], id)>>

Accept(s, o) == s = o
====
