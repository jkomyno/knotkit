---- MODULE Snapshots ----
EXTENDS Naturals, Sequences
Initial == <<0, <<>>>>
Step(s, op) == CASE op = 1 -> <<1, s[2]>>
                 [] op = 2 -> <<0, s[2]>>
                 [] OTHER -> <<s[1], Append(s[2], s[1])>>
Observe(s) == s
Accept(s, o) == o = Observe(s)
====
