module Rejection {
  import D = Std.Arithmetic.DivMod
  import M = Std.Arithmetic.Mul
  const Words: nat := 0x100000000

  function Power(base: nat, d: nat): nat {
    if d == 0 then 1 else base*Power(base,d-1)
  }

  lemma Regroup(a:nat,b:nat,c:nat,d:nat)
    ensures (a*b)*(c*d) == (b*d)*(a*c)
  {}

  lemma NextMass(b:nat,q:nat,r:nat,total:nat,hit:nat,tail:nat)
    requires b*hit+tail == total
    ensures b*(q*total+r*hit)+r*tail == (b*q+r)*total
  {
    calc { b*(q*total+r*hit)+r*tail; (b*q)*total+r*(b*hit+tail); (b*q+r)*total; }
  }

  lemma {:isolate_assertions} PrefixMass(bound: nat, residue: nat, d: nat)
    requires residue < bound <= Words
    ensures bound*Completed([bound],[residue],d) + Power(Words%bound,d) == Power(Words,d)
    ensures Power(2,d)*Power(Words%bound,d) <= Power(Words,d)
  {
    var q := Words/bound;
    var r := Words%bound;
    D.LemmaFundamentalDivMod(Words,bound);
    D.LemmaDivNonZero(Words,bound);
    M.LemmaMulInequality(1,q,bound);
    assert 2*r <= Words;
    if d > 0 {
      PrefixMass(bound,residue,d-1);
      var total := Power(Words,d-1);
      var tail := Power(r,d-1);
      var hit := Completed([bound],[residue],d-1);
      FirstWord(bound,residue,total,hit);
      assert [bound][1..] == [] && [residue][1..] == [];
      assert Completed([bound],[residue],d) == q*total+r*hit;
      NextMass(bound,q,r,total,hit,tail);
      Regroup(2,Power(2,d-1),r,tail);
      M.LemmaMulInequality(Power(2,d-1)*tail,total,2*r);
      M.LemmaMulInequality(2*r,Words,total);
      assert Power(2,d)*Power(r,d) == (Power(2,d-1)*tail)*(2*r);
    }
  }


  // Count raw first-word branches literally. An unsuccessful residue can
  // never realize the requested trace. Rejected words retry the same call.
  function Branches(b: nat, r: nat, limit: nat, w: nat, accept: nat, retry: nat): nat
    requires b > 0
  {
    if w == 0 then 0 else
    Branches(b,r,limit,w-1,accept,retry) +
    (if w-1 >= limit then retry else if (w-1)%b == r then accept else 0)
  }

  lemma {:isolate_assertions} CountBranches(b: nat, r: nat, w: nat, accept: nat, retry: nat)
    requires 0 < b <= Words && r < b && w <= Words
    ensures var end := (Words/b)*b; var a := if w < end then w else end;
                                    Branches(b,r,end,w,accept,retry) ==
                                    (a/b + (if r < a%b then 1 else 0))*accept + (w-a)*retry
    decreases w
  {
    if w > 0 {
      CountBranches(b,r,w-1,accept,retry);
      var end := (Words/b)*b;
      if w <= end {
        var q := (w-1)/b;
        var m := (w-1)%b;
        D.LemmaFundamentalDivMod(w-1,b);
        if m+1 == b {
          D.LemmaFundamentalDivModConverse(w,b,q+1,0);
        } else {
          D.LemmaFundamentalDivModConverse(w,b,q,m+1);
        }
        var prev := q + (if r < m then 1 else 0);
        var next := w/b + (if r < w%b then 1 else 0);
        assert next == prev + (if r == m then 1 else 0);
        if r == m { assert next*accept == prev*accept + accept; }
        assert Branches(b,r,end,w-1,accept,retry) == prev*accept;
        assert Branches(b,r,end,w,accept,retry) == next*accept;

      } else {
        var accepted := (end/b + (if r < end%b then 1 else 0))*accept;
        assert Branches(b,r,end,w-1,accept,retry) == accepted + (w-1-end)*retry;
        assert Branches(b,r,end,w,accept,retry) == Branches(b,r,end,w-1,accept,retry) + retry;
        assert (w-end)*retry == (w-1-end)*retry+retry;
      }
    } else {
      D.LemmaDivOf0(b);
      assert 0%b == 0;
      assert Branches(b,r,(Words/b)*b,0,accept,retry) == 0;
    }
  }

  predicate Legal(bs: seq<nat>, js: seq<nat>) {
    |bs| == |js| && forall i :: 0 <= i < |bs| ==> js[i] < bs[i] <= Words
  }

  // Number of length-d word strings producing the specified sequence of
  // outputs by the deadline. All suffixes count once the requests finish.
  function Completed(bs: seq<nat>, js: seq<nat>, d: nat): nat
    requires Legal(bs,js)
    decreases d
  {
    if |bs| == 0 then Power(Words,d) else if d == 0 then 0 else
    Branches(bs[0],js[0],(Words/bs[0])*bs[0],Words,
             Completed(bs[1..],js[1..],d-1), Completed(bs,js,d-1))
  }

  lemma FirstWord(b:nat,r:nat,accept:nat,retry:nat)
    requires 0 < b <= Words && r < b
    ensures Branches(b,r,(Words/b)*b,Words,accept,retry) ==
            (Words/b)*accept + (Words%b)*retry
  {
    var q := Words/b;
    CountBranches(b,r,Words,accept,retry);
    D.LemmaFundamentalDivMod(Words,b);
    D.LemmaFundamentalDivModConverse(q*b,b,q,0);
  }

  // A fixed word string has a single decoded path, possibly a short prefix.
  function Decode(bs: seq<nat>, raw: seq<nat>): seq<nat>
    requires forall i :: 0 <= i < |bs| ==> 0 < bs[i] <= Words
    decreases |raw|
  {
    if |bs| == 0 || |raw| == 0 then [] else
    var b := bs[0];
    if raw[0] >= (Words/b)*b then Decode(bs,raw[1..])
    else [raw[0]%b] + Decode(bs[1..],raw[1..])
  }

  lemma DecodeRange(bs:seq<nat>, raw:seq<nat>)
    requires forall i :: 0 <= i < |bs| ==> 0 < bs[i] <= Words
    ensures var path := Decode(bs,raw); |path| <= |bs| && Legal(bs[..|path|],path)
    decreases |raw|
  {
    if |bs| > 0 && |raw| > 0 {
      var b := bs[0];
      if raw[0] >= (Words/b)*b { DecodeRange(bs,raw[1..]); }
      else {
        DecodeRange(bs[1..],raw[1..]);
        var path := Decode(bs,raw);
        forall i | 0 <= i < |path| ensures path[i] < bs[i] <= Words
        { if i > 0 { assert path[i] == Decode(bs[1..],raw[1..])[i-1]; } }
      }
    }
  }

  // Enumerate first words below w and all remaining words below Words.
  // The leaf indicator compares the actual decoded output to the target.
  function DecodedCount(bs: seq<nat>, js: seq<nat>, prefix: seq<nat>, d: nat, w: nat): nat
    requires Legal(bs,js)
    decreases d,w
  {
    if d == 0 then (if Decode(bs,prefix) == js then 1 else 0)
    else if w == 0 then 0 else
    DecodedCount(bs,js,prefix,d,w-1) + DecodedCount(bs,js,prefix+[w-1],d-1,Words)
  }

  // If two leaf predicates agree for every continuation, their counts agree.
  lemma {:induction false} {:isolate_assertions} CountCongruence(a:seq<nat>, x:seq<nat>, p:seq<nat>,
                        b:seq<nat>, y:seq<nat>, q:seq<nat>, d:nat, w:nat)
    requires Legal(a,x) && Legal(b,y)
    requires forall tail:seq<nat> {:trigger Decode(a,p+tail)} :: (Decode(a,p+tail) == x) == (Decode(b,q+tail) == y)
    ensures DecodedCount(a,x,p,d,w) == DecodedCount(b,y,q,d,w)
    decreases d,w
  {
    if d == 0 { assert p+[] == p && q+[] == q; }
    else if w > 0 {
      CountCongruence(a,x,p,b,y,q,d,w-1);
      forall tail:seq<nat> {:trigger Decode(a,(p+[w-1])+tail)}
        ensures (Decode(a,(p+[w-1])+tail) == x) == (Decode(b,(q+[w-1])+tail) == y)
      { assert (p+[w-1])+tail == p+([w-1]+tail);
        assert (q+[w-1])+tail == q+([w-1]+tail); }
      CountCongruence(a,x,p+[w-1],b,y,q+[w-1],d-1,Words);
    }
  }

  lemma {:induction false} {:isolate_assertions} ConstantLeaves(bs:seq<nat>,js:seq<nat>,p:seq<nat>,d:nat,w:nat,hit:bool)
    requires Legal(bs,js)
    requires forall tail:seq<nat> {:trigger Decode(bs,p+tail)} :: (Decode(bs,p+tail) == js) == hit
    ensures DecodedCount(bs,js,p,d,w) == (if !hit then 0 else if d == 0 then 1 else w*Power(Words,d-1))
    decreases d,w
  {
    if d == 0 { assert p+[] == p; }
    else if w > 0 {
      ConstantLeaves(bs,js,p,d,w-1,hit);
      forall tail:seq<nat> {:trigger Decode(bs,(p+[w-1])+tail)} ensures (Decode(bs,(p+[w-1])+tail) == js) == hit
      { assert (p+[w-1])+tail == p+([w-1]+tail); }
      ConstantLeaves(bs,js,p+[w-1],d-1,Words,hit);
      assert w*Power(Words,d-1) == (w-1)*Power(Words,d-1) + Power(Words,d-1);
    }
  }

  lemma {:induction false} {:isolate_assertions} CountDecoded(bs:seq<nat>, js:seq<nat>, d:nat, w:nat)
    requires Legal(bs,js) && w <= Words
    ensures DecodedCount(bs,js,[],d,w) ==
      (if |bs| == 0 then (if d == 0 then 1 else w*Power(Words,d-1))
       else if d == 0 then 0 else
       Branches(bs[0],js[0],(Words/bs[0])*bs[0],w,
                Completed(bs[1..],js[1..],d-1),Completed(bs,js,d-1)))
    ensures w == Words ==> DecodedCount(bs,js,[],d,w) == Completed(bs,js,d)
    decreases d,w
  {
    if |bs| == 0 { ConstantLeaves(bs,js,[],d,w,true); }
    else if d > 0 && w > 0 {
      CountDecoded(bs,js,d,w-1);
      var word := w-1;
      var b := bs[0];
      var cutoff := (Words/b)*b;
      var accept := Completed(bs[1..],js[1..],d-1);
      var retry := Completed(bs,js,d-1);
      assert []+[word] == [word];
      assert DecodedCount(bs,js,[],d,w) == DecodedCount(bs,js,[],d,word) + DecodedCount(bs,js,[word],d-1,Words);
      assert DecodedCount(bs,js,[],d,word) == Branches(b,js[0],cutoff,word,accept,retry);
      assert Branches(b,js[0],cutoff,w,accept,retry) == Branches(b,js[0],cutoff,word,accept,retry) +
        (if word >= cutoff then retry else if word%b == js[0] then accept else 0);
      forall tail:seq<nat> {:trigger Decode(bs,[word]+tail)}
        ensures Decode(bs,[word]+tail) ==
          (if word >= (Words/b)*b then Decode(bs,tail) else [word%b]+Decode(bs[1..],tail))
      { assert ([word]+tail)[1..] == tail; }
      if word >= (Words/b)*b {
        forall tail:seq<nat> {:trigger Decode(bs,[word]+tail)}
          ensures (Decode(bs,[word]+tail) == js) == (Decode(bs,[]+tail) == js)
        { assert []+tail == tail; assert ([word]+tail)[1..] == tail; }
        CountCongruence(bs,js,[word],bs,js,[],d-1,Words);
        CountDecoded(bs,js,d-1,Words);
      } else if word%b == js[0] {
        assert js == [js[0]]+js[1..];
        forall tail:seq<nat> {:trigger Decode(bs,[word]+tail)}
          ensures (Decode(bs,[word]+tail) == js) == (Decode(bs[1..],[]+tail) == js[1..])
        { assert []+tail == tail; assert ([word]+tail)[1..] == tail; }
        CountCongruence(bs,js,[word],bs[1..],js[1..],[],d-1,Words);
        CountDecoded(bs[1..],js[1..],d-1,Words);
      } else { ConstantLeaves(bs,js,[word],d-1,Words,false); }
    }
  }

  lemma TooShort(bs:seq<nat>, js:seq<nat>, d:nat)
    requires Legal(bs,js) && d < |bs|
    ensures Completed(bs,js,d) == 0
  {
    if d > 0 {
      TooShort(bs[1..],js[1..],d-1);
      TooShort(bs,js,d-1);
      FirstWord(bs[0],js[0],0,0);
    }
  }

  lemma CanComplete(bs: seq<nat>, js: seq<nat>, d: nat)
    requires Legal(bs,js) && |bs| <= d
    ensures Completed(bs,js,d) > 0
  {
    if |bs| == 0 {
      if d > 0 { CanComplete(bs,js,d-1); }
    } else {
      CanComplete(bs[1..],js[1..],d-1);
      var b := bs[0];
      D.LemmaDivNonZero(Words,b);
      FirstWord(b,js[0],Completed(bs[1..],js[1..],d-1),Completed(bs,js,d-1));
    }
  }

  lemma EqualTraces(bs: seq<nat>, x: seq<nat>, y: seq<nat>, d: nat)
    requires Legal(bs,x) && Legal(bs,y)
    ensures Completed(bs,x,d) == Completed(bs,y,d)
    decreases d
  {
    if |bs| > 0 && d > 0 {
      EqualTraces(bs,x,y,d-1);
      EqualTraces(bs[1..],x[1..],y[1..],d-1);
      FirstWord(bs[0],x[0],Completed(bs[1..],x[1..],d-1),Completed(bs,x,d-1));
      FirstWord(bs[0],y[0],Completed(bs[1..],y[1..],d-1),Completed(bs,y,d-1));
    }
  }
}
