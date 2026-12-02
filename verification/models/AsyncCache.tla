---- MODULE AsyncCache ----
EXTENDS Naturals, Sequences

Initial == [active |-> 0, cached |-> 0, loads |-> 0, waiting |-> <<>>]

Lookup(s) ==
  IF s.active # 0 \/ s.cached # 0 THEN s
  ELSE LET load == s.loads + 1 IN
    [s EXCEPT !.active = load, !.loads = load, !.waiting = Append(@, load)]

Settle(s, newest, fits) ==
  LET n == Len(s.waiting)
      i == IF newest THEN n ELSE 1
  IN IF n = 0 THEN s
     ELSE LET ownsKey == s.waiting[i] = s.active IN
       [s EXCEPT
         !.active = IF ownsKey THEN 0 ELSE @,
         !.cached = IF ownsKey /\ fits THEN s.waiting[i] ELSE @,
         !.waiting = SubSeq(@, 1, i - 1) \o SubSeq(@, i + 1, n)]

Step(s, op) ==
  CASE op = 1 -> Lookup(s)
    [] op \in {2, 3} -> [s EXCEPT !.active = 0, !.cached = 0]
    [] OTHER -> Settle(s, op = 5, op \in {4, 5})

Accept(s, observed) == observed = <<s.loads, s.cached>>
====
