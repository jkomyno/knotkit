module Deque {
  datatype EndOperation = Push | Pop
  datatype Ring = Ring(size: nat, slots: nat)

  // Both ends have the same slot cost. At capacity a push evicts first.
  // A zero limit represents the public Infinity setting. Finite limits are positive.
  function Grows(r: Ring, capacity: nat): bool {
    (capacity == 0 || r.size < capacity) && r.size == r.slots
  }

  function Next(r: Ring, op: EndOperation, capacity: nat): Ring {
    if op == Pop then Ring(if r.size == 0 then 0 else r.size - 1, r.slots)
    else if capacity != 0 && r.size == capacity then r
    else Ring(r.size + 1, if Grows(r, capacity) then 2*r.slots else r.slots)
  }

  // At most three ordinary slot accesses (evict, clear, write). Growth
  // initializes 2s slots and reads and writes s slots during unwrap.
  function Charge(r: Ring, op: EndOperation, capacity: nat): nat {
    3 + (if op == Push && Grows(r, capacity) then 4*r.slots else 0)
  }

  function Credit(r: Ring): nat {
    if 2*r.size > r.slots then 4*(2*r.size - r.slots) else 0
  }

  predicate Valid(r: Ring, capacity: nat) {
    0 < r.slots && r.size <= r.slots && (capacity == 0 || r.size <= capacity)
  }

  function Cost(r: Ring, ops: seq<EndOperation>, capacity: nat): nat
    decreases |ops|
  {
    if |ops| == 0 then 0 else
    Charge(r, ops[0], capacity) + Cost(Next(r, ops[0], capacity), ops[1..], capacity)
  }

  lemma SequenceBound(r: Ring, ops: seq<EndOperation>, capacity: nat)
    requires Valid(r, capacity)
    ensures Cost(r, ops, capacity) <= 11*|ops| + Credit(r)
    decreases |ops|
  {
    if |ops| > 0 {
      var op := ops[0];
      var next := Next(r, op, capacity);
      assert Valid(next, capacity);
      assert Charge(r, op, capacity) + Credit(next) <= 11 + Credit(r);
      SequenceBound(next, ops[1..], capacity);
    }
  }

  lemma FromEmpty(slots: nat, capacity: nat, ops: seq<EndOperation>)
    requires slots > 0
    ensures Cost(Ring(0, slots), ops, capacity) <= 11*|ops|
  {
    SequenceBound(Ring(0, slots), ops, capacity);
  }
}
