---- MODULE OrderedMap ----
EXTENDS Integers, Sequences

\* Keys are 1..Keys. Action k <= Keys sets key k to value k, action Keys + 1 replaces key 2's value with 9, and
\* action Keys + 1 + k deletes key k. A state maps each key to its value, 0 when absent.
CONSTANT Keys

Initial == [k \in 1..Keys |-> 0]

Step(s, op) ==
  CASE op <= Keys -> [s EXCEPT ![op] = op]
    [] op = Keys + 1 -> [s EXCEPT ![2] = 9]
    [] OTHER -> [s EXCEPT ![op - Keys - 1] = 0]

\* Bounds probe every key, one below the smallest and one above the largest.
Probes == [i \in 1..(Keys + 2) |-> i - 1]

\* The stored entries with low <= key <= high, ascending.
RECURSIVE Between(_, _, _)
Between(s, low, high) ==
  IF low > high THEN <<>>
  ELSE (IF low \in 1..Keys /\ s[low] # 0 THEN << <<low, s[low]>> >> ELSE <<>>) \o Between(s, low + 1, high)

RECURSIVE Reverse(_)
Reverse(q) == IF q = <<>> THEN <<>> ELSE Reverse(Tail(q)) \o <<Head(q)>>

Option(q) == IF q = <<>> THEN <<>> ELSE <<Head(q)>>

\* The replay reports, in order: size; each key's value (0 when absent); entries() and [Symbol.iterator]();
\* entriesReverse(); at(i) and at(i - size) for every position; then per probe p its rank, ceiling, floor,
\* entries(p) and entriesReverse(p); then per probe pair (p, q) entries(p, q) and entriesReverse(p, q).
Observe(s) ==
  LET all == Between(s, 1, Keys)
  IN <<Len(all), s, all, all, Reverse(all), all, all,
       [i \in 1..Len(Probes) |->
         LET p == Probes[i]
             from == Between(s, p, Keys)
             upTo == Between(s, 0, p)
         IN <<Len(upTo), Option(from), Option(Reverse(upTo)), from, Reverse(from)>>],
       [i \in 1..Len(Probes) |-> [j \in 1..Len(Probes) |->
         LET within == Between(s, Probes[i], Probes[j] - 1)
         IN <<within, Reverse(within)>>]]>>

Accept(s, o) == o = Observe(s)
====
