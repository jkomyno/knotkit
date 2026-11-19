---- MODULE FrequencyTable ----
EXTENDS Naturals, Sequences

\* The three counts belong to keys 0, 3, and 4 in a five-key domain.
Initial == << <<0, 0, 0>>, FALSE >>

Step(s, op) ==
  LET counts == s[1]
  IN CASE op <= 3 -> <<[counts EXCEPT ![op] = @ + 1], FALSE>>
       [] op = 7 -> Initial
       [] OTHER -> IF counts[op - 3] = 0 THEN <<counts, TRUE>>
                   ELSE <<[counts EXCEPT ![op - 3] = @ - 1], FALSE>>

Accept(s, o) ==
  LET a == s[1][1]
      b == s[1][2]
      c == s[1][3]
      total == a + b + c
      keys == [i \in 1..total |-> IF i <= a THEN 0 ELSE IF i <= a+b THEN 3 ELSE 4]
  IN o = <<s[2], total, <<a,0,0,b,c>>, <<0,a,a,a,a+b,total>>, b+c, keys>>
====
