---- MODULE Sketch ----
EXTENDS Naturals, Sequences, Json, TLC
CONSTANT Mode

\* Samples 0..3 are the empty and single-update vectors for this factory.
\* The replay checks their hash-derived coordinates against a second implementation.
Sample(i) == JsonDeserialize("unit" \o ToString(i))
Initial == Sample(0)

Less64(a, b) ==
  \E i \in 1..4 :
    /\ a[i] < b[i]
    /\ \A j \in 1..(i - 1) : a[j] = b[j]

Combine(a, b) ==
  CASE Mode = "minhash"          -> IF Less64(a, b) THEN a ELSE b
    [] Mode = "count-min-sketch" -> a + b
    [] OTHER                     -> IF a > b THEN a ELSE b

Step(s, op) ==
  LET unit == Sample(op)
  IN [i \in 1..Len(s) |-> Combine(s[i], unit[i])]

Observe(s) == s
Accept(s, o) == o = Observe(s)
====
