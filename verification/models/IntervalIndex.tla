---- MODULE IntervalIndex ----
EXTENDS Integers, Sequences, FiniteSets

\* Actions 1-4 add a closed interval whose value is the action number. 5 deletes id 0, 6 deletes the id the last
\* add returned (or id -1 before any add), and 7 clears. Repeating an add stores a duplicate interval under a new id.
Adds == << <<1, 2>>, <<2, 3>>, <<0, 4>>, <<3, 3>> >>
Points == <<-1, 0, 1, 2, 3, 4, 5>>
Ranges == << <<-1, 0>>, <<1, 1>>, <<2, 2>>, <<3, 3>>, <<3, 5>>, <<4, 6>>, <<5, 6>>, <<0, 5>> >>
Ids == 0..4

\* State <<entries, next id, last return>>. An entry is <<id, start, end, value>>. Returns are the id from add,
\* 1 or 0 from delete, -1 from clear, and -2 before any call.
Initial == <<{}, 0, -2>>

Remove(s, id) ==
  LET hit == {e \in s[1] : e[1] = id}
  IN <<s[1] \ hit, s[2], IF hit = {} THEN 0 ELSE 1>>

Step(s, op) ==
  CASE op <= 4 -> <<s[1] \cup {<<s[2], Adds[op][1], Adds[op][2], op>>}, s[2] + 1, s[2]>>
    [] op = 5 -> Remove(s, 0)
    [] op = 6 -> Remove(s, s[2] - 1)
    [] OTHER -> <<{}, s[2], -1>>

\* Walks run in ascending (start, id) order.
Before(f, e) == f[2] < e[2] \/ (f[2] = e[2] /\ f[1] < e[1])
Sorted(entries) ==
  [i \in 1..Cardinality(entries) |->
    CHOOSE e \in entries : Cardinality({f \in entries : Before(f, e)}) = i - 1]

Accept(s, o) ==
  LET all == Sorted(s[1])
      byId(id) == {e \in s[1] : e[1] = id}
  IN o = <<
       Cardinality(s[1]),
       s[3],
       [i \in 1..Cardinality(Ids) |->
         <<byId(i - 1) # {}, IF byId(i - 1) = {} THEN <<>> ELSE <<CHOOSE e \in byId(i - 1) : TRUE>>>>],
       all,
       [i \in 1..Len(Points) |-> SelectSeq(all, LAMBDA e : e[2] <= Points[i] /\ Points[i] <= e[3])],
       [i \in 1..Len(Ranges) |-> SelectSeq(all, LAMBDA e : e[2] <= Ranges[i][2] /\ Ranges[i][1] <= e[3])]
     >>
====
