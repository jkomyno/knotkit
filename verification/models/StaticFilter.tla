---- MODULE StaticFilter ----
EXTENDS Naturals, Sequences, FiniteSets

\* Action i hands key group i to the builder, repeats included: the Width consecutive key numbers starting at
\* Stride * (i - 1), so groups overlap when Stride < Width. The replay probes every group, including Extra groups
\* that no action can insert, under each of its seeds.
CONSTANTS Stride, Width
Groups == 5
Extra == 2
Seeds == 2

Group(i) == (Stride * (i - 1))..(Stride * (i - 1) + Width - 1)

Initial == <<>>
Step(s, op) == Append(s, op)

\* A filter is exact on what it stores and approximate elsewhere. Each observed group reports whether every key in it
\* answers TRUE and whether some key does. Every inserted key answers TRUE under every seed, an empty filter answers
\* FALSE for every key, and any other answer is an allowed false positive. Rebuilding from the same keys reversed,
\* deduplicated, or sorted serializes to the same bytes.
Accept(s, o) ==
  LET stored == {s[i] : i \in 1..Len(s)}
      empty == stored = {}
  IN /\ o[1] = Cardinality(UNION {Group(i) : i \in stored})
     /\ Len(o[2]) = Seeds
     /\ \A t \in 1..Seeds :
          /\ Len(o[2][t]) = Groups + Extra
          /\ \A k \in 1..(Groups + Extra) :
               /\ k \in stored => o[2][t][k][1] = TRUE
               /\ empty => o[2][t][k][2] = FALSE
     /\ o[3] = empty
     /\ o[4] = TRUE
====
