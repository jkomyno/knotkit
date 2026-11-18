---- MODULE Reservoir ----
EXTENDS Naturals, Sequences
Initial == <<0, <<>>>>
Step(s, op) == LET n == s[1] + 1
                   \* The sixth source yields 2^32-1, then 1. At n=3 and
                   \* n=5 the maximum word lies above the last complete group.
                   remainder == ((65536 % n) * (65536 % n)) % n
                   residue == IF op <= 5 THEN (op - 1) % n
                              ELSE IF remainder = 0 THEN n - 1 ELSE 1 % n
                   slot == residue + 1
               IN <<n, IF n <= 2 THEN Append(s[2], n)
                       ELSE IF slot <= 2 THEN [s[2] EXCEPT ![slot] = n] ELSE s[2]>>
Observe(s) == s
Accept(s, o) == o = Observe(s)
====
