---- MODULE NearestNeighbors ----
EXTENDS Integers, Sequences, FiniteSets
CONSTANTS ProbeLists, Quantized

\* Two diagonal pairs centered at (1,1) and (11,1). Appending a pair in
\* either order preserves both means and the two possible residuals.
Points == <<<<0,0>>, <<2,2>>, <<10,0>>, <<12,2>>>>
Centers == <<<<1,1>>, <<11,1>>>>
Initial == <<1,2,3,4>>
Step(s, op) ==
  LET pairs == <<<<1,2>>, <<2,1>>, <<3,4>>, <<4,3>>>>
  IN s \o pairs[op]

ListOf(p) == IF p <= 2 THEN 1 ELSE 2
Distance(a,b) == (a[1]-b[1])*(a[1]-b[1]) + (a[2]-b[2])*(a[2]-b[2])
Score(q,p) == Distance(q, IF Quantized THEN Centers[ListOf(p)] ELSE Points[p])
\* Each case gives the query point, k and probe count. The middle query
\* ties the two centers. Lower center ID wins a one-probe tie.
Cases == << <<<<1,1>>,0,2>>, <<<<11,2>>,2,1>>, <<<<6,1>>,3,1>>,
            <<<<0,1>>,2,2>>, <<<<6,1>>,3,2>>, <<<<11,2>>,12,2>> >>

Agrees(s, c, observation) ==
  LET q == c[1]
      k == c[2]
      closest == IF Distance(q, Centers[1]) <= Distance(q, Centers[2]) THEN 1 ELSE 2
      ids == {i \in 1..Len(s) : ~ProbeLists \/ c[3] = 2 \/ ListOf(s[i]) = closest}
      count == Cardinality(ids)
      hits == observation[2]
      better(i,j) == Score(q,s[i]) < Score(q,s[j]) \/ (Score(q,s[i]) = Score(q,s[j]) /\ i < j)
  IN /\ observation[1] = (IF k = 0 THEN 0 ELSE count)
     /\ Len(hits) = (IF count < k THEN count ELSE k)
     /\ \A pos \in 1..Len(hits) :
          LET i == hits[pos][1] + 1
          IN /\ i \in ids
             /\ hits[pos][2] = Score(q,s[i])
             /\ Cardinality({j \in ids : better(j,i)}) = pos-1

Accept(s, o) == Len(o) = Len(Cases) /\ \A i \in 1..Len(Cases) : Agrees(s, Cases[i], o[i])
====
