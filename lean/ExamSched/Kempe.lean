namespace ExamSched

/-- Swapping two colors `a` and `b` on a vertex color value is an involution. -/
def swapColor (a b c : Nat) : Nat :=
  if c = a then b else if c = b then a else c

theorem swapColor_involutive (a b c : Nat) : swapColor a b (swapColor a b c) = c := by
  unfold swapColor
  split <;> split <;> simp_all

theorem swapColor_injective (a b x y : Nat)
    (h : swapColor a b x = swapColor a b y) : x = y := by
  have hx := swapColor_involutive a b x
  have hy := swapColor_involutive a b y
  rw [h] at hx
  exact hx.symm.trans hy

theorem swapColor_mem_ab {a b x : Nat} (hx : x = a ∨ x = b) :
    swapColor a b x = a ∨ swapColor a b x = b := by
  unfold swapColor
  rcases hx with rfl | rfl
  · simp
  · split <;> simp

/-- Simple undirected graph over vertex type `V`. -/
structure UndirectedGraph (V : Type u) where
  adj : V → V → Prop
  symm : ∀ {u v : V}, adj u v → adj v u
  loopless : ∀ (v : V), ¬ adj v v

/-- A vertex coloring `c` is proper iff every adjacent pair receives distinct colors. -/
def ProperColoring {V : Type u} (G : UndirectedGraph V) (c : V → Nat) : Prop :=
  ∀ {u v : V}, G.adj u v → c u ≠ c v

/-- A Kempe component `H` for colors `{a, b}` is a vertex subset inside `V_a ∪ V_b`
    closed under adjacency to any vertex colored `a` or `b`. -/
structure IsKempeComponent {V : Type u} (G : UndirectedGraph V) (c : V → Nat)
    (a b : Nat) (H : V → Prop) : Prop where
  in_ab : ∀ {v : V}, H v → c v = a ∨ c v = b
  closed : ∀ {u v : V}, H u → G.adj u v → (c v = a ∨ c v = b) → H v

/-- Kempe-chain swap operator: swaps colors `a` and `b` on vertices in `H`. -/
def kempeSwap {V : Type u} (c : V → Nat) (a b : Nat) (H : V → Prop)
    [DecidablePred H] (v : V) : Nat :=
  if H v then swapColor a b (c v) else c v

/-- Applying the same Kempe-chain swap twice recovers the original coloring. -/
theorem kempe_swap_involutive {V : Type u} (c : V → Nat) (a b : Nat) (H : V → Prop)
    [DecidablePred H] (v : V) :
    kempeSwap (kempeSwap c a b H) a b H v = c v := by
  unfold kempeSwap
  by_cases hv : H v
  · simp [hv, swapColor_involutive]
  · simp [hv]

/-- Main M6 Theorem: Swapping colors along a Kempe component `H` preserves proper coloring. -/
theorem kempe_swap_preserves_proper {V : Type u} (G : UndirectedGraph V)
    (c : V → Nat) (a b : Nat) (H : V → Prop) [DecidablePred H]
    (hproper : ProperColoring G c)
    (hkempe : IsKempeComponent G c a b H) :
    ProperColoring G (kempeSwap c a b H) := by
  intro u v hadj
  unfold kempeSwap
  by_cases hu : H u <;> by_cases hv : H v
  · -- Case 1: Both u and v belong to H.
    simp only [hu, hv, ↓reduceIte]
    intro heq
    exact hproper hadj (swapColor_injective a b (c u) (c v) heq)
  · -- Case 2: u in H, v outside H -> c v cannot be a or b.
    simp only [hu, hv, ↓reduceIte]
    intro heq
    have hsw : swapColor a b (c u) = a ∨ swapColor a b (c u) = b :=
      swapColor_mem_ab (hkempe.in_ab hu)
    rw [heq] at hsw
    exact hv (hkempe.closed hu hadj hsw)
  · -- Case 3: u outside H, v in H -> symmetric via G.symm.
    simp only [hu, hv, ↓reduceIte]
    intro heq
    have hsw : swapColor a b (c v) = a ∨ swapColor a b (c v) = b :=
      swapColor_mem_ab (hkempe.in_ab hv)
    rw [← heq] at hsw
    exact hu (hkempe.closed hv (G.symm hadj) hsw)
  · -- Case 4: Both u and v outside H -> colors unchanged.
    simp only [hu, hv, ↓reduceIte]
    exact hproper hadj

end ExamSched
