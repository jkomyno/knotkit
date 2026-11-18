---- MODULE PriorityQueue ----
EXTENDS Naturals
CONSTANT Smallest
Initial == <<0,0>>
Winner(s) == IF s[1] = 0 THEN 2 ELSE IF s[2] = 0 THEN 1
             ELSE IF (s[1] < s[2]) = Smallest THEN 1 ELSE 2
Step(s, op) == CASE op <= 2 -> IF s[op] = 0 THEN [s EXCEPT ![op] = op] ELSE s
                 [] op = 3 -> IF s[1] > 0 THEN [s EXCEPT ![1] = 3] ELSE s
                 [] OTHER -> [s EXCEPT ![Winner(s)] = 0]
Observe(s) == s
Accept(s, o) == o = Observe(s)
====
