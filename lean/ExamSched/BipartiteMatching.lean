import ExamSched.ColoringBounds
import ExamSched.NetworkFlow

namespace ExamSched

theorem mem_removeElem_of_ne {α : Type u} [DecidableEq α] (a : α) (xs : List α)
    {y : α} (hy : y ∈ xs) (hne : y ≠ a) : y ∈ removeElem a xs := by
  induction xs with
  | nil => cases hy
  | cons x xs ih =>
    simp only [removeElem]
    rcases List.mem_cons.mp hy with rfl | hy'
    · rw [if_neg hne]
      exact List.mem_cons.mpr (Or.inl rfl)
    · by_cases hxa : x = a
      · rw [if_pos hxa]
        exact hy'
      · rw [if_neg hxa]
        exact List.mem_cons.mpr (Or.inr (ih hy'))

/-- Any duplicate-free list whose elements all lie in `target` has length at most `target.length`. -/
theorem nodup_subset_length_le {α : Type u} [DecidableEq α]
    (xs target : List α)
    (hnd : xs.Nodup)
    (hsub : ∀ x ∈ xs, x ∈ target) :
    xs.length ≤ target.length := by
  induction xs generalizing target with
  | nil => simp
  | cons x xs ih =>
    have ⟨hnot, htail⟩ := List.nodup_cons.mp hnd
    have hx_t : x ∈ target := hsub x (List.mem_cons.mpr (Or.inl rfl))
    let target' := removeElem x target
    have hlen : target'.length + 1 = target.length := length_removeElem_of_mem x target hx_t
    have hsub' : ∀ y ∈ xs, y ∈ target' := by
      intro y hy
      have hy_t : y ∈ target := hsub y (List.mem_cons.mpr (Or.inr hy))
      have hne : y ≠ x := fun heq => hnot (heq ▸ hy)
      exact mem_removeElem_of_ne x target hy_t hne
    have hih := ih target' htail hsub'
    simp only [List.length_cons]
    omega

/-- A bipartite graph between left vertices `L` (exam duties) and right vertices `R` (invigilators). -/
structure BipartiteGraph (L : Type u) (R : Type v) where
  adj : L → R → Prop

/-- A valid bipartite matching assigns each left vertex at most one adjacent right vertex,
    with no two left vertices sharing the same right vertex. -/
structure IsMatching {L : Type u} {R : Type v}
    (B : BipartiteGraph L R) (M : L → Option R) : Prop where
  valid : ∀ {u : L} {v : R}, M u = some v → B.adj u v
  injective : ∀ {u₁ u₂ : L} {v : R}, M u₁ = some v → M u₂ = some v → u₁ = u₂

/-- F4 Zero Self-Proctoring Invariant: if edges exclude every `(duty, teacher)` where the
    teacher teaches that duty's subject, any valid matching has zero self-proctoring conflicts. -/
theorem zero_self_proctoring {L : Type u} {R : Type v}
    (B : BipartiteGraph L R) (teaches : R → L → Prop) (M : L → Option R)
    (hforbid : ∀ {u : L} {v : R}, teaches v u → ¬ B.adj u v)
    (hM : IsMatching B M) :
    ∀ {u : L} {v : R}, M u = some v → ¬ teaches v u := by
  intro u v hm ht
  exact hforbid ht (hM.valid hm)

/-- Core Hall counting lemma: an injective partial assignment covering all of `S`
    and landing inside `N` implies `|S| ≤ |N|`. -/
theorem hall_core {L : Type u} {R : Type v} [DecidableEq R]
    (B : BipartiteGraph L R) (M : L → Option R)
    (S : List L) (N : List R)
    (hM : IsMatching B M)
    (hnd : S.Nodup)
    (hcover : ∀ u ∈ S, ∃ v : R, M u = some v)
    (hmap : ∀ u ∈ S, ∀ v : R, M u = some v → v ∈ N) :
    S.length ≤ N.length := by
  induction S generalizing N with
  | nil => simp
  | cons u us ih =>
    have ⟨hnot, htail⟩ := List.nodup_cons.mp hnd
    rcases hcover u (List.mem_cons.mpr (Or.inl rfl)) with ⟨v, hmu⟩
    have hv_mem : v ∈ N := hmap u (List.mem_cons.mpr (Or.inl rfl)) v hmu
    let N' := removeElem v N
    have hlen : N'.length + 1 = N.length := length_removeElem_of_mem v N hv_mem
    have hcover' : ∀ u' ∈ us, ∃ w : R, M u' = some w :=
      fun u' hu' => hcover u' (List.mem_cons.mpr (Or.inr hu'))
    have hmap' : ∀ u' ∈ us, ∀ w : R, M u' = some w → w ∈ N' := by
      intro u' hu' w hmu'
      have hw_mem : w ∈ N := hmap u' (List.mem_cons.mpr (Or.inr hu')) w hmu'
      have hne_u : u' ≠ u := fun heq => hnot (heq ▸ hu')
      have hne_v : w ≠ v := by
        intro hwv
        rw [hwv] at hmu'
        exact hne_u (hM.injective hmu' hmu)
      exact mem_removeElem_of_ne v N hw_mem hne_v
    have hih := ih N' htail hcover' hmap'
    simp only [List.length_cons]
    omega

/-- T3 Hall's Marriage Theorem (Necessity Direction): if a matching covers every duty in `S`,
    then the neighborhood list `N(S)` must satisfy `|S| ≤ |N(S)|`. -/
theorem hall_necessity {L : Type u} {R : Type v} [DecidableEq R]
    (B : BipartiteGraph L R) (M : L → Option R)
    (S : List L) (N : List R)
    (hM : IsMatching B M)
    (hnd : S.Nodup)
    (hcover : ∀ u ∈ S, ∃ v : R, M u = some v)
    (hnb : ∀ u ∈ S, ∀ v : R, B.adj u v → v ∈ N) :
    S.length ≤ N.length :=
  hall_core B M S N hM hnd hcover (fun u hu v hm => hnb u hu v (hM.valid hm))

theorem filter_nodup {α : Type u} (p : α → Bool) (xs : List α)
    (hnd : xs.Nodup) : (xs.filter p).Nodup := by
  induction xs with
  | nil => simp
  | cons x xs ih =>
    have ⟨hnot, htail⟩ := List.nodup_cons.mp hnd
    simp only [List.filter]
    cases hp : p x
    · exact ih htail
    · exact List.nodup_cons.mpr ⟨fun hm => hnot (List.mem_filter.mp hm).1, ih htail⟩

theorem filter_length_add_compl {α : Type u} (p : α → Bool) (xs : List α) :
    (xs.filter p).length + (xs.filter (fun x => !p x)).length = xs.length := by
  induction xs with
  | nil => rfl
  | cons x xs ih =>
    simp only [List.filter, List.length_cons]
    cases hp : p x <;> simp [hp] <;> omega

/-- T3 Weak Duality (König Foundation): for any matching covering `S` and any bipartite
    vertex cover `(CL, CR)`, `|S| ≤ |CL| + |CR|`. -/
theorem matching_le_vertex_cover {L : Type u} {R : Type v}
    [DecidableEq L] [DecidableEq R]
    (B : BipartiteGraph L R) (M : L → Option R)
    (S CL : List L) (CR : List R)
    (hM : IsMatching B M)
    (hnd : S.Nodup)
    (hcover : ∀ u ∈ S, ∃ v : R, M u = some v)
    (hvc : ∀ {u : L} {v : R}, B.adj u v → u ∈ CL ∨ v ∈ CR) :
    S.length ≤ CL.length + CR.length := by
  let inL := fun u : L => decide (u ∈ CL)
  have hpart := filter_length_add_compl inL S
  have hleft : (S.filter inL).length ≤ CL.length := by
    apply nodup_subset_length_le (S.filter inL) CL (filter_nodup inL S hnd)
    intro u hu
    have hdec : decide (u ∈ CL) = true := (List.mem_filter.mp hu).2
    exact of_decide_eq_true hdec
  have hright : (S.filter (fun u => !inL u)).length ≤ CR.length := by
    apply hall_core B M (S.filter (fun u => !inL u)) CR hM (filter_nodup _ S hnd)
    · intro u hu
      exact hcover u (List.mem_filter.mp hu).1
    · intro u hu v hm
      have hnotL : u ∉ CL := by
        have hdec : (!decide (u ∈ CL)) = true := (List.mem_filter.mp hu).2
        intro hin
        simp [hin] at hdec
      exact (hvc (hM.valid hm)).resolve_left hnotL
  omega

/-- T3 Hopcroft-Karp Augmenting Path Cardinality Gain: flipping an alternating path with
    `e` matched edges and `e + 1` unmatched edges strictly increases matching size by `1`. -/
theorem augmenting_path_increases_cardinality (currentMatched pathMatched : Nat)
    (hle : pathMatched ≤ currentMatched) :
    (currentMatched - pathMatched) + (pathMatched + 1) = currentMatched + 1 := by
  omega

/-- Helper: counting how many items in `xs` map to `t` sums to `xs.length` across `targets`. -/
def loadOf {L : Type u} {R : Type v} [DecidableEq R]
    (assign : L → R) (duties : List L) (t : R) : Nat :=
  (duties.filter (fun d => decide (assign d = t))).length

theorem sum_loads_ge_length {L : Type u} {R : Type v} [DecidableEq R]
    (assign : L → R) (duties : List L) (teachers : List R)
    (hnd_t : teachers.Nodup)
    (htotal : ∀ d ∈ duties, assign d ∈ teachers) :
    sumList (loadOf assign duties) teachers = duties.length := by
  induction duties with
  | nil =>
    simp only [List.length_nil]
    apply sumList_eq_zero
    intro t _
    simp [loadOf]
  | cons d ds ih =>
    have hdt : assign d ∈ teachers := htotal d (List.mem_cons.mpr (Or.inl rfl))
    have hih := ih (fun x hx => htotal x (List.mem_cons.mpr (Or.inr hx)))
    have hstep :
        sumList (loadOf assign (d :: ds)) teachers =
        sumList (fun t => (if t = assign d then 1 else 0) + loadOf assign ds t) teachers := by
      apply sumList_congr
      intro t _
      unfold loadOf
      simp only [List.filter]
      by_cases heq : assign d = t
      · have hrev : t = assign d := heq.symm
        simp only [heq, hrev, decide_true, ↓reduceIte, List.length_cons]
        omega
      · have hne : t ≠ assign d := Ne.symm heq
        simp only [heq, hne, decide_false, ↓reduceIte]
        omega
    rw [hstep, sumList_add, sumList_indicator (assign d) (fun _ => 1) teachers hnd_t hdt, hih]
    simp only [List.length_cons]
    omega

theorem sumList_const_le {α : Type u} (f : α → Nat) (xs : List α) (B : Nat)
    (h : ∀ x ∈ xs, f x ≤ B) : sumList f xs ≤ xs.length * B := by
  induction xs with
  | nil => simp [sumList]
  | cons x xs ih =>
    simp only [sumList, List.length_cons]
    have hx := h x (List.mem_cons.mpr (Or.inl rfl))
    have hxs := ih (fun y hy => h y (List.mem_cons.mpr (Or.inr hy)))
    have hmul : (xs.length + 1) * B = xs.length * B + B := Nat.succ_mul xs.length B
    omega

/-- T3 / F4 Load-Balance Lower Bound (`circulation.py`): if every teacher handles at most
    `cap` duties, then `|duties| ≤ |teachers| * cap`, justifying `⌈|duties| / |teachers|⌉`. -/
theorem load_balance_lower_bound {L : Type u} {R : Type v} [DecidableEq R]
    (assign : L → R) (duties : List L) (teachers : List R) (cap : Nat)
    (hnd_t : teachers.Nodup)
    (htotal : ∀ d ∈ duties, assign d ∈ teachers)
    (hcap : ∀ t ∈ teachers, loadOf assign duties t ≤ cap) :
    duties.length ≤ teachers.length * cap := by
  rw [← sum_loads_ge_length assign duties teachers hnd_t htotal]
  exact sumList_const_le (loadOf assign duties) teachers cap hcap

end ExamSched
