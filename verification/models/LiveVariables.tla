---- MODULE LiveVariables ----
EXTENDS Naturals

Initial == 0
Step(s, op) == op
Bits(mask, bit) == (mask \div bit) % 2 = 1
Edge(s, i, j) == Bits(s, 2 ^ (2*i+j))
Uses(s, i) == Bits(s, 16 * 2^i)
Defines(s, i) == Bits(s, 64 * 2^i)
\* With two blocks, a simple path witnessing a use either starts there or
\* takes one edge to the other block, without a definition in the first.
LiveIn(s, i) == Uses(s, i) \/ (~Defines(s,i) /\ Edge(s,i,1-i) /\ Uses(s,1-i))
LiveOut(s, i) == \E j \in 0..1 : Edge(s,i,j) /\ LiveIn(s,j)
Accept(s, o) == o = << <<LiveIn(s,0), LiveIn(s,1)>>, <<LiveOut(s,0), LiveOut(s,1)>> >>
====
