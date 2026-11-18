module Hnsw {
  // Each ID has a row of outgoing base-layer links and a fixed distance score.
  // IDs break ties. Scores can represent the ranks of any totally ordered distances.
  predicate Before(score: nat -> nat, a: nat, b: nat) {
    score(a) < score(b) || (score(a) == score(b) && a < b)
  }

  lemma MinimumExists(score: nat -> nat, pool: set<nat>)
    requires pool != {}
    ensures exists m <- pool :: forall x <- pool | x != m :: Before(score, m, x)
    decreases |pool|
  {
    var a :| a in pool;
    if pool != {a} {
      MinimumExists(score, pool - {a});
      var b :| b in pool - {a} && (forall x <- pool - {a} | x != b :: Before(score, b, x));
      var m := if Before(score, a, b) then a else b;
      forall x <- pool | x != m ensures Before(score, m, x) {
        if x != a && x != b { assert Before(score, b, x); }
      }
    }
  }

  ghost function Closest(score: nat -> nat, pool: set<nat>): nat
    requires pool != {}
    ensures Closest(score, pool) in pool
    ensures forall x <- pool | x != Closest(score, pool) :: Before(score, Closest(score, pool), x)
  {
    MinimumExists(score, pool);
    var m :| m in pool && (forall x <- pool | x != m :: Before(score, m, x));
    m
  }

  // The retained heap contains the best width IDs among the base-layer IDs
  // discovered so far. Previously evicted IDs can still be waiting for expansion.
  predicate BestOf(score: nat -> nat, seen: set<nat>, best: set<nat>, width: nat) {
    best <= seen &&
    |best| == (if |seen| < width then |seen| else width) &&
    (forall x <- best, y <- seen - best :: Before(score, x, y))
  }

  lemma InitialHeap(score: nat -> nat, entry: nat, width: nat)
    requires width > 0
    ensures BestOf(score, {entry}, {entry}, width)
  {}

  // Called for each previously unseen ID. At capacity, worst is the root of
  // the max-heap ordered by (distance, ID).
  lemma Admit(score: nat -> nat, seen: set<nat>, best: set<nat>, width: nat, id: nat, worst: nat)
    requires width > 0 && BestOf(score, seen, best, width) && id !in seen
    requires |best| == width ==> worst in best && (forall x <- best | x != worst :: Before(score, x, worst))
    ensures BestOf(score, seen + {id},
      if |best| < width then best + {id}
      else if Before(score, id, worst) then best - {worst} + {id}
      else best, width)
  {
    if |best| < width {
      assert seen == best + (seen - best) && best !! (seen - best);
      assert best == seen;
    } else {
      if Before(score, id, worst) {
        forall y <- seen - best ensures Before(score, id, y) {
          assert Before(score, worst, y);
        }
      } else {
        forall x <- best ensures Before(score, x, id) {
          if x != worst { assert Before(score, x, worst); }
        }
      }
    }
  }

  predicate Closed(row: nat -> set<nat>, region: set<nat>) {
    forall x <- region :: row(x) <= region
  }

  // Upper-layer descent moves only to a strictly better (distance, ID) pair.
  // Its stopping point can depend on the entry and the outgoing links.
  ghost method Descend(vertices: set<nat>, row: nat -> set<nat>, score: nat -> nat, entry: nat)
      returns (current: nat)
    requires entry in vertices && Closed(row, vertices)
    ensures current in vertices && (current == entry || Before(score, current, entry))
    ensures forall x <- row(current) :: !Before(score, x, current)
  {
    current := entry;
    var ahead := set x <- vertices | Before(score, x, current);
    while true
      invariant current in vertices && (current == entry || Before(score, current, entry))
      invariant forall x: nat :: x in ahead <==> x in vertices && Before(score, x, current)
      decreases ahead
    {
      var next := Closest(score, row(current) + {current});
      if next == current { return; }
      assert Before(score, next, current);
      var better := set x <- vertices | Before(score, x, next);
      assert better < ahead by {
        assert next in ahead - better;
        forall x <- better ensures x in ahead {}
      }
      current := next;
      ahead := better;
    }
  }

  // The reachable set is the least successor-closed region containing the entry.
  // This formulation also covers a directed graph with isolated components.
  ghost method FullWidth(vertices: set<nat>, row: nat -> set<nat>, score: nat -> nat, entry: nat, width: nat)
      returns (best: set<nat>)
    requires entry in vertices && width >= |vertices|
    requires Closed(row, vertices)
    ensures entry in best && Closed(row, best)
    ensures forall region: set<nat> | entry in region && Closed(row, region) :: best <= region
  {
    best := {entry};
    var expanded: set<nat> := {};
    while best != expanded
      invariant entry in best && best <= vertices && expanded <= best
      invariant forall x <- expanded :: row(x) <= best
      invariant forall region: set<nat> | entry in region && Closed(row, region) :: best <= region
      decreases |vertices - expanded|
    {
      var current := Closest(score, best - expanded);
      // No pending vertex is beyond the maximum retained distance. The early-stop
      // comparison in SEARCH-LAYER is strict, including when all scores are tied.
      MaxScore(score, best);
      var worst :| worst in best && (forall x <- best :: score(x) <= score(worst));
      if score(current) > score(worst) { assert false; }
      var newIds := row(current) - best;
      assert newIds <= vertices - best;
      if newIds != {} {
        // Even the last new insertion fits. Both rejection and eviction require
        // the retained pool to have reached width before that insertion.
        assert |best + newIds| == |best| + |newIds|;
        assert best + newIds <= vertices;
        var rest := vertices - (best + newIds);
        assert vertices == (best + newIds) + rest && (best + newIds) !! rest;
        assert |best| + |newIds| <= width;
      }
      forall region: set<nat> | entry in region && Closed(row, region)
        ensures best + newIds <= region
      {
        assert current in region;
        assert row(current) <= region;
      }
      best := best + newIds;
      expanded := expanded + {current};
    }
  }

  lemma MaxScore(score: nat -> nat, pool: set<nat>)
    requires pool != {}
    ensures exists worst <- pool :: forall x <- pool :: score(x) <= score(worst)
    decreases |pool|
  {
    var a :| a in pool;
    if pool != {a} {
      MaxScore(score, pool - {a});
      var b :| b in pool - {a} && (forall x <- pool - {a} :: score(x) <= score(b));
      var worst := if score(a) > score(b) then a else b;
      assert forall x <- pool :: score(x) <= score(worst);
    }
  }

  // Draining by (distance, ID) and slicing to k has these observable properties.
  ghost function Top(score: nat -> nat, pool: set<nat>, k: nat): seq<nat>
    ensures |Top(score, pool, k)| == (if k < |pool| then k else |pool|)
    ensures forall x <- Top(score, pool, k) :: x in pool
    ensures forall i, j | 0 <= i < j < |Top(score, pool, k)| ::
      Before(score, Top(score, pool, k)[i], Top(score, pool, k)[j])
    ensures forall x <- Top(score, pool, k), y <- pool | y !in Top(score, pool, k) :: Before(score, x, y)
    decreases k
  {
    if pool == {} || k == 0 then [] else
    var first := Closest(score, pool);
    [first] + Top(score, pool - {first}, k-1)
  }
}
