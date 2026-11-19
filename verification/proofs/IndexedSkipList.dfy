module IndexedSkipList {
  lemma SplitSpan(pred: nat, before: nat, dest: nat)
    requires pred <= before <= dest
    ensures (before - pred) + 1 == (before + 1) - pred
    ensures (dest - pred) - (before - pred) == (dest + 1) - (before + 1)
  {}

  lemma JoinSpans(pred: nat, removed: nat, dest: nat)
    requires pred < removed <= dest
    ensures (removed - pred) + (dest - removed) - 1 == (dest - 1) - pred
  {}

  lemma BypassSpan(pred: nat, dest: nat)
    requires pred <= dest
    ensures (dest - pred) + 1 == (dest + 1) - pred
    ensures pred < dest ==> (dest - pred) - 1 == (dest - 1) - pred
  {}

  method Select(n: nat, height: nat, index: nat,
                link: (nat, nat) -> nat, span: (nat, nat) -> nat) returns (entry: nat)
    requires index < n && height > 0
    requires forall l: nat, p: nat | l < height && p <= n :: p < link(l, p) <= n + 1
    requires forall l: nat, p: nat | l < height && p <= n && link(l, p) <= n ::
      span(l, p) == link(l, p) - p
    requires forall p: nat | p <= n :: link(0, p) == p + 1
    ensures entry == index + 1
  {
    var cursor: nat := 0;
    var before: nat := 0;
    var level := height;
    while level > 0
      invariant level <= height
      invariant cursor == before <= index
      invariant level == 0 ==> before == index
      decreases level
    {
      level := level - 1;
      while link(level, cursor) <= n && before + span(level, cursor) <= index
        invariant cursor == before <= index
        decreases index - before
      {
        before := before + span(level, cursor);
        cursor := link(level, cursor);
      }
      if level == 0 && before < index {
        assert link(0, cursor) == cursor + 1 <= n;
        assert span(0, cursor) == 1;
        assert false;
      }
    }
    entry := link(0, cursor);
  }
}
