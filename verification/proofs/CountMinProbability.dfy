// Finite probability spaces: each entry in a row family has equal mass.
// Drawing rows independently means drawing from their Cartesian product.
module CountMinProbability {
  import C = CountMin

  type Family = seq<C.Hash>

  function Count(stream: seq<C.Item>, q: nat, h: C.Hash, w: C.Width): nat {
    C.Bucket(stream, h, w, h(q) % w)
  }

  function Noise(stream: seq<C.Item>, q: nat, h: C.Hash, w: C.Width): nat {
    if stream == [] then 0 else
      Noise(stream[1..], q, h, w) +
      (if stream[0].key != q && h(stream[0].key) % w == h(q) % w then stream[0].weight else 0)
  }

  lemma CollisionIdentity(stream: seq<C.Item>, q: nat, h: C.Hash, w: C.Width)
    ensures Count(stream, q, h, w) == C.Frequency(stream, q) + Noise(stream, q, h, w)
  {
    if stream != [] { CollisionIdentity(stream[1..], q, h, w); }
  }

  function Collisions(f: Family, x: nat, q: nat, w: C.Width): nat {
    if f == [] then 0 else
      Collisions(f[1..], x, q, w) + (if f[0](x) % w == f[0](q) % w then 1 else 0)
  }

  predicate CollisionBound(f: Family, s: seq<C.Item>, q: nat, w: C.Width) {
    |f| > 0 && forall i | 0 <= i < |s| && s[i].key != q :: w * Collisions(f, s[i].key, q, w) <= |f|
  }

  function SumNoise(f: Family, s: seq<C.Item>, q: nat, w: C.Width): nat {
    if f == [] then 0 else Noise(s, q, f[0], w) + SumNoise(f[1..], s, q, w)
  }

  lemma ItemContribution(f: Family, s: seq<C.Item>, q: nat, w: C.Width)
    requires s != []
    ensures SumNoise(f, s, q, w) == SumNoise(f, s[1..], q, w) +
      (if s[0].key == q then 0 else s[0].weight * Collisions(f, s[0].key, q, w))
  {
    if f != [] {
      ItemContribution(f[1..], s, q, w);
      var k := Collisions(f[1..], s[0].key, q, w);
      assert s[0].weight * (1 + k) == s[0].weight + s[0].weight * k;
    }
  }

  lemma EmptyNoise(f: Family, q: nat, w: C.Width)
    ensures SumNoise(f, [], q, w) == 0
  { if f != [] { EmptyNoise(f[1..], q, w); } }

  lemma AddExpectation(w: nat, prior: nat, k: nat, weight: nat, mass: nat, size: nat)
    requires w * prior <= size * mass && w * k <= size
    ensures w * (prior + weight * k) <= size * (mass + weight)
  {
    calc {
      w * (prior + weight * k);
      w * prior + weight * (w * k);
      <= size * mass + weight * size;
      size * (mass + weight);
    }
  }

  opaque function Contribution(count: nat, threshold: real): real { (count as real) * threshold }
  opaque function ScaledNoise(w: nat, noise: nat): real { (w * noise) as real }
  opaque function Threshold(mass: nat, a: real): real { a * (mass as real) }

  lemma AddMarkov(w: nat, noise: nat, prior: nat, hits: nat, threshold: real, hit: bool)
    requires Contribution(hits, threshold) <= ScaledNoise(w, prior)
    requires hit ==> threshold <= (w * noise) as real
    ensures Contribution(hits + (if hit then 1 else 0), threshold) <= ScaledNoise(w, noise + prior)
  {
    reveal Contribution(), ScaledNoise();
    assert w * (noise + prior) == w * noise + w * prior;
    if hit { assert ((hits + 1) as real) * threshold == (hits as real) * threshold + threshold; }
  }

  lemma DivideMass(a: real, hits: nat, mass: nat, size: nat, w: nat, noise: nat)
    requires Contribution(hits, Threshold(mass, a)) <= ScaledNoise(w, noise)
    requires w * noise <= size * mass && (mass == 0 ==> hits == 0)
    ensures a * (hits as real) <= size as real
  {
    reveal Contribution(), ScaledNoise();
    reveal Threshold();
    if mass > 0 {
      assert (a * (hits as real)) * (mass as real) == (hits as real) * (a * (mass as real));
      assert (size * mass) as real == (size as real) * (mass as real);
    }
  }

  lemma RealScale(x: real, y: real, m: real)
    requires x <= y && m >= 0.0
    ensures x * m <= y * m
  {}

  lemma MultiplyBounds(a: real, p: real, h: nat, t: nat, n: nat, m: nat)
    requires a >= 1.0 && p >= 1.0
    requires a * (h as real) <= n as real && p * (t as real) <= m as real
    ensures (a * p) * ((h * t) as real) <= (n * m) as real
  {
    calc {
      (a * p) * ((h * t) as real);
      (a * (h as real)) * (p * (t as real));
      <= { RealScale(a * (h as real), n as real, p * (t as real)); }
      (n as real) * (p * (t as real));
      <= { RealScale(p * (t as real), m as real, n as real); }
      (n as real) * (m as real);
      (n * m) as real;
    }
  }

  lemma {:isolate_assertions} {:induction false} ExpectedNoise(f: Family, s: seq<C.Item>, q: nat, w: C.Width)
    requires CollisionBound(f, s, q, w)
    ensures w * SumNoise(f, s, q, w) <= |f| * C.Weight(s)
  {
    if s == [] { EmptyNoise(f, q, w); }
    else {
      forall i | 0 <= i < |s| - 1 && s[1..][i].key != q
        ensures w * Collisions(f, s[1..][i].key, q, w) <= |f|
      { assert s[1..][i] == s[i + 1]; }
      ExpectedNoise(f, s[1..], q, w);
      ItemContribution(f, s, q, w);
      var k := if s[0].key == q then 0 else Collisions(f, s[0].key, q, w);
      assert w * k <= |f|;
      assert SumNoise(f, s, q, w) == SumNoise(f, s[1..], q, w) + s[0].weight * k;
      AddExpectation(w, SumNoise(f, s[1..], q, w), k, s[0].weight, C.Weight(s[1..]), |f|);
    }
  }

  // Both sides are scaled by width, so this strict failure test needs no rounding.
  predicate Bad(value: nat, s: seq<C.Item>, q: nat, w: C.Width, a: real) {
    ((w * (value - C.Frequency(s, q))) as real) > a * (C.Weight(s) as real)
  }

  function BadRows(f: Family, s: seq<C.Item>, q: nat, w: C.Width, a: real): nat {
    if f == [] then 0 else
      BadRows(f[1..], s, q, w, a) + (if Bad(Count(s, q, f[0], w), s, q, w, a) then 1 else 0)
  }

  lemma {:isolate_assertions} {:induction false} Markov(f: Family, s: seq<C.Item>, q: nat, w: C.Width, a: real)
    ensures Contribution(BadRows(f, s, q, w, a), Threshold(C.Weight(s), a)) <= ScaledNoise(w, SumNoise(f, s, q, w))
    ensures C.Weight(s) == 0 ==> BadRows(f, s, q, w, a) == 0
  {
    if f != [] {
      Markov(f[1..], s, q, w, a);
      var h := f[0];
      CollisionIdentity(s, q, h, w);
      C.BucketBounds(s, h, w, q, h(q) % w);
      var threshold := Threshold(C.Weight(s), a);
      var hit := Bad(Count(s, q, h, w), s, q, w, a);
      assert hit ==> threshold < (w * Noise(s, q, h, w)) as real by { reveal Threshold(); }
      AddMarkov(w, Noise(s, q, h, w), SumNoise(f[1..], s, q, w), BadRows(f[1..], s, q, w, a), threshold, hit);
    } else { reveal Contribution(), ScaledNoise(); }
  }

  lemma {:isolate_assertions} {:induction false} SingleRow(f: Family, s: seq<C.Item>, q: nat, w: C.Width, a: real)
    requires CollisionBound(f, s, q, w) && a >= 1.0
    ensures a * (BadRows(f, s, q, w, a) as real) <= |f| as real
  {
    Markov(f, s, q, w, a);
    ExpectedNoise(f, s, q, w);
    DivideMass(a, BadRows(f, s, q, w, a), C.Weight(s), |f|, w, SumNoise(f, s, q, w));
  }

  function Min(x: nat, y: nat): nat { if x < y then x else y }

  function Scan(rows: seq<C.Hash>, s: seq<C.Item>, q: nat, w: C.Width, best: nat): nat {
    if rows == [] then best else Scan(rows[1..], s, q, w, Min(best, Count(s, q, rows[0], w)))
  }

  lemma ScanEstimate(st: C.State, s: seq<C.Item>, q: nat, rows: seq<C.Hash>, w: C.Width, i: nat)
    requires C.Represents(st, s, rows, w) && i <= |rows|
    ensures C.Shape(st, |rows|, w)
    ensures Scan(rows[i..], s, q, w, C.Estimate(st, q, rows, w, i)) == C.Estimate(st, q, rows, w, |rows|)
    decreases |rows| - i
  {
    if i < |rows| {
      assert rows[i..][1..] == rows[i + 1..];
      ScanEstimate(st, s, q, rows, w, i + 1);
    }
  }

  // Enumerate first-row choices below n. Each leaf tests the final running minimum.
  function Choices(fs: seq<Family>): nat { if fs == [] then 1 else |fs[0]| }
  function Failures(fs: seq<Family>, n: nat, s: seq<C.Item>, q: nat, w: C.Width, a: real, best: nat): nat
    requires n <= Choices(fs)
    decreases |fs|, n
  {
    if fs == [] then (if Bad(best, s, q, w, a) then 1 else 0)
    else if n == 0 then 0 else
      Failures(fs, n - 1, s, q, w, a, best) +
      Failures(fs[1..], Choices(fs[1..]), s, q, w, a, Min(best, Count(s, q, fs[0][n - 1], w)))
  }

  function Tuples(fs: seq<Family>): nat {
    if fs == [] then 1 else |fs[0]| * Tuples(fs[1..])
  }

  function BadProduct(fs: seq<Family>, s: seq<C.Item>, q: nat, w: C.Width, a: real): nat {
    if fs == [] then 1 else BadRows(fs[0], s, q, w, a) * BadProduct(fs[1..], s, q, w, a)
  }

  lemma BadSnoc(f: Family, h: C.Hash, s: seq<C.Item>, q: nat, w: C.Width, a: real)
    ensures BadRows(f + [h], s, q, w, a) == BadRows(f, s, q, w, a) +
      (if Bad(Count(s, q, h, w), s, q, w, a) then 1 else 0)
  {
    if f != [] {
      assert (f + [h])[1..] == f[1..] + [h];
      BadSnoc(f[1..], h, s, q, w, a);
    } else { assert f + [h] == [h]; }
  }

  lemma BadMinimum(x: nat, y: nat, s: seq<C.Item>, q: nat, w: C.Width, a: real)
    ensures Bad(Min(x, y), s, q, w, a) == (Bad(x, s, q, w, a) && Bad(y, s, q, w, a))
  {
    var frequency := C.Frequency(s, q);
    if x < y { assert w * (x - frequency) <= w * (y - frequency); }
    else { assert w * (y - frequency) <= w * (x - frequency); }
  }

  lemma {:isolate_assertions} {:induction false} Factor(fs: seq<Family>, n: nat, s: seq<C.Item>, q: nat, w: C.Width, a: real, best: nat)
    requires n <= Choices(fs)
    ensures Failures(fs, n, s, q, w, a, best) ==
      (if !Bad(best, s, q, w, a) then 0 else if fs == [] then 1
       else BadRows(fs[0][..n], s, q, w, a) * BadProduct(fs[1..], s, q, w, a))
    decreases |fs|, n
  {
    if fs != [] && n > 0 {
      var h := fs[0][n - 1];
      var v := Count(s, q, h, w);
      var rest := fs[1..];
      var next := Min(best, v);
      BadMinimum(best, v, s, q, w, a);
      Factor(fs, n - 1, s, q, w, a, best);
      Factor(rest, Choices(rest), s, q, w, a, next);
      if rest != [] { assert rest[0][..|rest[0]|] == rest[0]; }
      assert fs[0][..n] == fs[0][..n - 1] + [h];
      BadSnoc(fs[0][..n - 1], h, s, q, w, a);
      var tail := BadProduct(rest, s, q, w, a);
      var hits := BadRows(fs[0][..n - 1], s, q, w, a);
      assert (hits + 1) * tail == hits * tail + tail;
    }
  }

  function Power(a: real, d: nat): real { if d == 0 then 1.0 else a * Power(a, d - 1) }

  lemma {:isolate_assertions} {:induction false} ProductBound(fs: seq<Family>, s: seq<C.Item>, q: nat, w: C.Width, a: real)
    requires a >= 1.0 && forall i | 0 <= i < |fs| :: CollisionBound(fs[i], s, q, w)
    ensures Tuples(fs) > 0 && Power(a, |fs|) >= 1.0
    ensures Power(a, |fs|) * (BadProduct(fs, s, q, w, a) as real) <= Tuples(fs) as real
  {
    if fs != [] {
      SingleRow(fs[0], s, q, w, a);
      ProductBound(fs[1..], s, q, w, a);
      var rest := fs[1..];
      assert |rest| == |fs| - 1;
      MultiplyBounds(a, Power(a, |rest|), BadRows(fs[0], s, q, w, a), BadProduct(rest, s, q, w, a),
                     |fs[0]|, Tuples(rest));
    }
  }

  // Materialize the exact counters for a tuple. Represents fixes every cell of
  // any reachable state with the same history, width and row hashes.
  function Table(s: seq<C.Item>, rows: seq<C.Hash>, w: C.Width): C.State {
    C.State(C.Weight(s), seq(|rows|, r requires 0 <= r < |rows| =>
      seq(w, c requires 0 <= c < w => C.Bucket(s, rows[r], w, c))))
  }

  function Query(s: seq<C.Item>, rows: seq<C.Hash>, q: nat, w: C.Width): nat {
    C.Estimate(Table(s, rows, w), q, rows, w, |rows|)
  }

  lemma QueryOfState(st: C.State, s: seq<C.Item>, rows: seq<C.Hash>, q: nat, w: C.Width)
    requires C.Represents(st, s, rows, w)
    ensures C.Shape(st, |rows|, w) && Query(s, rows, q, w) == C.Estimate(st, q, rows, w, |rows|)
  {
    var table := Table(s, rows, w);
    forall r | 0 <= r < |rows| ensures st.cells[r] == table.cells[r]
    { assert forall c | 0 <= c < w :: st.cells[r][c] == table.cells[r][c]; }
    assert st.cells == table.cells;
  }

  lemma ScanAppend(rows: seq<C.Hash>, h: C.Hash, s: seq<C.Item>, q: nat, w: C.Width, best: nat)
    ensures Scan(rows + [h], s, q, w, best) == Min(Scan(rows, s, q, w, best), Count(s, q, h, w))
  {
    if rows != [] {
      assert (rows + [h])[1..] == rows[1..] + [h];
      ScanAppend(rows[1..], h, s, q, w, Min(best, Count(s, q, rows[0], w)));
    } else { assert rows + [h] == [h]; }
  }

  // A leaf carries its whole tuple and runs Estimate on the corresponding table.
  function FailedQueries(fs: seq<Family>, n: nat, chosen: seq<C.Hash>, s: seq<C.Item>, q: nat, w: C.Width, a: real): nat
    requires n <= Choices(fs)
    decreases |fs|, n
  {
    if fs == [] then (if Bad(Query(s, chosen, q, w), s, q, w, a) then 1 else 0)
    else if n == 0 then 0 else
      FailedQueries(fs, n - 1, chosen, s, q, w, a) +
      FailedQueries(fs[1..], Choices(fs[1..]), chosen + [fs[0][n - 1]], s, q, w, a)
  }

  lemma CountQueries(fs: seq<Family>, n: nat, chosen: seq<C.Hash>, s: seq<C.Item>, q: nat, w: C.Width, a: real)
    requires n <= Choices(fs) && C.Weight(s) <= C.Limit
    ensures FailedQueries(fs, n, chosen, s, q, w, a) ==
      Failures(fs, n, s, q, w, a, Scan(chosen, s, q, w, C.Limit))
    decreases |fs|, n
  {
    if fs == [] {
      var table := Table(s, chosen, w);
      assert C.Represents(table, s, chosen, w);
      ScanEstimate(table, s, q, chosen, w, 0);
      assert chosen[0..] == chosen;
    } else if n > 0 {
      var h := fs[0][n - 1];
      CountQueries(fs, n - 1, chosen, s, q, w, a);
      CountQueries(fs[1..], Choices(fs[1..]), chosen + [h], s, q, w, a);
      ScanAppend(chosen, h, s, q, w, C.Limit);
    }
  }

  lemma FrequencyGuarantee(fs: seq<Family>, s: seq<C.Item>, q: nat, w: C.Width, a: real)
    requires |fs| > 0 && C.Weight(s) <= C.Limit && a >= 1.0
    requires forall i | 0 <= i < |fs| :: CollisionBound(fs[i], s, q, w)
    ensures Tuples(fs) > 0
    ensures Power(a, |fs|) * (FailedQueries(fs, Choices(fs), [], s, q, w, a) as real) <= Tuples(fs) as real
  {
    CountQueries(fs, Choices(fs), [], s, q, w, a);
    Factor(fs, Choices(fs), s, q, w, a, C.Limit);
    assert fs[0][..|fs[0]|] == fs[0];
    ProductBound(fs, s, q, w, a);
  }
}
