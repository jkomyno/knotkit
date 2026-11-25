---- MODULE KeyEncoding ----
EXTENDS Integers, Sequences

CONSTANT Family

\* A key is a tuple: a sequence of parts <<kind, direction, value>>.
\* Kinds are the wire tags: bytes 1, string 2, uint32 3, int32 4, uint64 5, int64 6, float64 7.
\* Direction 1 is descending and adds 128 to the tag.
\* A byte string is its bytes and a string its Unicode code points.
\* A number is its dense rank in native order over the replay's vocabulary, so -0 shares the rank of 0.
Bytes == << <<>>, <<0>>, <<0, 0>>, <<0, 1>>, <<0, 255>>, <<1>>, <<1, 0>>, <<255>>, <<255, 0>>, <<255, 255>> >>
Strings == << <<>>, <<0>>, <<97>>, <<97, 0>>, <<97, 98>>, <<233>>, <<57344>>, <<65279>>, <<65279, 97>>, <<65536>> >>
Ranks == [
  uint32 |-> <<1, 2, 3, 4, 5, 6>>,
  int32 |-> <<1, 2, 3, 4, 5, 6>>,
  uint64 |-> <<1, 2, 3, 4, 5>>,
  int64 |-> <<1, 2, 3, 4, 5>>,
  float64 |-> <<1, 2, 3, 4, 5, 5, 6, 7, 8, 9>>
]
Kind == [bytes |-> 1, string |-> 2, uint32 |-> 3, int32 |-> 4, uint64 |-> 5, int64 |-> 6, float64 |-> 7]

\* Each scalar family runs every vocabulary value ascending, then every value descending.
ScalarKeys ==
  LET values == CASE Family = "bytes" -> Bytes
                  [] Family = "string" -> Strings
                  [] OTHER -> Ranks[Family]
      n == Len(values)
  IN [i \in 1..(2 * n) |-> << <<Kind[Family], IF i > n THEN 1 ELSE 0, values[((i - 1) % n) + 1]>> >>]

\* Composite schemas (string, uint64 descending) and (bytes descending, int32), with prefixes and mixed tags.
Composite == <<
  <<>>,
  << <<2, 0, <<97>>>> >>,
  << <<2, 0, <<97>>>>, <<5, 1, 3>> >>,
  << <<2, 0, <<97>>>>, <<5, 1, 2>> >>,
  << <<2, 0, <<97>>>>, <<5, 1, 5>> >>,
  << <<2, 0, <<97, 0>>>>, <<5, 1, 1>> >>,
  << <<2, 0, <<98>>>>, <<5, 1, 1>> >>,
  << <<1, 1, <<>>>>, <<4, 0, 5>> >>,
  << <<1, 1, <<0>>>>, <<4, 0, 3>> >>,
  << <<1, 1, <<0>>>>, <<4, 0, 4>> >>,
  << <<1, 1, <<0, 255>>>> >>,
  << <<7, 1, 5>>, <<6, 0, 2>> >>,
  << <<7, 1, 5>>, <<6, 0, 1>> >>,
  << <<3, 0, 3>>, <<2, 0, <<65279>>>> >>
>>

Keys == IF Family = "composite" THEN Composite ELSE ScalarKeys

Sign(x) == IF x < 0 THEN -1 ELSE IF x > 0 THEN 1 ELSE 0

NatCmp(x, y) == Sign(x - y)

\* Lexicographic order with a proper prefix first, over naturals and over tuple parts.
RECURSIVE SeqCmp(_, _)
SeqCmp(a, b) ==
  IF a = <<>> /\ b = <<>> THEN 0
  ELSE IF a = <<>> THEN -1
  ELSE IF b = <<>> THEN 1
  ELSE IF Head(a) # Head(b) THEN NatCmp(Head(a), Head(b))
  ELSE SeqCmp(Tail(a), Tail(b))

ValueCmp(kind, x, y) == IF kind \in {1, 2} THEN SeqCmp(x, y) ELSE NatCmp(x, y)
Tag(p) == p[1] + 128 * p[2]

\* Tags decide between different kinds or directions. A descending part reverses its value order.
PartCmp(p, q) ==
  IF Tag(p) # Tag(q) THEN Sign(Tag(p) - Tag(q))
  ELSE IF p[2] = 0 THEN ValueCmp(p[1], p[3], q[3])
  ELSE ValueCmp(p[1], q[3], p[3])

RECURSIVE TupleCmp(_, _)
TupleCmp(s, t) ==
  IF s = <<>> /\ t = <<>> THEN 0
  ELSE IF s = <<>> THEN -1
  ELSE IF t = <<>> THEN 1
  ELSE LET c == PartCmp(Head(s), Head(t))
       IN IF c # 0 THEN c ELSE TupleCmp(Tail(s), Tail(t))

Initial == <<>>
Step(s, op) == Append(s, op)

Values(s) == [i \in 1..Len(s) |-> Keys[s[i]]]
Signs(s) == [i \in 1..Len(s) |-> [j \in 1..Len(s) |-> TupleCmp(Keys[s[i]], Keys[s[j]])]]

\* Untagged scalar keys order only within one direction; 2 marks a pair the replay does not compare.
ScalarSigns(s) ==
  [i \in 1..Len(s) |-> [j \in 1..Len(s) |->
    IF Keys[s[i]][1][2] = Keys[s[j]][1][2] THEN TupleCmp(Keys[s[i]], Keys[s[j]]) ELSE 2]]

\* Each key decodes to the tuple encoded, and compareBytes on the keys agrees with TupleCmp.
Accept(s, o) ==
  o = IF Family = "composite" THEN <<Values(s), Signs(s)>>
      ELSE <<Values(s), Signs(s), Values(s), ScalarSigns(s)>>
====
