---- MODULE OrderedMap ----
EXTENDS Naturals, Sequences

Initial == <<0, 0, 0>>

Step(s, op) ==
  CASE op <= 3 -> [s EXCEPT ![op] = op]
    [] op = 4 -> [s EXCEPT ![2] = 9]
    [] OTHER -> [s EXCEPT ![op - 4] = 0]

Entry(s, k) == IF s[k] = 0 THEN <<>> ELSE << <<k, s[k]>> >>
Observe(s) ==
  LET a == Entry(s,1)
      b == Entry(s,2)
      c == Entry(s,3)
      all == a \o b \o c
  IN <<Len(all), s, <<Len(a), Len(a \o b), Len(all)>>, all, all, a \o b>>

Accept(s, o) == o = Observe(s)
====
