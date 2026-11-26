---- MODULE LsmCompaction ----
EXTENDS Naturals, Sequences

CONSTANTS Populated, Leveled, Partitioned

\* Zero denotes absence. Physical flushes and merges leave the abstract map unchanged.
Initial == IF Populated THEN <<7, 8, 9, 10>> ELSE <<0, 0, 0, 0>>

Step(s, op) ==
  CASE op = 1 -> [s EXCEPT ![1] = 1]
    [] op = 2 -> [s EXCEPT ![2] = 2]
    [] op = 3 -> [s EXCEPT ![1] = 0]
    [] OTHER -> s

Entry(s, k) == IF s[k] = 0 THEN <<>> ELSE << <<k, s[k]>> >>
Observe(s) == <<s, Entry(s, 1) \o Entry(s, 2) \o Entry(s, 3) \o Entry(s, 4),
               Entry(s, 2) \o Entry(s, 3), <<>>>>

ValidRuns(levels) ==
  /\ Len(levels) >= 1
  /\ \A l \in 1..Len(levels) :
        /\ (~Leveled \/ l = 1 \/ Len(levels[l]) <= 1)
        /\ \A r \in 1..Len(levels[l]) : levels[l][r] > 0

\* At the checked geometry each output file holds at most one record. Closed ranges must be disjoint.
ValidFiles(sizes, ranges) ==
  \A l \in 2..Len(ranges) :
    /\ \A i \in 1..Len(sizes[l]) : sizes[l][i] <= 1
    /\ \A i \in 1..Len(ranges[l]) : \A j \in 1..(i-1) :
         ranges[l][i][2] < ranges[l][j][1] \/ ranges[l][j][2] < ranges[l][i][1]

Accept(s, o) ==
  /\ SubSeq(o, 1, 4) = Observe(s) /\ ValidRuns(o[5])
  /\ ~Partitioned \/ ValidFiles(o[5], o[6])
====
