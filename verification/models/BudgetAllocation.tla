---- MODULE BudgetAllocation ----
EXTENDS Naturals, Sequences
CONSTANT NodeLimit

\* Each customer hears the broad channel with probability 1/2 and one
\* specialist with probability 7/8. State counts customers per specialist.
Initial == <<1, 1>>
Step(s, op) == [s EXCEPT ![op] = @ + 1]

Allocations(budget) ==
  {u \in (0..2) \X (0..1) \X (0..1) : u[1] + u[2] + u[3] <= budget}

\* After b broad units the chance of staying inactive is 1/2^b.
\* One specialist unit multiplies that by 1/8. All scores are exact in 32nds.
Activated(b, specialist) ==
  32 - (32 \div ((2 ^ b) * (IF specialist = 1 THEN 8 ELSE 1)))

Value(s, u) ==
  s[1] * Activated(u[1], u[2]) + s[2] * Activated(u[1], u[3])

Certificate(s, budget, run) ==
  LET feasible == Allocations(budget)
      units == run[1]
      value == run[2]
      upper == run[3]
      optimal == run[4]
      nodes == run[5]
  IN /\ units \in feasible
     /\ value = Value(s, units)
     /\ \A u \in feasible : Value(s, u) <= upper
     /\ optimal => (\A u \in feasible : Value(s, u) <= value)
     /\ nodes \in 0..NodeLimit
     /\ ~optimal => nodes = NodeLimit
     \* The entire split tree has at most 12 leaves and 23 nodes.
     /\ NodeLimit = 32 => optimal

Accept(s, runs) ==
  /\ Len(runs) = 5
  /\ \A budget \in 0..4 : Certificate(s, budget, runs[budget+1])
====
