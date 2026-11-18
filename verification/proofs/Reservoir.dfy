module Reservoir {
  import Sets = Std.Collections.Set
  // Positions are zero based. Equal payloads at different positions stay distinct.
  function Members(s: seq<nat>): set<nat> {
    set i: int | 0 <= i < |s| :: s[i]
  }

  predicate Valid(s: seq<nat>, k: nat, n: nat) {
    |s| == k && (forall i :: 0 <= i < |s| ==> s[i] < n) &&
    (forall i,j :: 0 <= i < j < |s| ==> s[i] != s[j])
  }

  function Update(s: seq<nat>, n: nat, j: nat): seq<nat> {
    if j < |s| then s[j := n] else s
  }

  // One row per accepted draw, including duplicate resulting slot arrays.
  function Children(s: seq<nat>, n: nat, draws: nat): seq<seq<nat>> {
    if draws == 0 then [] else Children(s,n,draws-1) + [Update(s,n,draws-1)]
  }

  function Expand(rows: seq<seq<nat>>, n: nat): seq<seq<nat>>
    decreases |rows|
  {
    if |rows| == 0 then [] else Children(rows[0], n, n+1) + Expand(rows[1..],n)
  }

  function Initial(k: nat): seq<nat> { seq(k, i => i) }

  function Runs(k: nat, n: nat): seq<seq<nat>>
    requires k <= n
    decreases n
  {
    if n == k then [Initial(k)] else Expand(Runs(k,n-1), n-1)
  }

  function Hits(rows: seq<seq<nat>>, t: set<nat>): nat
    decreases |rows|
  {
    if |rows| == 0 then 0 else
    (if t <= Members(rows[0]) then 1 else 0) + Hits(rows[1..],t)
  }

  lemma AppendHits(a: seq<seq<nat>>, b: seq<seq<nat>>, t: set<nat>)
    ensures Hits(a+b,t) == Hits(a,t) + Hits(b,t)
  {
    if |a| > 0 {
      assert (a+b)[0] == a[0];
      assert (a+b)[1..] == a[1..]+b;
      AppendHits(a[1..],b,t);
    } else { assert a+b == b; }
  }

  lemma ContentsAfter(s: seq<nat>, n: nat, j: nat)
    requires Valid(s,|s|,n) && j < |s|
    ensures Members(Update(s,n,j)) == Members(s) - {s[j]} + {n}
    ensures Valid(Update(s,n,j),|s|,n+1)
  {
    var u := Update(s,n,j);
    forall x | x in Members(s) && x != s[j]
      ensures x in Members(u)
    {
      var i :| 0 <= i < |s| && s[i] == x;
      assert u[i] == x;
    }
    forall x | x in Members(u)
      ensures x in Members(s) - {s[j]} + {n}
    {
      var i :| 0 <= i < |u| && u[i] == x;
      if i != j { assert x == s[i] && x != s[j]; }
    }
    assert u[j] == n;
  }

  // After j draw choices, count those that retain all marked old positions.
  // If n itself is marked, only replacements (draw < k) can succeed.
  lemma RowCount(s: seq<nat>, n: nat, t: set<nat>, j: nat)
    requires Valid(s,|s|,n) && |s| <= n && j <= n+1
    ensures Hits(Children(s,n,j),t) ==
            (if t-{n} <= Members(s) then
               (if n in t && j > |s| then |s| else j) - |Members(s[..(if j < |s| then j else |s|)]) * t|
             else 0)
    ensures |Children(s,n,j)| == j
    ensures forall i :: 0 <= i < j ==> Valid(Children(s,n,j)[i],|s|,n+1)
  {
    if j > 0 {
      var a := j-1;
      RowCount(s,n,t,a);
      var u := Update(s,n,a);
      AppendHits(Children(s,n,a),[u],t);
      if a < |s| {
        ContentsAfter(s,n,a);
        assert Members(s[..j]) == Members(s[..a]) + {s[a]} by {
          assert s[..j] == s[..a]+[s[a]];
          forall x | x in Members(s[..j]) ensures x in Members(s[..a])+{s[a]} {
            var i :| 0 <= i < j && s[..j][i] == x;
            if i < a { assert s[..a][i] == x; }
          }
          forall x | x in Members(s[..a]) ensures x in Members(s[..j]) {
            var i :| 0 <= i < a && s[..a][i] == x;
            assert s[..j][i] == x;
          }
          assert s[..j][a] == s[a];
        }
        assert s[a] !in Members(s[..a]);
        if s[a] in t {
          assert Members(s[..j])*t == Members(s[..a])*t + {s[a]};
        } else { assert Members(s[..j])*t == Members(s[..a])*t; }
      }
    }
  }

  lemma {:induction false} LayerShape(rows: seq<seq<nat>>, k: nat, n: nat)
    requires k <= n && forall i :: 0 <= i < |rows| ==> Valid(rows[i],k,n)
    ensures |Expand(rows,n)| == |rows|*(n+1)
    ensures forall i :: 0 <= i < |Expand(rows,n)| ==> Valid(Expand(rows,n)[i],k,n+1)
  {
    if |rows| > 0 {
      LayerShape(rows[1..],k,n);
      RowCount(rows[0],n,{},n+1);
      var children := Children(rows[0],n,n+1);
      var rest := Expand(rows[1..],n);
      assert |rows| == 1+|rows[1..]|;
      forall i | 0 <= i < |children+rest| ensures Valid((children+rest)[i],k,n+1) {
        if i < |children| { assert (children+rest)[i] == children[i]; }
        else { assert (children+rest)[i] == rest[i-|children|]; }
      }
    }
  }

  opaque function GoodSlots(k: nat, n: nat, t: set<nat>): int {
    (if n in t then k else n+1) - |t-{n}|
  }

  lemma {:induction false} SingleRow(s: seq<nat>, k: nat, n: nat, t: set<nat>)
    requires k <= n && Valid(s,k,n)
    ensures Hits(Children(s,n,n+1),t) ==
      (if t-{n} <= Members(s) then GoodSlots(k,n,t) else 0)
  {
    reveal GoodSlots();
    RowCount(s,n,t,n+1);
    assert s[..k] == s;
    if t-{n} <= Members(s) { assert Members(s)*t == t-{n}; }
  }

  lemma {:induction false} LayerCount(rows: seq<seq<nat>>, k: nat, n: nat, t: set<nat>)
    requires k <= n && forall i :: 0 <= i < |rows| ==> Valid(rows[i],k,n)
    ensures Hits(Expand(rows,n),t) == Hits(rows,t-{n}) * GoodSlots(k,n,t)
  {
    if |rows| > 0 {
      var s := rows[0];
      var tail := rows[1..];
      LayerCount(tail,k,n,t);
      SingleRow(s,k,n,t);
      AppendHits(Children(s,n,n+1),Expand(tail,n),t);
      var f := GoodSlots(k,n,t);
      var h := Hits(tail,t-{n});
      if t-{n} <= Members(s) {
        assert Hits(rows,t-{n}) == 1+h;
        assert (1+h)*f == f+h*f;
      } else {
        assert Hits(rows,t-{n}) == h;
      }
    }
  }

  function Falling(n: nat, m: nat): nat
    requires m <= n
  {
    if m == 0 then 1 else n*Falling(n-1,m-1)
  }

  lemma LastFactor(n: nat, m: nat)
    requires m < n
    ensures Falling(n,m+1) == Falling(n,m)*(n-m)
    decreases m
  {
    if m > 0 { LastFactor(n-1,m-1); }
  }

  lemma Scale(x:nat, f:nat, y:nat, g:nat, a:nat, b:nat)
    requires x*f == y*g
    ensures (x*a)*(b*f) == (y*b)*(g*a)
  {
    calc { (x*a)*(b*f); (x*f)*(a*b); (y*g)*(a*b); (y*b)*(g*a); }
  }

  lemma Keep(x:nat, f:nat, a:nat, y:nat, g:nat, b:nat)
    requires x*(f*a) == y*g
    ensures (x*a)*(b*f) == (y*b)*g
  {
    calc { (x*a)*(b*f); (x*(f*a))*b; (y*g)*b; (y*b)*g; }
  }

  // Exact probability of retaining every marked position, expressed as a
  // cross-product of integer counts. No floating-point probabilities.
  lemma {:isolate_assertions} Inclusion(k: nat, n: nat, t: set<nat>)
    requires k <= n && |t| <= k && (forall x :: x in t ==> x < n)
    ensures |Runs(k,n)| > 0
    ensures forall i :: 0 <= i < |Runs(k,n)| ==> Valid(Runs(k,n)[i],k,n)
    ensures Hits(Runs(k,n),t)*Falling(n,|t|) == |Runs(k,n)|*Falling(k,|t|)
    decreases n
  {
    if n == k {
      assert Valid(Initial(k),k,k);
      var s := Initial(k);
      assert t <= Members(s) by {
        forall x | x in t ensures x in Members(s) { assert s[x] == x; }
      }
    } else {
      var prev := n-1;
      var prior := t-{prev};
      Inclusion(k,prev,prior);
      var rows := Runs(k,prev);
      LayerShape(rows,k,prev);
      LayerCount(rows,k,prev,t);
      reveal GoodSlots();
      if prev in t {
        assert prior+{prev} == t;
        assert |t| == |prior|+1;
        LastFactor(k,|prior|);
        Scale(Hits(rows,prior),Falling(prev,|prior|),|rows|,Falling(k,|prior|),k-|prior|,n);

      } else if |t| > 0 {
        LastFactor(prev,|t|-1);
        assert prior == t;
        assert Falling(n,|t|) == n*Falling(prev,|t|-1);
        Keep(Hits(rows,t),Falling(prev,|t|-1),n-|t|,|rows|,Falling(k,|t|),n);
      }
    }
  }

  lemma MemberCount(s: seq<nat>, n: nat)
    requires Valid(s,|s|,n)
    ensures |Members(s)| == |s|
    decreases |s|
  {
    if |s| > 0 {
      var a := s[0];
      var tail := s[1..];
      MemberCount(tail,n);
      assert a !in Members(tail);
      assert Members(s) == {a}+Members(tail) by {
        forall x | x in Members(s) && x != a ensures x in Members(tail) {
          var i :| 0 <= i < |s| && s[i] == x;
          assert tail[i-1] == x;
        }
        forall x | x in Members(tail) ensures x in Members(s) {
          var i :| 0 <= i < |tail| && tail[i] == x;
          assert s[i+1] == x;
        }
      }
    }
  }

  function Exact(rows: seq<seq<nat>>, t: set<nat>): nat
    decreases |rows|
  {
    if |rows| == 0 then 0 else
    (if t == Members(rows[0]) then 1 else 0) + Exact(rows[1..],t)
  }

  lemma FullSample(rows: seq<seq<nat>>, t: set<nat>, n: nat)
    requires forall i :: 0 <= i < |rows| ==> Valid(rows[i],|t|,n)
    ensures Hits(rows,t) == Exact(rows,t)
  {
    if |rows| > 0 {
      MemberCount(rows[0],n);
      if t <= Members(rows[0]) { Sets.LemmaSubsetEquality(t,Members(rows[0])); }
      FullSample(rows[1..],t,n);
    }
  }

  // P(S = t) = (k)_k / (n)_k = 1 / binomial(n,k).
  lemma UniformSubset(k: nat, n: nat, t: set<nat>)
    requires k <= n && |t| == k && (forall x :: x in t ==> x < n)
    ensures |Runs(k,n)| > 0
    ensures Exact(Runs(k,n),t)*Falling(n,k) == |Runs(k,n)|*Falling(k,k)
  {
    Inclusion(k,n,t);
    FullSample(Runs(k,n),t,n);
  }
}
