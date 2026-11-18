---- MODULE Deque ----
EXTENDS Naturals, Sequences
Initial == <<>>
Step(s, op) == CASE op = 1 -> <<1>> \o SubSeq(s, 1, IF Len(s) = 2 THEN 1 ELSE Len(s))
                 [] op = 2 -> Append(IF Len(s) = 2 THEN Tail(s) ELSE s, 2)
                 [] s = <<>> -> s
                 [] op = 3 -> Tail(s)
                 [] OTHER -> SubSeq(s, 1, Len(s) - 1)
Observe(s) == s
Accept(s, o) == o = Observe(s)
====
