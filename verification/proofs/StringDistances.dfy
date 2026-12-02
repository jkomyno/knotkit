module StringDistances {
  function Abs(value: int): nat {
    if value < 0 then -value else value
  }

  // Each insertion or deletion changes the difference between prefix lengths by
  // one. Substitution and adjacent transposition preserve it.
  lemma PrefixLengthLowerBound(differences: seq<int>, paid: seq<nat>)
    requires |differences| == |paid| + 1
    requires differences[0] == 0
    requires forall i :: 0 <= i < |paid| ==> Abs(differences[i + 1] - differences[i]) <= paid[i]
    ensures Abs(differences[|paid|]) <= Sum(paid)
    decreases |paid|
  {
    if |paid| > 0 {
      PrefixLengthLowerBound(differences[..|paid|], paid[..|paid| - 1]);
      assert Abs(differences[|paid|]) <=
        Abs(differences[|paid| - 1]) + Abs(differences[|paid|] - differences[|paid| - 1]);
      assert Sum(paid) == Sum(paid[..|paid| - 1]) + paid[|paid| - 1];
    }
  }

  function Sum(values: seq<nat>): nat {
    if |values| == 0 then 0 else Sum(values[..|values| - 1]) + values[|values| - 1]
  }

  // The transposition recurrence skips source symbols before the swap and
  // inserts target symbols after it. Its prefix cell is (earlierRow - 1, earlierColumn - 1).
  lemma TranspositionFromSkippedColumn(row: nat, column: nat, earlierRow: nat, earlierColumn: nat, gap: nat, limit: nat)
    requires 0 < earlierRow < row
    requires 0 < earlierColumn < column
    requires 2 * (earlierColumn - row + 1) < gap - limit
    ensures Abs(earlierRow - earlierColumn) + (row - earlierRow - 1) + 1 + (column - earlierColumn - 1) +
      Abs(gap - (column - row)) > limit
  {}

  lemma PrefixSuffixBand(diagonal: int, gap: nat, limit: nat)
    requires gap <= limit
    ensures (Abs(diagonal) + Abs(gap - diagonal) <= limit) <==>
      (gap - limit <= 2 * diagonal <= gap + limit)
  {}

  function Slot(row: int, column: int, lower: int, upper: int): int {
    row * (upper - lower + 3) + 1 - lower + column - row
  }

  lemma PackedPredecessors(row: nat, column: nat, lower: int, upper: int)
    requires row > 0 && column > 0
    requires lower <= column - row <= upper
    ensures Slot(row, column - 1, lower, upper) == Slot(row, column, lower, upper) - 1
    ensures Slot(row - 1, column, lower, upper) == Slot(row, column, lower, upper) - (upper - lower + 3) + 1
    ensures Slot(row - 1, column - 1, lower, upper) == Slot(row, column, lower, upper) - (upper - lower + 3)
  {}

  datatype IndelStep = Keep | Insert | Delete

  function Counts(script: seq<IndelStep>): (nat, nat, nat, nat) {
    if |script| == 0 then (0, 0, 0, 0) else
      var (source, target, shared, cost) := Counts(script[1..]);
      match script[0]
      case Keep => (source + 1, target + 1, shared + 1, cost)
      case Insert => (source, target + 1, shared, cost + 1)
      case Delete => (source + 1, target, shared, cost + 1)
  }

  // Kept symbols form a common subsequence, and every common subsequence can
  // be kept by deleting and inserting all other positions.
  lemma IndelCost(script: seq<IndelStep>)
    ensures Counts(script).3 + 2 * Counts(script).2 == Counts(script).0 + Counts(script).1
    decreases |script|
  {
    if |script| > 0 {
      IndelCost(script[1..]);
      match script[0]
      case Keep =>
      case Insert =>
      case Delete =>
    }
  }

  function Borrow(difference: int): nat {
    if difference < 0 then 1 else 0
  }

  lemma WordSubtraction(left: nat, right: nat, carry: nat, radix: nat)
    requires left < radix && right < radix && carry <= 1
    ensures var difference := left - right - carry;
      0 <= difference + Borrow(difference) * radix < radix
  {}

  lemma BoundedJaroWinkler(first: nat, second: nat, matches: nat, mismatches: nat, prefix: nat)
    requires 0 < matches <= first && matches <= second
    requires mismatches <= matches && prefix <= 4
    ensures 0.0 <= Jaro(first, second, matches, mismatches) <= 1.0
    ensures Jaro(first, second, matches, mismatches) <= Winkler(Jaro(first, second, matches, mismatches), prefix) <= 1.0
  {
    UnitRatio(matches as real, first as real);
    UnitRatio(matches as real, second as real);
    UnitRatio(mismatches as real, 2.0 * matches as real);
    var j := Jaro(first, second, matches, mismatches);
    assert 0.0 <= j <= 1.0;
    if j > 0.7 {
      var scale := prefix as real / 10.0;
      var gap := 1.0 - j;
      assert 0.0 <= scale * gap <= gap by {
        if prefix == 0 {} else if prefix == 1 {} else if prefix == 2 {} else if prefix == 3 {} else {
          assert prefix == 4;
        }
      }
      assert Winkler(j, prefix) == j + scale * gap;
    }
  }

  lemma UnitRatio(numerator: real, denominator: real)
    requires 0.0 <= numerator <= denominator && denominator > 0.0
    ensures 0.0 <= numerator / denominator <= 1.0
  {
    var quotient := numerator / denominator;
    assert quotient * denominator == numerator;
    if quotient > 1.0 {
      assert (quotient - 1.0) * denominator > 0.0;
    }
    if quotient < 0.0 {
      assert quotient * denominator < 0.0;
    }
  }

  function Jaro(first: nat, second: nat, matches: nat, mismatches: nat): real
    requires first > 0 && second > 0 && matches > 0
  {
    (matches as real / first as real + matches as real / second as real +
      1.0 - mismatches as real / (2.0 * matches as real)) / 3.0
  }

  function Winkler(jaro: real, prefix: nat): real {
    if jaro > 0.7 then jaro + (prefix as real) * (1.0 - jaro) / 10.0 else jaro
  }

  function Minimum(first: real, second: real): real {
    if first <= second then first else second
  }

  function Align(first: seq<int>, second: seq<int>, insertion: real, deletion: real,
                 substitution: (int, int) -> real): real
    decreases |first| + |second|
  {
    if |first| == 0 then (|second| as real) * insertion
    else if |second| == 0 then (|first| as real) * deletion
    else
      var remove := deletion + Align(first[1..], second, insertion, deletion, substitution);
      var insert := insertion + Align(first, second[1..], insertion, deletion, substitution);
      var paired := if first[0] == second[0] then 0.0 else substitution(first[0], second[0]);
      Minimum(Minimum(remove, insert), paired + Align(first[1..], second[1..], insertion, deletion, substitution))
  }

  function Exchange(substitution: (int, int) -> real): (int, int) -> real {
    (from, to) => substitution(to, from)
  }

  // Transposing storage preserves the source-to-target meaning of every edge.
  lemma TransposeAlignment(first: seq<int>, second: seq<int>, insertion: real, deletion: real,
                           substitution: (int, int) -> real)
    ensures Align(first, second, insertion, deletion, substitution) ==
      Align(second, first, deletion, insertion, Exchange(substitution))
    decreases |first| + |second|
  {
    if |first| > 0 && |second| > 0 {
      TransposeAlignment(first[1..], second, insertion, deletion, substitution);
      TransposeAlignment(first, second[1..], insertion, deletion, substitution);
      TransposeAlignment(first[1..], second[1..], insertion, deletion, substitution);
      assert Exchange(substitution)(second[0], first[0]) == substitution(first[0], second[0]);
    }
  }
}
