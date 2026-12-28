import ExamSched.Kempe
import ExamSched.ColoringBounds
import ExamSched.NetworkFlow
import ExamSched.BipartiteMatching

namespace ExamSched

theorem sumList_mul_left {α : Type u} (c : Nat) (f : α → Nat) (xs : List α) :
    sumList (fun x => c * f x) xs = c * sumList f xs := by
  induction xs with
  | nil => simp [sumList]
  | cons x xs ih =>
    simp only [sumList, ih, Nat.mul_add]

theorem sumList_mul_right {α : Type u} (c : Nat) (f : α → Nat) (xs : List α) :
    sumList (fun x => f x * c) xs = sumList f xs * c := by
  induction xs with
  | nil => simp [sumList]
  | cons x xs ih =>
    simp only [sumList, ih, Nat.add_mul]

/-- An independent set represented as a duplicate-free list with no internal edges. -/
structure IsIndepList {V : Type u} (G : UndirectedGraph V) (I : List V) : Prop where
  nodup : I.Nodup
  non_adj : ∀ {u v : V}, u ∈ I → v ∈ I → ¬ G.adj u v

/-- A weighted independent-set column in the Column Generation master LP (T6). -/
structure WeightedIndep (V : Type u) where
  nodes : List V
  weight : Nat

/-- Indicator function `1_{v ∈ I}` returning `0` or `1`. -/
def inListNat {V : Type u} [DecidableEq V] (I : List V) (v : V) : Nat :=
  if v ∈ I then 1 else 0

/-- Total column weight `W = ∑_i w_i`. -/
def totalWeight {V : Type u} (cols : List (WeightedIndep V)) : Nat :=
  sumList (fun col => col.weight) cols

/-- Exact cleared-denominator fractional coloring of scale `q > 0`
    (corresponds to `χ_f(G) ≤ W / q`, free of floating-point rounding). -/
structure FractionalCover {V : Type u} [DecidableEq V]
    (G : UndirectedGraph V) (verts : List V) (q : Nat)
    (cols : List (WeightedIndep V)) : Prop where
  q_pos : 0 < q
  all_indep : ∀ col ∈ cols, IsIndepList G col.nodes
  covers : ∀ v ∈ verts, q ≤ sumList (fun col => col.weight * inListNat col.nodes v) cols

/-- T6 Main Pricing / Weak Duality Theorem (cleared-denominator form of `∑ y_v / θ ≤ χ_f(G)`):
    if every independent set `I` satisfies `∑_{v ∈ I} y_v ≤ θ`, then every valid fractional
    coloring `(q, cols)` satisfies `q * ∑_v y_v ≤ totalWeight cols * θ`. -/
theorem dual_lower_bound_cleared {V : Type u} [DecidableEq V]
    (G : UndirectedGraph V) (verts : List V) (q θ : Nat)
    (cols : List (WeightedIndep V)) (y : V → Nat)
    (hfrac : FractionalCover G verts q cols)
    (hpricing : ∀ I : List V, IsIndepList G I →
      sumList (fun v => y v * inListNat I v) verts ≤ θ) :
    q * sumList y verts ≤ totalWeight cols * θ := by
  calc
    q * sumList y verts
      = sumList (fun v => y v * q) verts := by
          rw [← sumList_mul_left]
          apply sumList_congr
          intro v _
          exact Nat.mul_comm q (y v)
    _ ≤ sumList (fun v => y v * sumList (fun col => col.weight * inListNat col.nodes v) cols) verts := by
          apply sumList_le
          intro v hv
          exact Nat.mul_le_mul_left (y v) (hfrac.covers v hv)
    _ = sumList (fun v => sumList (fun col => y v * (col.weight * inListNat col.nodes v)) cols) verts := by
          apply sumList_congr
          intro v _
          exact (sumList_mul_left (y v) _ cols).symm
    _ = sumList (fun col => sumList (fun v => y v * (col.weight * inListNat col.nodes v)) verts) cols :=
          sumList_swap _ verts cols
    _ = sumList (fun col => col.weight * sumList (fun v => y v * inListNat col.nodes v) verts) cols := by
          apply sumList_congr
          intro col _
          have hcomm :
              sumList (fun v => y v * (col.weight * inListNat col.nodes v)) verts =
              sumList (fun v => col.weight * (y v * inListNat col.nodes v)) verts :=
            sumList_congr _ _ verts (fun v _ => Nat.mul_left_comm (y v) col.weight (inListNat col.nodes v))
          rw [hcomm, sumList_mul_left]
    _ ≤ sumList (fun col => col.weight * θ) cols := by
          apply sumList_le
          intro col hcol
          exact Nat.mul_le_mul_left col.weight (hpricing col.nodes (hfrac.all_indep col hcol))
    _ = totalWeight cols * θ := sumList_mul_right θ (fun col => col.weight) cols

theorem sum_indicator_subset_eq {V : Type u} [DecidableEq V]
    (K verts : List V) (f : V → Nat)
    (hnd_v : verts.Nodup) (hnd_k : K.Nodup)
    (hsub : ∀ v ∈ K, v ∈ verts) :
    sumList (fun v => (if v ∈ K then 1 else 0) * f v) verts = sumList f K := by
  induction verts generalizing K with
  | nil =>
    cases K with
    | nil => rfl
    | cons u _ =>
      have := hsub u (List.mem_cons.mpr (Or.inl rfl))
      cases this
  | cons x xs ih =>
    have ⟨hnot, htail⟩ := List.nodup_cons.mp hnd_v
    simp only [sumList]
    by_cases hxK : x ∈ K
    · simp only [hxK, ↓reduceIte, Nat.one_mul]
      let K' := removeElem x K
      have hnd_K' : K'.Nodup := nodup_removeElem x K hnd_k
      have hsub' : ∀ v ∈ K', v ∈ xs := by
        intro v hv
        have hvK := mem_of_mem_removeElem x K hv
        have hvne := ne_of_mem_removeElem x K hnd_k hv
        have hvx := hsub v hvK
        exact (List.mem_cons.mp hvx).resolve_left hvne
      have hcongr :
          sumList (fun v => (if v ∈ K then 1 else 0) * f v) xs =
          sumList (fun v => (if v ∈ K' then 1 else 0) * f v) xs := by
        apply sumList_congr
        intro v hv
        have hne : v ≠ x := fun heq => hnot (heq ▸ hv)
        by_cases hvK : v ∈ K
        · have hvK' : v ∈ K' := mem_removeElem_of_ne x K hvK hne
          simp [hvK, hvK']
        · have hvK' : v ∉ K' := fun hm => hvK (mem_of_mem_removeElem x K hm)
          simp [hvK, hvK']
      have hsplitK : sumList f K = f x + sumList f K' := by
        have hrest : ∀ xs' : List V, x ∈ xs' → xs'.Nodup →
            sumList f xs' = f x + sumList f (removeElem x xs') := by
          intro xs' hm hnd'
          induction xs' with
          | nil => cases hm
          | cons a as iha =>
            have ⟨hna, hta⟩ := List.nodup_cons.mp hnd'
            simp only [sumList, removeElem]
            by_cases hax : a = x
            · rw [if_pos hax]; subst hax; rfl
            · rw [if_neg hax]
              have hm' : x ∈ as := (List.mem_cons.mp hm).resolve_left (Ne.symm hax)
              have hi := iha hm' hta
              simp only [sumList]
              omega
        exact hrest K hxK hnd_k
      rw [hcongr, ih K' htail hnd_K' hsub', hsplitK]
    · simp only [hxK, ↓reduceIte, Nat.zero_mul, Nat.zero_add]
      have hsub' : ∀ v ∈ K, v ∈ xs := by
        intro v hv
        have hne : v ≠ x := fun heq => hxK (heq ▸ hv)
        exact (List.mem_cons.mp (hsub v hv)).resolve_left hne
      exact ih K htail hnd_k hsub'

/-- A clique `K` and an independent set `I` share at most 1 vertex. -/
theorem clique_inter_indep_le_one {V : Type u} [DecidableEq V]
    (G : UndirectedGraph V) (K I : List V)
    (hclique : IsClique G K)
    (hindep : IsIndepList G I) :
    sumList (fun v => inListNat I v) K ≤ 1 := by
  have haux : ∀ (L : List V), L.Nodup →
      (∀ {u v : V}, u ∈ L → v ∈ L → u ≠ v → G.adj u v) →
      sumList (fun v => inListNat I v) L ≤ 1 := by
    intro L hnd hpw
    induction L with
    | nil => simp [sumList]
    | cons u us ih =>
      have ⟨hnot, htail⟩ := List.nodup_cons.mp hnd
      simp only [sumList]
      by_cases huI : u ∈ I
      · have hrest : ∀ v ∈ us, inListNat I v = 0 := by
          intro v hv
          have hne : u ≠ v := fun heq => hnot (heq ▸ hv)
          have hadj : G.adj u v :=
            hpw (List.mem_cons.mpr (Or.inl rfl)) (List.mem_cons.mpr (Or.inr hv)) hne
          have hnv : v ∉ I := fun hvI => hindep.non_adj huI hvI hadj
          simp [inListNat, hnv]
        have hzero := sumList_eq_zero (fun v => inListNat I v) us hrest
        simp [inListNat, huI]
        omega
      · have hpw' : ∀ {a b : V}, a ∈ us → b ∈ us → a ≠ b → G.adj a b :=
          fun ha hb hab => hpw (List.mem_cons.mpr (Or.inr ha)) (List.mem_cons.mpr (Or.inr hb)) hab
        have hih := ih htail hpw'
        simp [inListNat, huI]
        omega
  exact haux K hclique.nodup hclique.pairwise_adj

/-- T6 / M7 Left Sandwich Inequality (`ω(G) ≤ χ_f(G)`):
    for any clique `K ⊆ verts` and any fractional cover `(q, cols)`,
    `q * |K| ≤ totalWeight cols`. -/
theorem clique_le_fractional {V : Type u} [DecidableEq V]
    (G : UndirectedGraph V) (verts K : List V) (q : Nat)
    (cols : List (WeightedIndep V))
    (hnd_v : verts.Nodup)
    (hsub : ∀ v ∈ K, v ∈ verts)
    (hclique : IsClique G K)
    (hfrac : FractionalCover G verts q cols) :
    q * K.length ≤ totalWeight cols := by
  let y : V → Nat := fun v => if v ∈ K then 1 else 0
  have hdual := dual_lower_bound_cleared G verts q 1 cols y hfrac ?_
  · have hsum_y : sumList y verts = K.length := by
      have h1 := sum_indicator_subset_eq K verts (fun _ => 1) hnd_v hclique.nodup hsub
      have h2 : sumList y verts = sumList (fun v => (if v ∈ K then 1 else 0) * 1) verts :=
        sumList_congr _ _ verts (fun v _ => by simp [y])
      have h3 : sumList (fun _ : V => 1) K = K.length := by
        have hones : ∀ L : List V, sumList (fun _ : V => 1) L = L.length := by
          intro L
          induction L with
          | nil => rfl
          | cons _ _ ih => simp [sumList, ih]; omega
        exact hones K
      rw [h2, h1, h3]
    rw [hsum_y, Nat.mul_one] at hdual
    exact hdual
  · intro I hI
    have h1 := sum_indicator_subset_eq K verts (fun v => inListNat I v) hnd_v hclique.nodup hsub
    rw [h1]
    exact clique_inter_indep_le_one G K I hclique hI

/-- Build the `k` independent-set columns induced by a proper `k`-coloring. -/
def colorClassCols {V : Type u} (verts : List V) (c : V → Nat) : Nat → List (WeightedIndep V)
  | 0 => []
  | t + 1 =>
    { nodes := verts.filter (fun v => decide (c v = t)), weight := 1 } :: colorClassCols verts c t

theorem colorClassCols_weight {V : Type u} (verts : List V) (c : V → Nat) (k : Nat) :
    totalWeight (colorClassCols verts c k) = k := by
  induction k with
  | zero => rfl
  | succ k ih =>
    simp only [totalWeight, colorClassCols, sumList]
    have hih : sumList (fun col => col.weight) (colorClassCols verts c k) = k := ih
    omega

theorem colorClassCols_indep {V : Type u} (G : UndirectedGraph V)
    (verts : List V) (c : V → Nat) (k : Nat)
    (hnd_v : verts.Nodup) (hproper : ProperColoring G c) :
    ∀ col ∈ colorClassCols verts c k, IsIndepList G col.nodes := by
  induction k with
  | zero =>
    intro _ hm
    cases hm
  | succ k ih =>
    intro col hm
    simp only [colorClassCols] at hm
    rcases List.mem_cons.mp hm with rfl | hm'
    · refine ⟨filter_nodup _ verts hnd_v, ?_⟩
      intro u v hu hv hadj
      have hcu : c u = k := of_decide_eq_true (List.mem_filter.mp hu).2
      have hcv : c v = k := of_decide_eq_true (List.mem_filter.mp hv).2
      exact hproper hadj (hcu.trans hcv.symm)
    · exact ih col hm'

theorem colorClassCols_cover {V : Type u} [DecidableEq V]
    (verts : List V) (c : V → Nat) (k : Nat) (v : V) (hv : v ∈ verts) (hcv : c v < k) :
    1 ≤ sumList (fun col => col.weight * inListNat col.nodes v) (colorClassCols verts c k) := by
  induction k with
  | zero => omega
  | succ k ih =>
    simp only [colorClassCols, sumList]
    by_cases heq : c v = k
    · have hmem : v ∈ verts.filter (fun x => decide (c x = k)) :=
        List.mem_filter.mpr ⟨hv, decide_eq_true heq⟩
      simp [inListNat, hmem]
      omega
    · have hih := ih (by omega)
      omega

/-- T6 / M7 Right Sandwich Inequality (`χ_f(G) ≤ χ(G)`):
    every proper `k`-coloring induces a fractional cover with scale `q = 1`
    and total weight `W = k`. -/
theorem proper_coloring_gives_fractional {V : Type u} [DecidableEq V]
    (G : UndirectedGraph V) (verts : List V) (c : V → Nat) (k : Nat)
    (hnd_v : verts.Nodup) (hk_pos : 0 < k)
    (hkcol : IsKColoring G c k) :
    ∃ cols : List (WeightedIndep V),
      FractionalCover G verts 1 cols ∧ totalWeight cols = k := by
  refine ⟨colorClassCols verts c k, ?_, colorClassCols_weight verts c k⟩
  exact {
    q_pos := Nat.zero_lt_one
    all_indep := colorClassCols_indep G verts c k hnd_v hkcol.1
    covers := fun v hv => colorClassCols_cover verts c k v hv (hkcol.2 v)
  }

/-- T6 Ceiling Lower Bound Certificate (`⌈∑ y_v / θ⌉ ≤ χ(G)`):
    if `(k - 1) * θ < ∑_v y_v`, then no proper coloring can use fewer than `k` colors. -/
theorem ceil_bound_blocks_smaller_k {V : Type u} [DecidableEq V]
    (G : UndirectedGraph V) (verts : List V) (y : V → Nat) (θ k : Nat)
    (hnd_v : verts.Nodup)
    (hpricing : ∀ I : List V, IsIndepList G I →
      sumList (fun v => y v * inListNat I v) verts ≤ θ)
    (hstrict : (k - 1) * θ < sumList y verts) :
    ∀ k' : Nat, 0 < k' → ∀ c' : V → Nat, IsKColoring G c' k' → k ≤ k' := by
  intro k' hk'_pos c' hc'
  rcases proper_coloring_gives_fractional G verts c' k' hnd_v hk'_pos hc' with ⟨cols, hfrac, hw⟩
  have hdual := dual_lower_bound_cleared G verts 1 θ cols y hfrac hpricing
  rw [Nat.one_mul, hw] at hdual
  by_cases hlt : k' < k
  · have hle : k' ≤ k - 1 := by omega
    have hmul : k' * θ ≤ (k - 1) * θ := Nat.mul_le_mul_right θ hle
    omega
  · omega

end ExamSched
