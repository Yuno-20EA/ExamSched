import ExamSched.Kempe
import ExamSched.ColoringBounds
import ExamSched.ILPColoring
import ExamSched.BipartiteMatching

namespace ExamSched

/-- Hard constraints checked by `count_hard_constraint_violations` (F2, F6, N2):
    conflict-free edges, preassigned fixed slots, F6 no-same-day pairs,
    `AFTER` precedence pairs, and `COINCIDENCE` simultaneous pairs. -/
structure HardConstraints {V : Type u}
    (G : UndirectedGraph V) (slotsPerDay : Nat)
    (pre : V → Option Nat)
    (sameDayForb : List (V × V))
    (afterPairs : List (V × V))
    (coincPairs : List (V × V))
    (c : V → Nat) : Prop where
  proper : ProperColoring G c
  pre_ok : ∀ (u : V) (s : Nat), pre u = some s → c u = s
  same_day_ok : ∀ p ∈ sameDayForb, c p.1 / slotsPerDay ≠ c p.2 / slotsPerDay
  after_ok : ∀ p ∈ afterPairs, c p.1 > c p.2
  coinc_ok : ∀ p ∈ coincPairs, c p.1 = c p.2

/-- Count elements of a list violating a decidable predicate `P`. -/
def countViolations {α : Type u} (P : α → Prop) [DecidablePred P] : List α → Nat
  | [] => 0
  | x :: xs => (if P x then 0 else 1) + countViolations P xs

theorem countViolations_eq_zero_iff {α : Type u} (P : α → Prop) [DecidablePred P]
    (xs : List α) :
    countViolations P xs = 0 ↔ ∀ x ∈ xs, P x := by
  induction xs with
  | nil =>
    simp [countViolations]
  | cons x xs ih =>
    simp only [countViolations]
    constructor
    · intro hzero y hy
      by_cases hx : P x
      · simp only [hx, ↓reduceIte, Nat.zero_add] at hzero
        rcases List.mem_cons.mp hy with rfl | hy'
        · exact hx
        · exact ih.mp hzero y hy'
      · simp only [hx, ↓reduceIte] at hzero
        omega
    · intro hall
      have hx : P x := hall x (List.mem_cons.mpr (Or.inl rfl))
      have hxs : ∀ y ∈ xs, P y := fun y hy => hall y (List.mem_cons.mpr (Or.inr hy))
      simp [hx, ih.mpr hxs]

/-- Constructively decidable preassignment check on a single vertex `u`. -/
def preSatisfied {V : Type u} (preMap : V → Option Nat) (c : V → Nat) (u : V) : Prop :=
  match preMap u with
  | none => True
  | some s => c u = s

instance {V : Type u} (preMap : V → Option Nat) (c : V → Nat) (u : V) :
    Decidable (preSatisfied preMap c u) := by
  unfold preSatisfied
  cases preMap u with
  | none => exact isTrue trivial
  | some s => exact inferInstanceAs (Decidable (c u = s))

theorem preSatisfied_iff {V : Type u} (preMap : V → Option Nat) (c : V → Nat) (u : V) :
    preSatisfied preMap c u ↔ ∀ s : Nat, preMap u = some s → c u = s := by
  unfold preSatisfied
  cases h : preMap u with
  | none =>
    constructor
    · intro _ s hs; cases hs
    · intro _; trivial
  | some s0 =>
    constructor
    · intro heq s hs
      have hss : s0 = s := Option.some.inj hs
      exact hss ▸ heq
    · intro hall
      exact hall s0 rfl

/-- Zero-violation equivalence: total hard violations equal `0` if and only if
    all five constraint groups (conflicts, preassigned, F6 same-day, AFTER, COINCIDENCE) hold. -/
theorem hard_violations_zero_iff {V : Type u}
    (edges sameDayForb afterPairs coincPairs : List (V × V))
    (preVerts : List V)
    (preMap : V → Option Nat)
    (slotsPerDay : Nat) (c : V → Nat) :
    (countViolations (fun e => c e.1 ≠ c e.2) edges +
     countViolations (fun u => preSatisfied preMap c u) preVerts +
     countViolations (fun p => c p.1 / slotsPerDay ≠ c p.2 / slotsPerDay) sameDayForb +
     countViolations (fun p => c p.1 > c p.2) afterPairs +
     countViolations (fun p => c p.1 = c p.2) coincPairs = 0) ↔
    ((∀ e ∈ edges, c e.1 ≠ c e.2) ∧
     (∀ u ∈ preVerts, ∀ s, preMap u = some s → c u = s) ∧
     (∀ p ∈ sameDayForb, c p.1 / slotsPerDay ≠ c p.2 / slotsPerDay) ∧
     (∀ p ∈ afterPairs, c p.1 > c p.2) ∧
     (∀ p ∈ coincPairs, c p.1 = c p.2)) := by
  have h1 := countViolations_eq_zero_iff (fun e : V × V => c e.1 ≠ c e.2) edges
  have h2 := countViolations_eq_zero_iff (fun u : V => preSatisfied preMap c u) preVerts
  have h3 := countViolations_eq_zero_iff
    (fun p : V × V => c p.1 / slotsPerDay ≠ c p.2 / slotsPerDay) sameDayForb
  have h4 := countViolations_eq_zero_iff (fun p : V × V => c p.1 > c p.2) afterPairs
  have h5 := countViolations_eq_zero_iff (fun p : V × V => c p.1 = c p.2) coincPairs
  constructor
  · intro hsum
    have hpre := h2.mp (by omega)
    exact ⟨h1.mp (by omega),
      fun u hu => (preSatisfied_iff preMap c u).mp (hpre u hu),
      h3.mp (by omega), h4.mp (by omega), h5.mp (by omega)⟩
  · rintro ⟨ha, hb, hc, hd, he⟩
    have ha0 := h1.mpr ha
    have hb0 := h2.mpr (fun u hu => (preSatisfied_iff preMap c u).mpr (hb u hu))
    have hc0 := h3.mpr hc
    have hd0 := h4.mpr hd
    have he0 := h5.mpr he
    omega

/-- F6 Augmented Day-Projection Soundness: if `c` respects distinct days on all
    special-needs same-day-forbidden edges, no restricted pair can share a day. -/
theorem f6_no_same_day_conflict {V : Type u} (slotsPerDay : Nat)
    (sameDayForb : List (V × V)) (c : V → Nat)
    (hday : ∀ p ∈ sameDayForb, c p.1 / slotsPerDay ≠ c p.2 / slotsPerDay) :
    ∀ p ∈ sameDayForb, c p.1 ≠ c p.2 := by
  intro p hp heq
  apply hday p hp
  rw [heq]

/-- Fixed-Slot Kempe Preservation (F2 + T4 + MPP): swapping along a Kempe component `H`
    disjoint from fixed/preassigned vertices preserves both proper coloring and every
    preassigned slot constraint. -/
theorem kempe_swap_preserves_fixed_and_proper {V : Type u}
    (G : UndirectedGraph V) (c : V → Nat) (a b : Nat)
    (H : V → Prop) [DecidablePred H] (pre : V → Option Nat)
    (hproper : ProperColoring G c)
    (hkempe : IsKempeComponent G c a b H)
    (hpre : ∀ u s, pre u = some s → c u = s)
    (hdisj : ∀ u s, pre u = some s → ¬ H u) :
    ProperColoring G (kempeSwap c a b H) ∧
    (∀ u s, pre u = some s → kempeSwap c a b H u = s) := by
  refine ⟨kempe_swap_preserves_proper G c a b H hproper hkempe, ?_⟩
  intro u s hps
  unfold kempeSwap
  have hnotH : ¬ H u := hdisj u s hps
  simp only [hnotH, ↓reduceIte]
  exact hpre u s hps

/-- A student is affected under MPP dynamic rescheduling iff at least one of their
    enrolled exams changes slot. -/
def isStudentAffected {S : Type u} {V : Type v}
    (enrolled : S → List V) (oldC newC : V → Nat) (s : S) : Prop :=
  ∃ u ∈ enrolled s, newC u ≠ oldC u

/-- MPP Blocked-Slot Monotonicity: any exam whose old slot becomes blocked must move
    to a different slot in every feasible reschedule. -/
theorem blocked_slot_forces_change {V : Type u}
    (blocked : Nat → Prop) (oldC newC : V → Nat) (u : V)
    (hold : blocked (oldC u)) (hnew : ¬ blocked (newC u)) :
    newC u ≠ oldC u := by
  intro heq
  rw [heq] at hnew
  exact hnew hold

/-- MPP Unchanged-Exam Stability: if all exams of student `s` keep their original slots,
    student `s` is strictly unaffected. -/
theorem unchanged_student_unaffected {S : Type u} {V : Type v}
    (enrolled : S → List V) (oldC newC : V → Nat) (s : S)
    (hsame : ∀ u ∈ enrolled s, newC u = oldC u) :
    ¬ isStudentAffected enrolled oldC newC s := by
  rintro ⟨u, hu, hne⟩
  exact hne (hsame u hu)

/-- MPP Perturbation Lower Bound: if `forced` is a duplicate-free subset of students each
    enrolled in at least one blocked-slot exam, then no valid reschedule can affect fewer
    than `forced.length` students. -/
theorem mpp_affected_students_lower_bound {S : Type u} {V : Type v} [DecidableEq S]
    (enrolled : S → List V) (blocked : Nat → Prop)
    (oldC newC : V → Nat)
    (forced affectedList : List S)
    (hnd_forced : forced.Nodup)
    (hforced_has_blocked : ∀ s ∈ forced, ∃ u ∈ enrolled s, blocked (oldC u))
    (hnew_valid : ∀ u : V, ¬ blocked (newC u))
    (haff_complete : ∀ s : S, isStudentAffected enrolled oldC newC s → s ∈ affectedList) :
    forced.length ≤ affectedList.length := by
  apply nodup_subset_length_le forced affectedList hnd_forced
  intro s hs
  rcases hforced_has_blocked s hs with ⟨u, hu, hold⟩
  have hchg : newC u ≠ oldC u := blocked_slot_forces_change blocked oldC newC u hold (hnew_valid u)
  exact haff_complete s ⟨u, hu, hchg⟩

end ExamSched
