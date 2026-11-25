---- MODULE PrefixEnd ----
EXTENDS Naturals, Sequences, FiniteSets

\* Each action appends one byte to the prefix.
Appended == <<0, 1, 254, 255>>

\* Every key of up to four bytes, with 2 so that the increment of a 1 is itself a key.
Universe == UNION {[1..n -> {0, 1, 2, 254, 255}] : n \in 0..4}

Initial == <<>>
Step(s, op) == Append(s, Appended[op])

RECURSIVE Strip(_)
Strip(p) == IF p # <<>> /\ p[Len(p)] = 255 THEN Strip(SubSeq(p, 1, Len(p) - 1)) ELSE p

\* No finite bound exists for an empty or all-0xff prefix; the replay reports it as <<>>.
End(p) ==
  LET q == Strip(p)
  IN IF q = <<>> THEN <<>> ELSE Append(SubSeq(q, 1, Len(q) - 1), q[Len(q)] + 1)

StartsWith(k, p) == Len(p) <= Len(k) /\ SubSeq(k, 1, Len(p)) = p

\* The replay lists every universe key in [prefix, end) once. Those must be exactly the keys starting with the prefix.
Accept(s, o) ==
  LET inRange == {o[2][i] : i \in 1..Len(o[2])}
      expected == {k \in Universe : StartsWith(k, s)}
  IN /\ o[1] = End(s)
     /\ inRange = expected
     /\ Len(o[2]) = Cardinality(expected)
====
