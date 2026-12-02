---- MODULE PriorityQueue ----
EXTENDS Naturals
CONSTANT Smallest

Initial == <<<<0, 0>>, FALSE>>

Winner(s) ==
  IF s[1] = 0 THEN 2
  ELSE IF s[2] = 0 THEN 1
  ELSE IF (s[1] < s[2]) = Smallest THEN 1 ELSE 2

Step(s, op) ==
  LET keys == s[1]
  IN CASE op <= 2 -> <<IF keys[op] = 0 THEN [keys EXCEPT ![op] = op] ELSE keys, FALSE>>
       [] op = 3 -> <<IF keys[1] > 0 THEN [keys EXCEPT ![1] = 3] ELSE keys, FALSE>>
       [] op = 4 -> <<[keys EXCEPT ![Winner(keys)] = 0], FALSE>>
       [] OTHER  -> <<[keys EXCEPT ![1] = 0], keys[1] > 0>>

Accept(s, o) == o = s
====
