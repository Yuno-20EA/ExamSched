import ExamSched.Kempe

namespace ExamSched

/-- Remove the first occurrence of `a` from a list. -/
def removeElem {α : Type u} [DecidableEq α] (a : α) : List α → List α
  | [] => []
  | x :: xs => if x = a then xs else x :: removeElem a xs

theorem mem_of_mem_removeElem {α : Type u} [DecidableEq α] (a : α) (xs : List α)
    {y : α} (hy : y ∈ removeElem a xs) : y ∈ xs := by
  induction xs with
  | nil => simp [removeElem] at hy
  | cons x xs ih =>
    simp only [removeElem] at hy
    by_cases hxa : x = a
    · rw [if_pos hxa] at hy
      exact List.mem_cons.mpr (Or.inr hy)
    · rw [if_neg hxa] at hy
      rcases List.mem_cons.mp hy with rfl | h'
      · exact List.mem_cons.mpr (Or.inl rfl)
      · exact List.mem_cons.mpr (Or.inr (ih h'))

theorem ne_of_mem_removeElem {α : Type u} [DecidableEq α] (a : α) (xs : List α)
    (hnd : xs.Nodup) {y : α} (hy : y ∈ removeElem a xs) : y ≠ a := by
  induction xs with
  | nil => simp [removeElem] at hy
  | cons x xs ih =>
    have ⟨hnot, htail⟩ := List.nodup_cons.mp hnd
    simp only [removeElem] at hy
    by_cases hxa : x = a
    · rw [if_pos hxa] at hy
      subst hxa
      intro heq
      subst heq
      exact hnot hy
    · rw [if_neg hxa] at hy
      rcases List.mem_cons.mp hy with rfl | h'
      · exact hxa
      · exact ih htail h'

theorem nodup_removeElem {α : Type u} [DecidableEq α] (a : α) (xs : List α)
    (hnd : xs.Nodup) : (removeElem a xs).Nodup := by
  induction xs with
  | nil => simp [removeElem]
  | cons x xs ih =>
    have ⟨hnot, htail⟩ := List.nodup_cons.mp hnd
    simp only [removeElem]
    by_cases hxa : x = a
    · rw [if_pos hxa]
      exact htail
    · rw [if_neg hxa]
      exact List.nodup_cons.mpr ⟨fun hm => hnot (mem_of_mem_removeElem a xs hm), ih htail⟩

theorem length_removeElem_of_mem {α : Type u} [DecidableEq α] (a : α) (xs : List α)
    (hm : a ∈ xs) : (removeElem a xs).length + 1 = xs.length := by
  induction xs with
  | nil => cases hm
  | cons x xs ih =>
    simp only [removeElem]
    by_cases hxa : x = a
    · rw [if_pos hxa]
      simp
    · rw [if_neg hxa]
      have hm' : a ∈ xs := (List.mem_cons.mp hm).resolve_left (Ne.symm hxa)
      have hlen := ih hm'
      simp [hlen]

/-- Constructive search deciding whether some element of `xs` maps to `k`. -/
theorem find_eq_dec {α : Type u} (xs : List α) (f : α → Nat) (k : Nat) :
    (∃ x ∈ xs, f x = k) ∨ (∀ x ∈ xs, f x ≠ k) := by
  induction xs with
  | nil => exact Or.inr (fun _ h => nomatch h)
  | cons x xs ih =>
    by_cases hx : f x = k
    · exact Or.inl ⟨x, List.mem_cons.mpr (Or.inl rfl), hx⟩
    · rcases ih with ⟨y, hy, hfy⟩ | hnone
      · exact Or.inl ⟨y, List.mem_cons.mpr (Or.inr hy), hfy⟩
      · refine Or.inr (fun z hz => ?_)
        rcases List.mem_cons.mp hz with rfl | hz'
        · exact hx
        · exact hnone z hz'

/-- Pure Lean 4 Pigeonhole Principle: an injective map from a duplicate-free list
    into `{0, ..., k - 1}` implies `xs.length ≤ k`. -/
theorem pigeonhole_nat {α : Type u} [DecidableEq α] (k : Nat) (xs : List α) (f : α → Nat)
    (hnd : xs.Nodup)
    (hbound : ∀ x ∈ xs, f x < k)
    (hinj : ∀ x ∈ xs, ∀ y ∈ xs, f x = f y → x = y) :
    xs.length ≤ k := by
  induction k generalizing xs with
  | zero =>
    cases xs with
    | nil => simp
    | cons x _ =>
      have := hbound x (List.mem_cons.mpr (Or.inl rfl))
      omega
  | succ k ih =>
    rcases find_eq_dec xs f k with ⟨x0, hx0, hfx0⟩ | hnone
    · let ys := removeElem x0 xs
      have hlen : ys.length + 1 = xs.length := length_removeElem_of_mem x0 xs hx0
      have hnd_y : ys.Nodup := nodup_removeElem x0 xs hnd
      have hbound_y : ∀ y ∈ ys, f y < k := by
        intro y hy
        have hyx : y ∈ xs := mem_of_mem_removeElem x0 xs hy
        have hne : y ≠ x0 := ne_of_mem_removeElem x0 xs hnd hy
        have hlt : f y < k + 1 := hbound y hyx
        have hfn : f y ≠ f x0 := fun heq => hne (hinj y hyx x0 hx0 heq)
        omega
      have hinj_y : ∀ y ∈ ys, ∀ z ∈ ys, f y = f z → y = z := by
        intro y hy z hz heq
        exact hinj y (mem_of_mem_removeElem x0 xs hy) z (mem_of_mem_removeElem x0 xs hz) heq
      have hih : ys.length ≤ k := ih ys hnd_y hbound_y hinj_y
      omega
    · have hbound' : ∀ x ∈ xs, f x < k := by
        intro x hx
        have hlt := hbound x hx
        have hne := hnone x hx
        omega
      have hih : xs.length ≤ k := ih xs hnd hbound' hinj
      omega

/-- A proper `k`-coloring uses only colors strictly smaller than `k`. -/
def IsKColoring {V : Type u} (G : UndirectedGraph V) (c : V → Nat) (k : Nat) : Prop :=
  ProperColoring G c ∧ ∀ v : V, c v < k

/-- A clique `K` is a duplicate-free list whose distinct vertices are pairwise adjacent. -/
structure IsClique {V : Type u} (G : UndirectedGraph V) (K : List V) : Prop where
  nodup : K.Nodup
  pairwise_adj : ∀ {u v : V}, u ∈ K → v ∈ K → u ≠ v → G.adj u v

/-- Any proper coloring is injective on a clique. -/
theorem proper_injective_on_clique {V : Type u} (G : UndirectedGraph V)
    (c : V → Nat) (K : List V)
    (hproper : ProperColoring G c)
    (hclique : IsClique G K) :
    ∀ u ∈ K, ∀ v ∈ K, c u = c v → u = v := by
  intro u hu v hv heq
  by_cases huv : u = v
  · exact huv
  · exact False.elim (hproper (hclique.pairwise_adj hu hv huv) heq)

/-- T1 / M7 Clique Lower Bound: every proper `k`-coloring uses at least `|K|` colors
    for any clique `K`, proving `ω(G) ≤ χ(G)`. -/
theorem clique_le_k_coloring {V : Type u} [DecidableEq V] (G : UndirectedGraph V)
    (c : V → Nat) (k : Nat) (K : List V)
    (hkcol : IsKColoring G c k)
    (hclique : IsClique G K) :
    K.length ≤ k :=
  pigeonhole_nat k K c hclique.nodup
    (fun v _ => hkcol.2 v)
    (proper_injective_on_clique G c K hkcol.1 hclique)

/-- T1 / M4 Optimality Certificate: if a clique `K` has size `k` and there exists a
    proper `k`-coloring, then no proper coloring can use fewer than `k` colors. -/
theorem optimality_certificate {V : Type u} [DecidableEq V] (G : UndirectedGraph V)
    (K : List V) (k : Nat)
    (hclique : IsClique G K)
    (hsize : K.length = k) :
    ∀ k' : Nat, ∀ c' : V → Nat, IsKColoring G c' k' → k ≤ k' := by
  intro k' c' hc'
  have hle := clique_le_k_coloring G c' k' K hc' hclique
  omega

/-- Partial coloring invariant used by greedy algorithms (Welsh-Powell, DSATUR). -/
def PartialProper {V : Type u} (G : UndirectedGraph V)
    (colored : V → Prop) (c : V → Nat) : Prop :=
  ∀ {u v : V}, colored u → colored v → G.adj u v → c u ≠ c v

/-- Assigning vertex `u` any color absent from its colored neighbors preserves
    partial proper coloring (greedy / DSATUR loop invariant). -/
theorem greedy_step_preserves_partial {V : Type u} [DecidableEq V]
    (G : UndirectedGraph V) (colored : V → Prop) (c : V → Nat)
    (u : V) (slot : Nat)
    (hpart : PartialProper G colored c)
    (hfree : ∀ {v : V}, colored v → G.adj u v → c v ≠ slot) :
    PartialProper G (fun x => x = u ∨ colored x) (fun x => if x = u then slot else c x) := by
  intro x y hx hy hadj
  by_cases hxu : x = u <;> by_cases hyu : y = u
  · subst hxu; subst hyu
    exact False.elim (G.loopless x hadj)
  · simp only [hxu, hyu, ↓reduceIte]
    have hcy : colored y := hy.resolve_left hyu
    have hadj' : G.adj u y := hxu ▸ hadj
    exact fun heq => hfree hcy hadj' heq.symm
  · simp only [hxu, hyu, ↓reduceIte]
    have hcx : colored x := hx.resolve_left hxu
    have hadj' : G.adj u x := G.symm (hyu ▸ hadj)
    exact fun heq => hfree hcx hadj' heq
  · simp only [hxu, hyu, ↓reduceIte]
    exact hpart (hx.resolve_left hxu) (hy.resolve_left hyu) hadj

/-- Branch-and-Bound pruning soundness: if a partial coloring already exceeds or equals
    the incumbent upper bound `best`, no extension can produce a strictly better coloring. -/
theorem bnb_prune_sound {V : Type u} (G : UndirectedGraph V)
    (c : V → Nat) (best : Nat) (usedSoFar : Nat)
    (hge : best ≤ usedSoFar)
    (hmono : ∀ k : Nat, IsKColoring G c k → usedSoFar ≤ k) :
    ∀ k : Nat, IsKColoring G c k → best ≤ k := by
  intro k hk
  have := hmono k hk
  omega

end ExamSched
