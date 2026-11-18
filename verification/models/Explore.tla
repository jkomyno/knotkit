---- MODULE Explore ----
EXTENDS Naturals, Sequences, Json, Spec
CONSTANTS Operations, Depth
VARIABLES history, model

Init == /\ history = <<>>
        /\ model = Initial
Next == /\ Len(history) < Depth
        /\ \E op \in 1..Operations :
               /\ history' = Append(history, op)
               /\ model' = Step(model, op)

\* Every history stays distinguishable, even if the abstract states agree.
Agreement == LET sample == JsonDeserialize(ToJson(history))
             IN IF sample[1] THEN Accept(model, sample[2]) ELSE FALSE
====
