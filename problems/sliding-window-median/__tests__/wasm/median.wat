(module
  (import "env" "memory" (memory 1))

  ;; Linear memory: [four inclusive child counts per node][input keys][output medians].
  (func $child (param $node i32) (param $digit i32) (result i32)
    (i32.add (i32.shl (local.get $node) (i32.const 2))
             (i32.add (local.get $digit) (i32.const 1))))

  (func $change (param $key i32) (param $delta i32) (param $shift i32)
    (local $node i32) (local $digit i32) (local $ptr i32) (local $mask v128)
    (loop $descend
      (local.set $digit (i32.and (i32.shr_u (local.get $key) (local.get $shift)) (i32.const 3)))
      (local.set $ptr (i32.shl (local.get $node) (i32.const 4)))
      (local.set $mask (i32x4.ge_u (v128.const i32x4 0 1 2 3) (i32x4.splat (local.get $digit))))
      (v128.store (local.get $ptr)
        (i32x4.add (v128.load (local.get $ptr)) (v128.and (local.get $mask) (i32x4.splat (local.get $delta)))))
      (if (local.get $shift) (then
        (local.set $node (call $child (local.get $node) (local.get $digit)))
        (local.set $shift (i32.sub (local.get $shift) (i32.const 2)))
        (br $descend)))))

  (func $select (param $rank i32) (param $shift i32) (result i32)
    (local $node i32) (local $digit i32) (local $ptr i32) (local $key i32)
    (loop $descend
      (local.set $ptr (i32.shl (local.get $node) (i32.const 4)))
      (local.set $digit (i32.popcnt (i32x4.bitmask
        (i32x4.le_u (v128.load (local.get $ptr)) (i32x4.splat (local.get $rank))))))
      (local.set $key (i32.or (i32.shl (local.get $key) (i32.const 2)) (local.get $digit)))
      (if (local.get $shift) (then
        (if (local.get $digit) (then
          (local.set $rank (i32.sub (local.get $rank) (i32.load
            (i32.add (local.get $ptr) (i32.shl (i32.sub (local.get $digit) (i32.const 1)) (i32.const 2))))))))
        (local.set $node (call $child (local.get $node) (local.get $digit)))
        (local.set $shift (i32.sub (local.get $shift) (i32.const 2)))
        (br $descend))))
    (local.get $key))

  (func $loadKey (param $input i32) (param $index i32) (result i32)
    (i32.load (i32.add (local.get $input) (i32.shl (local.get $index) (i32.const 2)))))

  (func (export "scan") (param $input i32) (param $length i32) (param $width i32) (param $shift i32) (param $output i32)
    (local $i i32) (local $rank i32)
    (memory.fill (i32.const 0) (i32.const 0) (local.get $input))
    (local.set $rank (i32.shr_u (i32.sub (local.get $width) (i32.const 1)) (i32.const 1)))
    (block $end (loop $next
      (br_if $end (i32.ge_u (local.get $i) (local.get $length)))
      (if (i32.ge_u (local.get $i) (local.get $width)) (then
        (call $change (call $loadKey (local.get $input) (i32.sub (local.get $i) (local.get $width)))
                      (i32.const -1) (local.get $shift))))
      (call $change (call $loadKey (local.get $input) (local.get $i)) (i32.const 1) (local.get $shift))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (if (i32.ge_u (local.get $i) (local.get $width)) (then
        (i32.store (local.get $output) (call $select (local.get $rank) (local.get $shift)))
        (local.set $output (i32.add (local.get $output) (i32.const 4)))))
      (br $next)))))
