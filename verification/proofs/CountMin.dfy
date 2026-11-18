// A key identifies a scalar value. A hash returns the low word used by hashInto.
module CountMin {
  import D = Std.Arithmetic.DivMod

  type Width = w: nat | w > 0 witness 1
  type Hash = nat -> nat
  datatype Item = Item(key: nat, weight: nat)
  datatype State = State(total: nat, cells: seq<seq<nat>>)
  const Limit: nat := 0xffff_ffff

  function Weight(stream: seq<Item>): nat {
    if stream == [] then 0 else stream[0].weight + Weight(stream[1..])
  }

  function Frequency(stream: seq<Item>, key: nat): nat {
    if stream == [] then 0 else
      Frequency(stream[1..], key) +
      (if stream[0].key == key then stream[0].weight else 0)
  }

  function Bucket(stream: seq<Item>, h: Hash, w: Width, col: nat): nat {
    if stream == [] then 0 else
      Bucket(stream[1..], h, w, col) +
      (if h(stream[0].key) % w == col then stream[0].weight else 0)
  }

  predicate Represents(s: State, stream: seq<Item>, rows: seq<Hash>, w: Width) {
    s.total == Weight(stream) && s.total <= Limit && |s.cells| == |rows| &&
    forall r | 0 <= r < |rows| ::
      |s.cells[r]| == w && forall c | 0 <= c < w :: s.cells[r][c] == Bucket(stream, rows[r], w, c)
  }

  function Empty(w: Width, depth: nat): State {
    State(0, seq(depth, r => seq(w, c => 0)))
  }

  lemma Initial(rows: seq<Hash>, w: Width)
    ensures Represents(Empty(w, |rows|), [], rows, w)
  {}

  lemma BucketBounds(stream: seq<Item>, h: Hash, w: Width, key: nat, col: nat)
    ensures Bucket(stream, h, w, col) <= Weight(stream)
    ensures Frequency(stream, key) <= Bucket(stream, h, w, h(key) % w)
  {
    if stream != [] { BucketBounds(stream[1..], h, w, key, col); }
  }

  predicate Shape(s: State, depth: nat, w: Width) {
    |s.cells| == depth && forall r | 0 <= r < depth :: |s.cells[r]| == w
  }

  predicate UpdateFits(s: State, item: Item, rows: seq<Hash>, w: Width)
    requires Shape(s, |rows|, w)
  {
    s.total + item.weight <= Limit &&
    forall r | 0 <= r < |rows| :: s.cells[r][rows[r](item.key) % w] + item.weight <= Limit
  }

  function Update(s: State, item: Item, rows: seq<Hash>, w: Width): State
    requires Shape(s, |rows|, w)
  {
    if !UpdateFits(s, item, rows, w) then s else
      State(s.total + item.weight, seq(|rows|, r requires 0 <= r < |rows| =>
        var c := rows[r](item.key) % w;
        s.cells[r][c := s.cells[r][c] + item.weight]))
  }

  lemma UpdateHistory(s: State, stream: seq<Item>, item: Item, rows: seq<Hash>, w: Width)
    requires Represents(s, stream, rows, w)
    ensures Shape(s, |rows|, w)
    ensures UpdateFits(s, item, rows, w) <==> s.total + item.weight <= Limit
    ensures if UpdateFits(s, item, rows, w) then
      Represents(Update(s, item, rows, w), [item] + stream, rows, w)
      else Update(s, item, rows, w) == s
  {
    forall r | 0 <= r < |rows| {
      BucketBounds(stream, rows[r], w, item.key, rows[r](item.key) % w);
    }
    assert ([item] + stream)[1..] == stream;
  }

  predicate MergeFits(a: State, b: State, depth: nat, w: Width)
    requires Shape(a, depth, w) && Shape(b, depth, w)
  {
    a.total + b.total <= Limit &&
    forall r, c | 0 <= r < depth && 0 <= c < w :: a.cells[r][c] + b.cells[r][c] <= Limit
  }

  function Merge(a: State, b: State, depth: nat, w: Width): State
    requires Shape(a, depth, w) && Shape(b, depth, w)
  {
    if !MergeFits(a, b, depth, w) then a else
      State(a.total + b.total, seq(depth, r requires 0 <= r < depth =>
        seq(w, c requires 0 <= c < w => a.cells[r][c] + b.cells[r][c])))
  }

  lemma Append(a: seq<Item>, b: seq<Item>, h: Hash, w: Width, c: nat)
    ensures Weight(a + b) == Weight(a) + Weight(b)
    ensures Bucket(a + b, h, w, c) == Bucket(a, h, w, c) + Bucket(b, h, w, c)
  {
    if a != [] {
      assert (a + b)[1..] == a[1..] + b;
      Append(a[1..], b, h, w, c);
    } else { assert a + b == b; }
  }

  lemma MergeHistories(a: State, b: State, x: seq<Item>, y: seq<Item>, rows: seq<Hash>, w: Width)
    requires Represents(a, x, rows, w) && Represents(b, y, rows, w) && |rows| > 0
    ensures Shape(a, |rows|, w) && Shape(b, |rows|, w)
    ensures MergeFits(a, b, |rows|, w) <==> a.total + b.total <= Limit
    ensures if MergeFits(a, b, |rows|, w) then Represents(Merge(a, b, |rows|, w), x + y, rows, w)
            else Merge(a, b, |rows|, w) == a
  {
    Append(x, y, rows[0], w, 0);
    forall r, c | 0 <= r < |rows| && 0 <= c < w
      ensures a.cells[r][c] + b.cells[r][c] <= a.total + b.total
      ensures Bucket(x + y, rows[r], w, c) == a.cells[r][c] + b.cells[r][c]
    {
      Append(x, y, rows[r], w, c);
      BucketBounds(x, rows[r], w, 0, c);
      BucketBounds(y, rows[r], w, 0, c);
    }
  }

  function Estimate(s: State, key: nat, rows: seq<Hash>, w: Width, depth: nat): nat
    requires Shape(s, |rows|, w) && depth <= |rows|
  {
    if depth == 0 then Limit else
      var prev := Estimate(s, key, rows, w, depth - 1);
      var count := s.cells[depth - 1][rows[depth - 1](key) % w];
      if count < prev then count else prev
  }

  lemma PointQuery(s: State, stream: seq<Item>, key: nat, rows: seq<Hash>, w: Width, depth: nat)
    requires Represents(s, stream, rows, w) && 0 < |rows| && depth <= |rows|
    ensures Shape(s, |rows|, w)
    ensures Frequency(stream, key) <= Estimate(s, key, rows, w, depth)
    ensures forall r | 0 <= r < depth :: Estimate(s, key, rows, w, depth) <= Bucket(stream, rows[r], w, rows[r](key) % w)
  {
    BucketBounds(stream, rows[0], w, key, rows[0](key) % w);
    if depth > 0 {
      PointQuery(s, stream, key, rows, w, depth - 1);
      BucketBounds(stream, rows[depth - 1], w, key, rows[depth - 1](key) % w);
    }
  }

  // Sum the first n source columns whose index folds to the destination column.
  function Fold(row: seq<nat>, target: Width, col: nat, n: nat): nat
    requires n <= |row|
  {
    if n == 0 then 0 else
      Fold(row, target, col, n - 1) +
      (if (n - 1) % target == col then row[n - 1] else 0)
  }

  function Reduce(s: State, source: Width, target: Width, depth: nat): State
    requires Shape(s, |s.cells|, source) && depth <= |s.cells|
  {
    State(s.total, seq(depth, r requires 0 <= r < depth =>
      seq(target, c requires 0 <= c < target => Fold(s.cells[r], target, c, source))))
  }

  // Add one weighted item to a row while scanning the source columns.
  lemma FoldItem(prior: seq<nat>, updated: seq<nat>, at: nat, amount: nat, target: Width, c: nat, n: nat)
    requires |prior| == |updated| && n <= |prior|
    requires forall j | 0 <= j < |prior| :: updated[j] == prior[j] + (if j == at then amount else 0)
    ensures Fold(updated, target, c, n) == Fold(prior, target, c, n) +
      (if at < n && at % target == c then amount else 0)
  {
    if n > 0 { FoldItem(prior, updated, at, amount, target, c, n - 1); }
  }

  lemma FoldZero(row: seq<nat>, target: Width, c: nat, n: nat)
    requires n <= |row| && forall j | 0 <= j < n :: row[j] == 0
    ensures Fold(row, target, c, n) == 0
  { if n > 0 { FoldZero(row, target, c, n - 1); } }

  lemma FoldHistory(stream: seq<Item>, row: seq<nat>, h: Hash, w: Width, target: Width, c: nat, n: nat)
    requires |row| == w && n <= w && w % target == 0
    requires forall j | 0 <= j < w :: row[j] == Bucket(stream, h, w, j)
    ensures Fold(row, target, c, n) <= Weight(stream)
    ensures n == w ==> Fold(row, target, c, n) == Bucket(stream, h, target, c)
  {
    if stream == [] { FoldZero(row, target, c, n); }
    else {
      var prior := seq(w, j requires 0 <= j < w => Bucket(stream[1..], h, w, j));
      var item := stream[0];
      FoldItem(prior, row, h(item.key) % w, item.weight, target, c, n);
      FoldHistory(stream[1..], prior, h, w, target, c, n);
      D.LemmaFundamentalDivMod(w, target);
      D.LemmaModMod(h(item.key), target, w / target);
    }
  }

  lemma ReduceHistory(s: State, stream: seq<Item>, rows: seq<Hash>, w: Width, target: Width, depth: nat)
    requires Represents(s, stream, rows, w) && w % target == 0 && depth <= |rows|
    ensures Shape(s, |s.cells|, w)
    ensures Represents(Reduce(s, w, target, depth), stream, rows[..depth], target)
    ensures forall r, c, n | 0 <= r < depth && 0 <= c < target && 0 <= n <= w ::
      Fold(s.cells[r], target, c, n) <= Limit
  {
    forall r, c, n | 0 <= r < depth && 0 <= c < target && 0 <= n <= w {
      FoldHistory(stream, s.cells[r], rows[r], w, target, c, n);
    }
  }
}
