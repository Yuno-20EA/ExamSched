import ExamSched.Kempe
import ExamSched.ColoringBounds

namespace ExamSched

/-- Sum of `f t` for `t ∈ {0, ..., n - 1}`. -/
def sumRange (f : Nat → Nat) : Nat → Nat
  | 0 => 0
  | n + 1 => sumRange f n + f n

/-- Sum of `f x` over all elements of a list. -/
def sumList {α : Type u} (f : α → Nat) : List α → Nat
  | [] => 0
  | x :: xs => f x + sumList f xs

theorem sumRange_eq_zero (f : Nat → Nat) (n : Nat)
    (h : sumRange f n = 0) : ∀ t : Nat, t < n → f t = 0 := by
  induction n with
  | zero =>
    intro _ ht
    omega
  | succ n ih =>
    intro t ht
    simp only [sumRange] at h
    have h1 : sumRange f n = 0 := by omega
    have h2 : f n = 0 := by omega
    by_cases htn : t = n
    · subst htn; exact h2
    · exact ih h1 t (by omega)

theorem sumRange_eq_one_exists (f : Nat → Nat) (n : Nat)
    (hbin : ∀ t : Nat, f t = 0 ∨ f t = 1)
    (hsum : sumRange f n = 1) :
    ∃ t : Nat, t < n ∧ f t = 1 ∧ ∀ t' : Nat, t' < n → f t' = 1 → t' = t := by
  induction n with
  | zero =>
    simp [sumRange] at hsum
  | succ n ih =>
    simp only [sumRange] at hsum
    rcases hbin n with h0 | h1
    · have hsum' : sumRange f n = 1 := by omega
      rcases ih hsum' with ⟨t, ht, hft, huniq⟩
      refine ⟨t, by omega, hft, ?_⟩
      intro t' ht' hft'
      by_cases htn : t' = n
      · subst htn; omega
      · exact huniq t' (by omega) hft'
    · have hsum' : sumRange f n = 0 := by omega
      have hzero := sumRange_eq_zero f n hsum'
      refine ⟨n, by omega, h1, ?_⟩
      intro t' ht' hft'
      by_cases htn : t' = n
      · exact htn
      · have := hzero t' (by omega)
        omega

theorem sumList_eq_zero {α : Type u} (f : α → Nat) (xs : List α)
    (h : ∀ x ∈ xs, f x = 0) : sumList f xs = 0 := by
  induction xs with
  | nil => rfl
  | cons x xs ih =>
    simp only [sumList]
    have hx : f x = 0 := h x (List.mem_cons.mpr (Or.inl rfl))
    have hxs : sumList f xs = 0 := ih (fun y hy => h y (List.mem_cons.mpr (Or.inr hy)))
    omega

/-- Feasible solution to the ILP graph coloring model (T5) with `T` available slots. -/
structure IsFeasibleILP {V : Type u} (G : UndirectedGraph V)
    (T : Nat) (x : V → Nat → Nat) : Prop where
  is_binary : ∀ (v : V) (t : Nat), x v t = 0 ∨ x v t = 1
  one_slot : ∀ (v : V), sumRange (x v) T = 1
  no_edge_conflict : ∀ {u v : V}, G.adj u v → ∀ (t : Nat), t < T → x u t + x v t ≤ 1

/-- T5 Clique Cut Validity: adding `∑_{v ∈ K} x_{v,t} ≤ 1` for any clique `K`
    never cuts off any feasible ILP solution. -/
theorem clique_cut_valid {V : Type u} (G : UndirectedGraph V)
    (T : Nat) (x : V → Nat → Nat) (K : List V) (t : Nat)
    (hfeas : IsFeasibleILP G T x)
    (ht : t < T)
    (hclique : IsClique G K) :
    sumList (fun v => x v t) K ≤ 1 := by
  have haux : ∀ (L : List V), L.Nodup →
      (∀ {a b : V}, a ∈ L → b ∈ L → a ≠ b → G.adj a b) →
      sumList (fun v => x v t) L ≤ 1 := by
    intro L hnd hpw
    induction L with
    | nil => simp [sumList]
    | cons u us ih =>
      have ⟨hnot, htail⟩ := List.nodup_cons.mp hnd
      simp only [sumList]
      rcases hfeas.is_binary u t with hu0 | hu1
      · have hpw_tail : ∀ {a b : V}, a ∈ us → b ∈ us → a ≠ b → G.adj a b :=
          fun ha hb hab => hpw (List.mem_cons.mpr (Or.inr ha)) (List.mem_cons.mpr (Or.inr hb)) hab
        have hih := ih htail hpw_tail
        omega
      · have hrest : ∀ v ∈ us, x v t = 0 := by
          intro v hv
          have hne : u ≠ v := fun heq => hnot (heq ▸ hv)
          have hadj : G.adj u v :=
            hpw (List.mem_cons.mpr (Or.inl rfl)) (List.mem_cons.mpr (Or.inr hv)) hne
          have hle := hfeas.no_edge_conflict hadj t ht
          rcases hfeas.is_binary v t with hv0 | hv1
          · exact hv0
          · omega
        have hzero := sumList_eq_zero (fun v => x v t) us hrest
        omega
  exact haux K hclique.nodup hclique.pairwise_adj

/-- Constructive slot extractor scanning `{0, ..., n - 1}` for an assigned slot. -/
def findSlot (f : Nat → Nat) : Nat → Nat
  | 0 => 0
  | n + 1 => if f n = 1 then n else findSlot f n

theorem findSlot_spec (f : Nat → Nat) (n : Nat)
    (hex : ∃ t : Nat, t < n ∧ f t = 1) :
    findSlot f n < n ∧ f (findSlot f n) = 1 := by
  induction n with
  | zero =>
    rcases hex with ⟨_, ht, _⟩
    omega
  | succ n ih =>
    simp only [findSlot]
    by_cases hn : f n = 1
    · rw [if_pos hn]
      exact ⟨by omega, hn⟩
    · rw [if_neg hn]
      have hex' : ∃ t : Nat, t < n ∧ f t = 1 := by
        rcases hex with ⟨t, ht, hft⟩
        by_cases htn : t = n
        · subst htn; exact False.elim (hn hft)
        · exact ⟨t, by omega, hft⟩
      rcases ih hex' with ⟨hlt, hval⟩
      exact ⟨by omega, hval⟩

/-- T5 Soundness: extracting the unique slot assigned by a feasible ILP solution yields
    a valid proper `T`-coloring. -/
theorem ilp_extract_is_kcoloring {V : Type u} (G : UndirectedGraph V)
    (T : Nat) (x : V → Nat → Nat)
    (hfeas : IsFeasibleILP G T x) :
    IsKColoring G (fun v => findSlot (x v) T) T := by
  have hspec : ∀ v : V, findSlot (x v) T < T ∧ x v (findSlot (x v) T) = 1 := by
    intro v
    rcases sumRange_eq_one_exists (x v) T (hfeas.is_binary v) (hfeas.one_slot v) with
      ⟨t, ht, hxt, _⟩
    exact findSlot_spec (x v) T ⟨t, ht, hxt⟩
  refine ⟨?_, fun v => (hspec v).1⟩
  intro u v hadj heq
  have hu := (hspec u).2
  have hv := (hspec v).2
  have hlt := (hspec u).1
  rw [← heq] at hv
  have hle := hfeas.no_edge_conflict hadj (findSlot (x u) T) hlt
  omega

/-- T5 Symmetry Breaking foundation: any injective color relabeling mapping
    `{0, ..., k - 1}` into itself preserves proper `k`-colorability. -/
theorem perm_preserves_kcoloring {V : Type u} (G : UndirectedGraph V)
    (c : V → Nat) (π : Nat → Nat) (k : Nat)
    (hkcol : IsKColoring G c k)
    (hmaps : ∀ t : Nat, t < k → π t < k)
    (hinj : ∀ t₁ t₂ : Nat, t₁ < k → t₂ < k → π t₁ = π t₂ → t₁ = t₂) :
    IsKColoring G (fun v => π (c v)) k := by
  refine ⟨?_, fun v => hmaps (c v) (hkcol.2 v)⟩
  intro u v hadj heq
  exact hkcol.1 hadj (hinj (c u) (c v) (hkcol.2 u) (hkcol.2 v) heq)

/-- Swapping two slot labels `a, b < k` preserves proper `k`-colorability, proving
    equivalence of slot-order permutations in symmetry breaking. -/
theorem swap_labels_preserves_kcoloring {V : Type u} (G : UndirectedGraph V)
    (c : V → Nat) (a b k : Nat)
    (hkcol : IsKColoring G c k)
    (ha : a < k) (hb : b < k) :
    IsKColoring G (fun v => swapColor a b (c v)) k := by
  refine perm_preserves_kcoloring G c (swapColor a b) k hkcol ?_ ?_
  · intro t ht
    unfold swapColor
    split
    · exact hb
    · split
      · exact ha
      · exact ht
  · intro t₁ t₂ _ _ heq
    exact swapColor_injective a b t₁ t₂ heq

end ExamSched
