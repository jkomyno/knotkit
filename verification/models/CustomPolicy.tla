---- MODULE CustomPolicy ----
EXTENDS Naturals

\* One resident, and a victim selector that is valid, returns a missing
\* key, or reads the cache from inside the callback.
Initial == <<0, 3>>

Step(s, op) ==
  IF op > 2 THEN <<s[1], op>>
  ELSE IF s[1] = 0 \/ op = s[1] \/ s[2] = 3 THEN <<op, s[2]>>
  ELSE s

Accept(s, o) == o = s[1]
====
