---- MODULE StringDistances ----
EXTENDS Naturals, Integers, Sequences, FiniteSets

\* a,b,c,d and the astral symbol in their JavaScript lexicographic order.
Words == << <<>>, <<1>>, <<2>>, <<1,1>>, <<1,2>>, <<2,1>>, <<2,2>>,
            <<1,1,1>>, <<1,1,2>>, <<1,2,1>>, <<1,2,2>>, <<2,1,1>>, <<2,1,2>>, <<2,2,1>>, <<2,2,2>>,
            <<3,1>>, <<1,2,3>>, <<5,1>>, <<1,5>>, <<3,1,1,2,3,4>>, <<1,2,3,1,2,3,4>> >>
Initial == <<<<>>, <<>>>>
Step(s, op) == <<s[2], Words[op]>>

Abs(x) == IF x < 0 THEN -x ELSE x
Min(x, y) == IF x <= y THEN x ELSE y
Max(x, y) == IF x >= y THEN x ELSE y

RECURSIVE Longest(_, _)
Longest(a, b) ==
  IF Len(a) = 0 \/ Len(b) = 0 THEN 0
  ELSE IF Head(a) = Head(b) THEN 1 + Longest(Tail(a), Tail(b))
  ELSE Max(Longest(Tail(a), b), Longest(a, Tail(b)))

\* A weighted alignment either leaves a leading symbol unmatched or pairs both leading symbols.
\* The reference uses exact quarter units and recurses on whole suffixes.
RECURSIVE Alignment(_, _, _)
Alignment(a, b, directional) ==
  IF Len(a) = 0 THEN 4 * Len(b)
  ELSE IF Len(b) = 0 THEN 5 * Len(a)
  ELSE LET sub == IF Head(a) = Head(b) THEN 0
                  ELSE IF directional /\ Head(a) = 1 /\ Head(b) = 2 THEN 1 ELSE 7
       IN Min(Min(5 + Alignment(Tail(a), b, directional),
                  4 + Alignment(a, Tail(b), directional)),
              sub + Alignment(Tail(a), Tail(b), directional))

RECURSIVE Before(_, _)
Before(a, b) ==
  IF Len(a) = 0 THEN TRUE
  ELSE IF Head(a) # Head(b) THEN Head(a) < Head(b)
  ELSE Before(Tail(a), Tail(b))

RECURSIVE Matches(_, _, _, _, _)
Matches(a, b, radius, i, used) ==
  IF i > Len(a) THEN <<>>
  ELSE LET eligible == { j \in 1..Len(b) : j \notin used /\ Abs(j - i) <= radius /\ a[i] = b[j] }
       IN IF eligible = {} THEN Matches(a, b, radius, i + 1, used)
          ELSE LET j == CHOOSE k \in eligible : \A p \in eligible : k <= p
               IN << <<i, j>> >> \o Matches(a, b, radius, i + 1, used \cup {j})

JaroRatio(a, b) ==
  IF a = b THEN <<1, 1>>
  ELSE LET pairs == Matches(a, b, Max(0, Len(b) \div 2 - 1), 1, {})
           m == Len(pairs)
       IN IF m = 0 THEN <<0, 1>>
          ELSE LET u == {pairs[i][2] : i \in 1..m}
                   indices == SelectSeq([i \in 1..Len(b) |-> i], LAMBDA i : i \in u)
                   out == Cardinality({i \in 1..m : a[pairs[i][1]] # b[indices[i]]})
                   scale == 2 * m * Len(a) * Len(b)
                   numerator == 2 * m * m * (Len(a) + Len(b)) + scale - out * Len(a) * Len(b)
               IN <<numerator, 3 * scale>>

Similarity(a, b) ==
  LET forward == Len(a) < Len(b) \/ (Len(a) = Len(b) /\ Before(a, b))
      ratio == IF forward THEN JaroRatio(a, b) ELSE JaroRatio(b, a)
      n == ratio[1]
      d == ratio[2]
      prefix == Cardinality({i \in 1..Min(4, Min(Len(a), Len(b))) : SubSeq(a, 1, i) = SubSeq(b, 1, i)})
  IN IF 10 * n <= 7 * d THEN ratio ELSE <<10 * n + prefix * (d - n), 10 * d>>

Accept(s, observation) ==
  LET a == s[1]
      b == s[2]
      edits == observation[1]
      score == Similarity(a, b)
  IN /\ observation[2] = [i \in 1..4 |-> IF edits >= 0 /\ edits < i THEN edits ELSE -1]
     /\ observation[3] = Len(a) + Len(b) - 2 * Longest(a, b)
     /\ Abs(observation[4] * score[2] - 100000 * score[1]) <= score[2]
     /\ observation[5] = Alignment(a, b, FALSE)
     /\ observation[6] = Alignment(a, b, TRUE)
====
