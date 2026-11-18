// Connect the word-level rejection loop to the slot-level subset theorem.
module WordReservoir {
  import R = Reservoir
  import W = Rejection
  import M = Std.Arithmetic.Mul

  function Bounds(k: nat, n: nat): seq<nat>
    requires k <= n
  { seq(n-k, i => k+i+1) }

  function Replay(k: nat, path: seq<nat>): seq<nat>
    decreases |path|
  {
    if |path| == 0 then R.Initial(k) else
    R.Update(Replay(k,path[..|path|-1]),k+|path|-1,path[|path|-1])
  }

  function Project(k: nat, paths: seq<seq<nat>>): seq<seq<nat>> {
    seq(|paths|, i requires 0 <= i < |paths| => Replay(k,paths[i]))
  }

  function Extensions(p: seq<nat>, count: nat): seq<seq<nat>> {
    seq(count, i => p+[i])
  }

  function Advance(paths: seq<seq<nat>>, count: nat): seq<seq<nat>>
    decreases |paths|
  {
    if |paths| == 0 then [] else Extensions(paths[0],count) + Advance(paths[1..],count)
  }

  function Paths(k: nat, n: nat): seq<seq<nat>>
    requires k <= n
    decreases n
  {
    if n == k then [[]] else Advance(Paths(k,n-1),n)
  }

  function Occurrences(xs: seq<seq<nat>>, p: seq<nat>): nat
    decreases |xs|
  {
    if |xs| == 0 then 0 else
      (if xs[0] == p then 1 else 0) + Occurrences(xs[1..], p)
  }

  lemma OccurrencesAppend(a: seq<seq<nat>>, b: seq<seq<nat>>, p: seq<nat>)
    ensures Occurrences(a+b, p) == Occurrences(a, p) + Occurrences(b, p)
  {
    if |a| > 0 {
      assert (a+b)[0] == a[0] && (a+b)[1..] == a[1..]+b;
      OccurrencesAppend(a[1..], b, p);
    } else { assert a+b == b; }
  }

  lemma CountExtensions(parent: seq<nat>, count: nat, prefix: seq<nat>, j: nat)
    ensures Occurrences(Extensions(parent,count),prefix+[j]) ==
      (if parent == prefix && j < count then 1 else 0)
  {
    if count > 0 {
      var last := parent+[count-1];
      assert last[..|last|-1] == parent;
      assert (prefix+[j])[..|prefix|] == prefix;
      assert (last == prefix+[j]) == (parent == prefix && count-1 == j);
      assert Extensions(parent,count) == Extensions(parent,count-1)+[last];
      CountExtensions(parent,count-1,prefix,j);
      OccurrencesAppend(Extensions(parent,count-1),[last],prefix+[j]);
    }
  }

  lemma CountAdvance(parents: seq<seq<nat>>, count: nat, prefix: seq<nat>, j: nat)
    requires j < count
    ensures Occurrences(Advance(parents,count),prefix+[j]) == Occurrences(parents,prefix)
  {
    if |parents| > 0 {
      CountAdvance(parents[1..],count,prefix,j);
      CountExtensions(parents[0],count,prefix,j);
      OccurrencesAppend(Extensions(parents[0],count),Advance(parents[1..],count),prefix+[j]);
    }
  }

  // Every legal history labels exactly one summand in Mass.
  lemma UniqueTrace(k: nat, n: nat, path: seq<nat>)
    requires k <= n <= W.Words && W.Legal(Bounds(k,n),path)
    ensures Occurrences(Paths(k,n),path) == 1
    decreases n
  {
    if n == k {
      assert path == [];
    } else {
      var prefix := path[..|path|-1];
      var j := path[|path|-1];
      assert path == prefix+[j];
      assert Bounds(k,n) == Bounds(k,n-1)+[n];
      UniqueTrace(k,n-1,prefix);
      CountAdvance(Paths(k,n-1),n,prefix,j);
    }
  }

  lemma ProjectAppend(k: nat, a: seq<seq<nat>>, b: seq<seq<nat>>)
    ensures Project(k,a+b) == Project(k,a) + Project(k,b)
  {
    forall i | 0 <= i < |a+b|
      ensures Project(k,a+b)[i] == (Project(k,a)+Project(k,b))[i]
    {
      if i < |a| { assert (a+b)[i] == a[i]; }
      else { assert (a+b)[i] == b[i-|a|]; }
    }
  }

  lemma ProjectChildren(k:nat,p:seq<nat>,n:nat,count:nat)
    requires k+|p| == n && count <= n+1
    ensures Project(k,Extensions(p,count)) == R.Children(Replay(k,p),n,count)
  {
    if count > 0 {
      var j := count-1;
      var next := p+[j];
      assert next[..|p|] == p;
      assert Replay(k,next) == R.Update(Replay(k,p),n,j);
      assert Extensions(p,count) == Extensions(p,j)+[next];
      ProjectChildren(k,p,n,j);
      ProjectAppend(k,Extensions(p,j),[next]);
      assert Project(k,[next]) == [Replay(k,next)];
    }
  }

  lemma ProjectLayer(k:nat,n:nat,paths:seq<seq<nat>>)
    requires k <= n < W.Words
    requires forall i :: 0 <= i < |paths| ==> W.Legal(Bounds(k,n),paths[i])
    ensures Project(k,Advance(paths,n+1)) == R.Expand(Project(k,paths),n)
    ensures forall i {:trigger Advance(paths,n+1)[i]} :: 0 <= i < |Advance(paths,n+1)| ==>
                                                           W.Legal(Bounds(k,n+1),Advance(paths,n+1)[i])
  {
    if |paths| > 0 {
      var p := paths[0];
      var children := Extensions(p,n+1);
      var rest := Advance(paths[1..],n+1);
      ProjectLayer(k,n,paths[1..]);
      ProjectChildren(k,p,n,n+1);
      ProjectAppend(k,children,rest);
      assert Project(k,paths)[1..] == Project(k,paths[1..]);
      assert Bounds(k,n+1) == Bounds(k,n)+[n+1];
      forall i | 0 <= i < |children+rest|
        ensures W.Legal(Bounds(k,n+1),(children+rest)[i])
      {
        if i <= n { assert (children+rest)[i] == p+[i]; }
        else { assert (children+rest)[i] == rest[i-|children|]; }
      }
    }
  }

  lemma TraceSpace(k:nat,n:nat)
    requires k <= n <= W.Words
    ensures Project(k,Paths(k,n)) == R.Runs(k,n)
    ensures forall i :: 0 <= i < |Paths(k,n)| ==> W.Legal(Bounds(k,n),Paths(k,n)[i])
    decreases n
  {
    if n > k {
      TraceSpace(k,n-1);
      ProjectLayer(k,n-1,Paths(k,n-1));
    } else { assert Project(k,[[]]) == [R.Initial(k)]; }
  }

  // Count length-d raw word strings, grouped by their unique sequence of
  // returned slots. Count either all completions or only those ending in t.
  function Mass(k:nat, bs:seq<nat>, paths:seq<seq<nat>>, t:set<nat>, all:bool, d:nat): nat
    requires forall i :: 0 <= i < |paths| ==> W.Legal(bs,paths[i])
    decreases |paths|
  {
    if |paths| == 0 then 0 else
    (if all || R.Members(Replay(k,paths[0])) == t then W.Completed(bs,paths[0],d) else 0)
    + Mass(k,bs,paths[1..],t,all,d)
  }

  lemma {:isolate_assertions} Factor(k:nat, bs:seq<nat>, paths:seq<seq<nat>>, t:set<nat>, all:bool, d:nat, reference:seq<nat>)
    requires W.Legal(bs,reference)
    requires forall i :: 0 <= i < |paths| ==> W.Legal(bs,paths[i])
    ensures Mass(k,bs,paths,t,all,d) == W.Completed(bs,reference,d) *
                                        (if all then |paths| else R.Exact(Project(k,paths),t))
  {
    if |paths| > 0 {
      W.EqualTraces(bs,paths[0],reference,d);
      Factor(k,bs,paths[1..],t,all,d,reference);
      assert Project(k,paths)[1..] == Project(k,paths[1..]);
      var weight := W.Completed(bs,reference,d);
      var rest := if all then |paths|-1 else R.Exact(Project(k,paths[1..]),t);
      assert weight*(1+rest) == weight+weight*rest;
    }
  }

  predicate Selected(k:nat, path:seq<nat>, t:set<nat>, all:bool) {
    all || R.Members(Replay(k,path)) == t
  }

  // Count directly over word strings. Each leaf contributes one or zero.
  function Raw(k:nat, bs:seq<nat>, t:set<nat>, all:bool, p:seq<nat>, d:nat, w:nat):nat
    requires forall i :: 0 <= i < |bs| ==> 0 < bs[i] <= W.Words
    decreases d,w
  {
    if d == 0 then
      (var path := W.Decode(bs,p); if |path| == |bs| && Selected(k,path,t,all) then 1 else 0)
    else if w == 0 then 0 else
    Raw(k,bs,t,all,p,d,w-1) + Raw(k,bs,t,all,p+[w-1],d-1,W.Words)
  }

  // The same finite sum in path-first order, for any subtree of word strings.
  function ByPath(k:nat, bs:seq<nat>, xs:seq<seq<nat>>, t:set<nat>, all:bool, p:seq<nat>, d:nat, w:nat):nat
    requires forall i :: 0 <= i < |xs| ==> W.Legal(bs,xs[i])
    decreases |xs|
  {
    if |xs| == 0 then 0 else
    (if Selected(k,xs[0],t,all) then W.DecodedCount(bs,xs[0],p,d,w) else 0) +
    ByPath(k,bs,xs[1..],t,all,p,d,w)
  }

  lemma ByPathRoot(k:nat,bs:seq<nat>,xs:seq<seq<nat>>,t:set<nat>,all:bool,d:nat)
    requires forall i :: 0 <= i < |xs| ==> W.Legal(bs,xs[i])
    ensures ByPath(k,bs,xs,t,all,[],d,W.Words) == Mass(k,bs,xs,t,all,d)
  {
    if |xs| > 0 {
      W.CountDecoded(bs,xs[0],d,W.Words);
      ByPathRoot(k,bs,xs[1..],t,all,d);
    }
  }

  lemma ByPathLeaf(k:nat,bs:seq<nat>,xs:seq<seq<nat>>,t:set<nat>,all:bool,p:seq<nat>,w:nat)
    requires forall i :: 0 <= i < |bs| ==> 0 < bs[i] <= W.Words
    requires forall i :: 0 <= i < |xs| ==> W.Legal(bs,xs[i])
    ensures var path := W.Decode(bs,p);
            ByPath(k,bs,xs,t,all,p,0,w) == (if Selected(k,path,t,all) then Occurrences(xs,path) else 0)
    ensures |W.Decode(bs,p)| != |bs| ==> Occurrences(xs,W.Decode(bs,p)) == 0
  {
    if |xs| > 0 { ByPathLeaf(k,bs,xs[1..],t,all,p,w); }
  }

  lemma ByPathSplit(k:nat,bs:seq<nat>,xs:seq<seq<nat>>,t:set<nat>,all:bool,p:seq<nat>,d:nat,w:nat)
    requires d > 0 && forall i :: 0 <= i < |xs| ==> W.Legal(bs,xs[i])
    ensures ByPath(k,bs,xs,t,all,p,d,w) ==
      (if w == 0 then 0 else ByPath(k,bs,xs,t,all,p,d,w-1) + ByPath(k,bs,xs,t,all,p+[w-1],d-1,W.Words))
  {
    if |xs| > 0 { ByPathSplit(k,bs,xs[1..],t,all,p,d,w); }
  }

  lemma {:induction false} RawByPath(k:nat,n:nat,t:set<nat>,all:bool,p:seq<nat>,d:nat,w:nat)
    requires k <= n <= W.Words
    ensures var bs := Bounds(k,n); var xs := Paths(k,n);
            (forall i :: 0 <= i < |bs| ==> 0 < bs[i] <= W.Words) &&
            (forall i :: 0 <= i < |xs| ==> W.Legal(bs,xs[i])) &&
            Raw(k,bs,t,all,p,d,w) == ByPath(k,bs,xs,t,all,p,d,w)
    decreases d,w
  {
    var bs := Bounds(k,n);
    var xs := Paths(k,n);
    TraceSpace(k,n);
    if d == 0 {
      var path := W.Decode(bs,p);
      W.DecodeRange(bs,p);
      if |path| == |bs| { assert bs[..|path|] == bs; UniqueTrace(k,n,path); }
      ByPathLeaf(k,bs,xs,t,all,p,w);
    } else {
      ByPathSplit(k,bs,xs,t,all,p,d,w);
      if w > 0 {
        RawByPath(k,n,t,all,p,d,w-1);
        RawByPath(k,n,t,all,p+[w-1],d-1,W.Words);
      }
    }
  }

  lemma {:isolate_assertions} UniformFromWords(k:nat,n:nat,t:set<nat>,d:nat)
    requires 0 < k <= n <= W.Words && |t| == k && forall x :: x in t ==> x < n
    ensures var paths := Paths(k,n); var bs := Bounds(k,n);
                                     (forall i :: 0 <= i < |paths| ==> W.Legal(bs,paths[i])) &&
                                     (d >= n-k ==> Mass(k,bs,paths,t,true,d) > 0) &&
                                     Mass(k,bs,paths,t,false,d)*R.Falling(n,k) == Mass(k,bs,paths,t,true,d)*R.Falling(k,k)
  {
    TraceSpace(k,n);
    R.UniformSubset(k,n,t);
    var paths := Paths(k,n);
    var bs := Bounds(k,n);
    var ref := paths[0];
    Factor(k,bs,paths,t,true,d,ref);
    Factor(k,bs,paths,t,false,d,ref);
    var w := W.Completed(bs,ref,d);
    assert |paths| == |R.Runs(k,n)|;
    if d >= n-k { W.CanComplete(bs,ref,d); }
    var hits := R.Exact(R.Runs(k,n),t);
    var denom := R.Falling(n,k);
    var numer := R.Falling(k,k);
    assert Mass(k,bs,paths,t,false,d) == w*hits;
    assert Mass(k,bs,paths,t,true,d) == w*|paths|;
    M.LemmaMulIsAssociative(w,hits,denom);
    M.LemmaMulIsAssociative(w,|paths|,numer);
    calc {
      Mass(k,bs,paths,t,false,d)*denom;
      (w*hits)*denom;
      w*(hits*denom);
      w*(|paths|*numer);
      (w*|paths|)*numer;
      Mass(k,bs,paths,t,true,d)*numer;
    }
  }

  lemma ExactRawSubset(k:nat,n:nat,t:set<nat>,d:nat)
    requires 0 < k <= n <= W.Words && |t| == k && forall x :: x in t ==> x < n
    ensures var bs := Bounds(k,n);
      (forall i :: 0 <= i < |bs| ==> 0 < bs[i] <= W.Words) &&
      (Raw(k,bs,t,true,[],d,W.Words) > 0 <==> d >= n-k) &&
      Raw(k,bs,t,false,[],d,W.Words)*R.Falling(n,k) == Raw(k,bs,t,true,[],d,W.Words)*R.Falling(k,k)
  {
    var bs := Bounds(k,n);
    var xs := Paths(k,n);
    UniformFromWords(k,n,t,d);
    RawByPath(k,n,t,true,[],d,W.Words);
    RawByPath(k,n,t,false,[],d,W.Words);
    ByPathRoot(k,bs,xs,t,true,d);
    ByPathRoot(k,bs,xs,t,false,d);
    if d < n-k {
      R.UniformSubset(k,n,t);
      TraceSpace(k,n);
      assert |xs| == |R.Runs(k,n)|;
      W.TooShort(bs,xs[0],d);
      Factor(k,bs,xs,t,true,d,xs[0]);
    }
  }
}
