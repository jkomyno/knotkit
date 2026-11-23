---- MODULE RateLimit ----
EXTENDS Naturals, Sequences, FiniteSets

\* One bounded model for the four meters and for the keyed table, selected by Kind:
\*   1 fixed-window, 2 sliding-window-log, 3 sliding-window-counter,
\*   4 token-bucket, 5 keyed table over a fixed-window meter.
\* Mode is the table's full choice: 1 refuse, 2 allow-untracked. The plan runs 1, and
\* the replay holds choice 2 against it decision for decision.
\*
\* The abstraction is the promise, not the encoding. A meter's state is the weight its
\* own rule may still admit: this window's spend, the instants of the units still inside
\* the trailing window, the two anchored windows' spends, or the bucket's debt. A denial
\* carries the least whole millisecond after which the same take fits, which is what
\* FitsAt and LeastOf express without repeating a kind's arithmetic.
CONSTANTS Capacity, Window, Refill, Kind, Mode

MaxWait == Capacity * Window

\* The plans build the table with maxKeyCount 1, so one key is held and one can be forgotten.
MaxKeys == 1

\* Clock, outcome codes, retry waits, the instants of the buffered units, this window's
\* spend, the previous window's spend or the bucket's debt, and the table's live keys.
Initial == <<0, <<>>, <<>>, <<>>, 0, 0, {}>>

Crossings(s, m) == (s[1] + m) \div Window - s[1] \div Window

\* The buffered units still inside the trailing window ending at `at`, counted with their
\* multiplicity: one entry per admitted unit, so two units taken at one instant are two.
LiveUnits(log, at) == {j \in 1..Len(log) : log[j] + Window > at}

Units(log, at) == Cardinality(LiveUnits(log, at))

LiveInstants(log, at) == {log[j] : j \in LiveUnits(log, at)}

GreatestIn(set) == CHOOSE i \in set : \A j \in set : i >= j

\* Whether a take of `w` fits `m` milliseconds from now with no other traffic.
\* Kind 1 and the table's meter read this window's spend; kind 2 the units still inside
\* the trailing window; kind 3 the weighted two-window estimate the package documents;
\* kind 4 the debt one refillAmount of weight pays down per window.
FitsAt(s, w, m) ==
  CASE Kind = 2 ->
         Units(s[4], s[1] + m) + w <= Capacity
    [] Kind = 3 ->
         LET at == s[1] + m
             k == Crossings(s, m)
             elapsed == at - (at \div Window) * Window
             cur == IF k = 0 THEN s[5] ELSE 0
             prev == IF k = 0 THEN s[6] ELSE IF k = 1 THEN s[5] ELSE 0
         IN prev * (Window - elapsed) + (cur + w) * Window <= Capacity * Window
    [] Kind = 4 ->
         (IF m * Refill >= s[6] THEN 0 ELSE s[6] - m * Refill) + w * Window <= Capacity * Window
    [] OTHER ->
         (IF Crossings(s, m) = 0 THEN s[5] ELSE 0) + w <= Capacity

LeastOf(s, w) == CHOOSE m \in 1..MaxWait : FitsAt(s, w, m) /\ \A j \in 1..(m - 1) : ~FitsAt(s, w, j)

\* One decision as a pair: 1 allowed, 2 denied, 3 never-fits, and the least wait a denial reports.
Decide(s, w) ==
  IF w > Capacity THEN <<3, 0>>
  ELSE IF FitsAt(s, w, 0) THEN <<1, 0>>
  ELSE <<2, LeastOf(s, w)>>

Record(s, d) == <<s[1], Append(s[2], d[1]), Append(s[3], d[2]), s[4], s[5], s[6], s[7]>>

\* One take of `w` units appends `w` instants. Capacity is 2 or 3 in the plans.
AddUnits(log, at, w) ==
  CASE w = 1 -> Append(log, at)
    [] w = 2 -> Append(Append(log, at), at)
    [] OTHER -> Append(Append(Append(log, at), at), at)

Take(s, w) ==
  LET d == Decide(s, w)
      r == Record(s, d)
  IN IF d[1] # 1 THEN r
     ELSE CASE Kind = 2 -> [r EXCEPT ![4] = AddUnits(s[4], s[1], w)]
            [] Kind = 3 -> [r EXCEPT ![5] = @ + w]
            [] Kind = 4 -> [r EXCEPT ![6] = @ + w * Window]
            [] OTHER -> [r EXCEPT ![5] = @ + w]

Peek(s, w) == Record(s, Decide(s, w))

Tick(s) ==
  LET t == s[1] + 1
      k == t \div Window - s[1] \div Window
  IN CASE Kind = 2 -> [s EXCEPT ![1] = t]
       [] Kind = 3 -> [s EXCEPT ![1] = t,
                          ![5] = IF k = 0 THEN s[5] ELSE 0,
                          ![6] = IF k = 0 THEN s[6] ELSE IF k = 1 THEN s[5] ELSE 0]
       [] Kind = 4 -> [s EXCEPT ![1] = t, ![6] = IF s[6] <= Refill THEN 0 ELSE s[6] - Refill]
       [] OTHER -> [s EXCEPT ![1] = t, ![5] = IF k = 0 THEN s[5] ELSE 0]

\* A meter's actions: take one, two, or three units, peek two units, or let one millisecond pass.
MeterStep(s, op) ==
  IF op = 5 THEN Tick(s)
  ELSE IF op = 4 THEN Peek(s, 2)
  ELSE Take(s, op)

\* The table answers for a key it does not hold with a meter no key owns, before its own
\* bound matters: a weight above capacity never fits. A tracked key spends against its own
\* meter. A new key is held when there is room or when the held key's meter is fresh, so
\* forgetting never changes a later decision; otherwise Mode decides.
TableTakeDecision(s, k, w) ==
  IF w > Capacity THEN <<3, 0>>
  ELSE IF k \in s[7] THEN Decide(s, w)
  ELSE IF Cardinality(s[7]) < MaxKeys THEN <<1, 0>>
  ELSE IF s[5] = 0 THEN <<1, 0>>
  ELSE IF Mode = 1 THEN <<4, 0>>
  ELSE <<5, 0>>

TablePeekDecision(s, k, w) ==
  IF k \in s[7] THEN Decide(s, w)
  ELSE IF w > Capacity THEN <<3, 0>>
  ELSE <<1, 0>>

TableTake(s, k, w) ==
  LET d == TableTakeDecision(s, k, w)
      r == Record(s, d)
  IN IF d[1] # 1 THEN r
     ELSE [r EXCEPT ![7] = {k}, ![5] = IF k \in s[7] THEN s[5] + w ELSE w]

\* The table's actions: take one unit for key a, one for key b, three for key a, peek key a,
\* or let one millisecond pass.
TableStep(s, op) ==
  IF op = 5 THEN Tick(s)
  ELSE IF op = 4 THEN Record(s, TablePeekDecision(s, 1, 1))
  ELSE IF op = 3 THEN TableTake(s, 1, 3)
  ELSE TableTake(s, op, 1)

Step(s, op) == IF Kind = 5 THEN TableStep(s, op) ELSE MeterStep(s, op)

\* The least whole wait after which the meter's state equals a fresh one's, or zero when it
\* already does. For the token bucket the debt is `refillAmount` times the lead, so the wait
\* is the debt divided by the refill amount, rounded up.
FreshAfter(s) ==
  CASE Kind = 1 -> IF s[5] = 0 THEN 0 ELSE (s[1] \div Window + 1) * Window - s[1]
    [] Kind = 2 -> IF Units(s[4], s[1]) = 0 THEN 0
                   ELSE GreatestIn(LiveInstants(s[4], s[1])) + Window - s[1]
    [] Kind = 3 -> IF s[5] = 0 /\ s[6] = 0 THEN 0 ELSE (s[1] \div Window + 2) * Window - s[1]
    [] OTHER -> (s[6] + Refill - 1) \div Refill

MeterCodes(s) == <<Decide(s, 1)[1], Decide(s, 2)[1], Decide(s, 3)[1]>>
MeterRetries(s) == <<Decide(s, 1)[2], Decide(s, 2)[2], Decide(s, 3)[2]>>
TableCodes(s, k) == <<TablePeekDecision(s, k, 1)[1], TablePeekDecision(s, k, 2)[1],
                       TablePeekDecision(s, k, 3)[1]>>
TableRetries(s, k) == <<TablePeekDecision(s, k, 1)[2], TablePeekDecision(s, k, 2)[2],
                         TablePeekDecision(s, k, 3)[2]>>

\* The replay reports the recorded decisions and retry waits, then asks the meter for every
\* weight it can decide on without spending, then how long it stays unfresh. The table
\* reports its size instead of a fresh instant, and answers for every key and weight.
Accept(s, o) ==
  IF Kind = 5 THEN
    /\ o[1] = Cardinality(s[7])
    /\ o[2] = s[2]
    /\ o[3] = s[3]
    /\ o[4] = <<TableCodes(s, 1), TableCodes(s, 2)>>
    /\ o[5] = <<TableRetries(s, 1), TableRetries(s, 2)>>
  ELSE
    /\ o[1] = s[2]
    /\ o[2] = s[3]
    /\ o[3] = MeterCodes(s)
    /\ o[4] = MeterRetries(s)
    /\ o[5] = FreshAfter(s)
====
