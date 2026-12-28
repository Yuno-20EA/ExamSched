import ExamSched.ILPColoring

namespace ExamSched

theorem sumList_congr {α : Type u} (f g : α → Nat) (xs : List α)
    (h : ∀ x ∈ xs, f x = g x) : sumList f xs = sumList g xs := by
  induction xs with
  | nil => rfl
  | cons x xs ih =>
    simp only [sumList]
    have hx := h x (List.mem_cons.mpr (Or.inl rfl))
    have hxs := ih (fun y hy => h y (List.mem_cons.mpr (Or.inr hy)))
    omega

theorem sumList_le {α : Type u} (f g : α → Nat) (xs : List α)
    (h : ∀ x ∈ xs, f x ≤ g x) : sumList f xs ≤ sumList g xs := by
  induction xs with
  | nil => simp [sumList]
  | cons x xs ih =>
    simp only [sumList]
    have hx := h x (List.mem_cons.mpr (Or.inl rfl))
    have hxs := ih (fun y hy => h y (List.mem_cons.mpr (Or.inr hy)))
    omega

theorem sumList_add {α : Type u} (f g : α → Nat) (xs : List α) :
    sumList (fun x => f x + g x) xs = sumList f xs + sumList g xs := by
  induction xs with
  | nil => rfl
  | cons x xs ih =>
    simp only [sumList]
    omega

theorem sumList_split_pred {α : Type u} (P : α → Prop) [DecidablePred P]
    (f : α → Nat) (xs : List α) :
    sumList (fun x => if P x then f x else 0) xs +
    sumList (fun x => if P x then 0 else f x) xs = sumList f xs := by
  induction xs with
  | nil => rfl
  | cons x xs ih =>
    simp only [sumList]
    by_cases hp : P x <;> simp [hp] <;> omega

theorem sumList_swap {α : Type u} {β : Type v}
    (g : α → β → Nat) (xs : List α) (ys : List β) :
    sumList (fun x => sumList (fun y => g x y) ys) xs =
    sumList (fun y => sumList (fun x => g x y) xs) ys := by
  induction xs with
  | nil =>
    simp only [sumList]
    symm
    exact sumList_eq_zero _ ys (fun _ _ => rfl)
  | cons x xs ih =>
    simp only [sumList]
    rw [ih, ← sumList_add]

theorem sumList_indicator {α : Type u} [DecidableEq α]
    (s : α) (f : α → Nat) (xs : List α) (hnd : xs.Nodup) (hs : s ∈ xs) :
    sumList (fun x => if x = s then f x else 0) xs = f s := by
  induction xs with
  | nil => cases hs
  | cons x xs ih =>
    have ⟨hnot, htail⟩ := List.nodup_cons.mp hnd
    simp only [sumList]
    by_cases hxs : x = s
    · rw [if_pos hxs]
      subst hxs
      have hzero : sumList (fun y => if y = x then f y else 0) xs = 0 :=
        sumList_eq_zero _ xs (fun y hy => if_neg (fun heq => hnot (heq ▸ hy)))
      omega
    · rw [if_neg hxs]
      have hs' : s ∈ xs := (List.mem_cons.mp hs).resolve_left (Ne.symm hxs)
      rw [ih htail hs']
      omega

/-- Outgoing flow from vertex `u` across finite vertex list `verts`. -/
def outFlow {V : Type u} (verts : List V) (f : V → V → Nat) (u : V) : Nat :=
  sumList (fun v => f u v) verts

/-- Incoming flow to vertex `u` across finite vertex list `verts`. -/
def inFlow {V : Type u} (verts : List V) (f : V → V → Nat) (u : V) : Nat :=
  sumList (fun v => f v u) verts

/-- Total capacity of forward edges leaving `S`. -/
def cutCap {V : Type u} (verts : List V) (cap : V → V → Nat)
    (S : V → Prop) [DecidablePred S] : Nat :=
  sumList (fun u => if S u then sumList (fun v => if S v then 0 else cap u v) verts else 0) verts

/-- Total flow carried by forward edges leaving `S`. -/
def cutOut {V : Type u} (verts : List V) (f : V → V → Nat)
    (S : V → Prop) [DecidablePred S] : Nat :=
  sumList (fun u => if S u then sumList (fun v => if S v then 0 else f u v) verts else 0) verts

/-- Total flow carried by backward edges entering `S`. -/
def cutIn {V : Type u} (verts : List V) (f : V → V → Nat)
    (S : V → Prop) [DecidablePred S] : Nat :=
  sumList (fun u => if S u then sumList (fun v => if S v then 0 else f v u) verts else 0) verts

/-- Internal flow between pairs of vertices both inside `S`. -/
def cutInternal {V : Type u} (verts : List V) (f : V → V → Nat)
    (S : V → Prop) [DecidablePred S] : Nat :=
  sumList (fun u => if S u then sumList (fun v => if S v then f u v else 0) verts else 0) verts

/-- A feasible `s-t` flow (T2): obeys capacity bounds, has zero incoming flow at `s`,
    and satisfies flow conservation at all internal vertices. -/
structure IsValidFlow {V : Type u} (verts : List V) (cap : V → V → Nat)
    (s t : V) (f : V → V → Nat) : Prop where
  cap_bound : ∀ u ∈ verts, ∀ v ∈ verts, f u v ≤ cap u v
  source_in_zero : inFlow verts f s = 0
  conserve : ∀ u ∈ verts, u ≠ s → u ≠ t → outFlow verts f u = inFlow verts f u

/-- An `s-t` cut contains `s` and excludes `t`. -/
structure IsSTCut {V : Type u} (s t : V) (S : V → Prop) : Prop where
  src_in : S s
  sink_out : ¬ S t

theorem sum_out_eq_internal_add_cutOut {V : Type u} (verts : List V)
    (f : V → V → Nat) (S : V → Prop) [DecidablePred S] :
    sumList (fun u => if S u then outFlow verts f u else 0) verts =
    cutInternal verts f S + cutOut verts f S := by
  unfold cutInternal cutOut outFlow
  rw [← sumList_add]
  apply sumList_congr
  intro u _
  by_cases hu : S u
  · simp only [hu, ↓reduceIte]
    exact (sumList_split_pred S (fun v => f u v) verts).symm
  · simp [hu]

theorem sum_in_eq_internal_add_cutIn {V : Type u} (verts : List V)
    (f : V → V → Nat) (S : V → Prop) [DecidablePred S] :
    sumList (fun u => if S u then inFlow verts f u else 0) verts =
    cutInternal verts f S + cutIn verts f S := by
  have hsplit :
      sumList (fun u => if S u then inFlow verts f u else 0) verts =
      sumList (fun u => if S u then sumList (fun v => if S v then f v u else 0) verts else 0) verts +
      cutIn verts f S := by
    unfold cutIn inFlow
    rw [← sumList_add]
    apply sumList_congr
    intro u _
    by_cases hu : S u
    · simp only [hu, ↓reduceIte]
      exact (sumList_split_pred S (fun v => f v u) verts).symm
    · simp [hu]
  rw [hsplit]
  have hsym :
      sumList (fun u => if S u then sumList (fun v => if S v then f v u else 0) verts else 0) verts =
      cutInternal verts f S := by
    unfold cutInternal
    calc
      sumList (fun u => if S u then sumList (fun v => if S v then f v u else 0) verts else 0) verts
        = sumList (fun u => sumList (fun v => if S u then (if S v then f v u else 0) else 0) verts) verts := by
            apply sumList_congr
            intro u _
            by_cases hu : S u
            · simp [hu]
            · simp only [hu, ↓reduceIte]
              symm
              exact sumList_eq_zero _ verts (fun _ _ => rfl)
      _ = sumList (fun v => sumList (fun u => if S u then (if S v then f v u else 0) else 0) verts) verts :=
            sumList_swap _ verts verts
      _ = sumList (fun v => if S v then sumList (fun u => if S u then f v u else 0) verts else 0) verts := by
            apply sumList_congr
            intro v _
            by_cases hv : S v
            · simp [hv]
            · simp only [hv, ↓reduceIte]
              exact sumList_eq_zero _ verts (fun u _ => by by_cases hu : S u <;> simp [hu])
  rw [hsym]

/-- T2 Flow Conservation Across Any `s-t` Cut (subtraction-free identity):
    `outFlow(s) + cutIn(S) = cutOut(S)`. -/
theorem cut_flow_balance {V : Type u} [DecidableEq V] (verts : List V)
    (cap : V → V → Nat) (s t : V) (f : V → V → Nat)
    (S : V → Prop) [DecidablePred S]
    (hnd : verts.Nodup) (hs_mem : s ∈ verts)
    (hflow : IsValidFlow verts cap s t f)
    (hcut : IsSTCut s t S) :
    outFlow verts f s + cutIn verts f S = cutOut verts f S := by
  have hout := sum_out_eq_internal_add_cutOut verts f S
  have hin := sum_in_eq_internal_add_cutIn verts f S
  have hso :
      sumList (fun u => if S u then outFlow verts f u else 0) verts =
      outFlow verts f s +
      sumList (fun u => if u = s then 0 else (if S u then outFlow verts f u else 0)) verts := by
    have hsp := sumList_split_pred (fun u => u = s)
      (fun u => if S u then outFlow verts f u else 0) verts
    have hind :
        sumList (fun u => if u = s then (if S u then outFlow verts f u else 0) else 0) verts =
        (if S s then outFlow verts f s else 0) :=
      sumList_indicator s (fun u => if S u then outFlow verts f u else 0) verts hnd hs_mem
    simp only [hcut.src_in, ↓reduceIte] at hind
    omega
  have hsi :
      sumList (fun u => if S u then inFlow verts f u else 0) verts =
      sumList (fun u => if u = s then 0 else (if S u then inFlow verts f u else 0)) verts := by
    have hsp := sumList_split_pred (fun u => u = s)
      (fun u => if S u then inFlow verts f u else 0) verts
    have hind' :
        sumList (fun u => if u = s then (if S u then inFlow verts f u else 0) else 0) verts = 0 := by
      rw [sumList_indicator s (fun u => if S u then inFlow verts f u else 0) verts hnd hs_mem]
      simp [hcut.src_in, hflow.source_in_zero]
    omega
  have hrest_eq :
      sumList (fun u => if u = s then 0 else (if S u then outFlow verts f u else 0)) verts =
      sumList (fun u => if u = s then 0 else (if S u then inFlow verts f u else 0)) verts := by
    apply sumList_congr
    intro u hu
    by_cases hus : u = s
    · simp [hus]
    · simp only [hus, ↓reduceIte]
      by_cases hSu : S u
      · simp only [hSu, ↓reduceIte]
        have hut : u ≠ t := fun heq => hcut.sink_out (heq ▸ hSu)
        exact hflow.conserve u hu hus hut
      · simp [hSu]
  omega

/-- T2 Weak Duality: the value of any valid flow never exceeds the capacity of any `s-t` cut. -/
theorem weak_duality {V : Type u} [DecidableEq V] (verts : List V)
    (cap : V → V → Nat) (s t : V) (f : V → V → Nat)
    (S : V → Prop) [DecidablePred S]
    (hnd : verts.Nodup) (hs_mem : s ∈ verts)
    (hflow : IsValidFlow verts cap s t f)
    (hcut : IsSTCut s t S) :
    outFlow verts f s ≤ cutCap verts cap S := by
  have hbal := cut_flow_balance verts cap s t f S hnd hs_mem hflow hcut
  have hle : cutOut verts f S ≤ cutCap verts cap S := by
    unfold cutOut cutCap
    apply sumList_le
    intro u hu
    by_cases hSu : S u
    · simp only [hSu, ↓reduceIte]
      apply sumList_le
      intro v hv
      by_cases hSv : S v
      · simp [hSv]
      · simp only [hSv, ↓reduceIte]
        exact hflow.cap_bound u hu v hv
    · simp [hSu]
  omega

/-- T2 Strong Duality Optimality Certificate (Max-Flow = Min-Cut):
    when a valid flow matches the capacity of an `s-t` cut, `f` is a maximum flow
    and `S` is a minimum cut. -/
theorem max_flow_eq_min_cut_optimal {V : Type u} [DecidableEq V] (verts : List V)
    (cap : V → V → Nat) (s t : V) (f : V → V → Nat)
    (S : V → Prop) [DecidablePred S]
    (hnd : verts.Nodup) (hs_mem : s ∈ verts)
    (hflow : IsValidFlow verts cap s t f)
    (hcut : IsSTCut s t S)
    (heq : outFlow verts f s = cutCap verts cap S) :
    (∀ g : V → V → Nat, IsValidFlow verts cap s t g → outFlow verts g s ≤ outFlow verts f s) ∧
    (∀ (S' : V → Prop) [DecidablePred S'], IsSTCut s t S' → cutCap verts cap S ≤ cutCap verts cap S') := by
  constructor
  · intro g hg
    have hwd := weak_duality verts cap s t g S hnd hs_mem hg hcut
    omega
  · intro S' _ hcut'
    have hwd := weak_duality verts cap s t f S' hnd hs_mem hflow hcut'
    omega

/-- T2 Edmonds-Karp Termination Certificate: if no residual edge crosses from `S` to `V \ S`
    (all forward edges saturated and all backward edges carry zero flow), then `(f, S)` is
    certified optimal (Max-Flow = Min-Cut). -/
theorem residual_cut_is_optimal {V : Type u} [DecidableEq V] (verts : List V)
    (cap : V → V → Nat) (s t : V) (f : V → V → Nat)
    (S : V → Prop) [DecidablePred S]
    (hnd : verts.Nodup) (hs_mem : s ∈ verts)
    (hflow : IsValidFlow verts cap s t f)
    (hcut : IsSTCut s t S)
    (hfwd_sat : ∀ u ∈ verts, ∀ v ∈ verts, S u → ¬ S v → f u v = cap u v)
    (hbwd_zero : ∀ u ∈ verts, ∀ v ∈ verts, S u → ¬ S v → f v u = 0) :
    outFlow verts f s = cutCap verts cap S := by
  have hbal := cut_flow_balance verts cap s t f S hnd hs_mem hflow hcut
  have hout_eq : cutOut verts f S = cutCap verts cap S := by
    unfold cutOut cutCap
    apply sumList_congr
    intro u hu
    by_cases hSu : S u
    · simp only [hSu, ↓reduceIte]
      apply sumList_congr
      intro v hv
      by_cases hSv : S v
      · simp [hSv]
      · simp only [hSv, ↓reduceIte]
        exact hfwd_sat u hu v hv hSu hSv
    · simp [hSu]
  have hin_zero : cutIn verts f S = 0 := by
    unfold cutIn
    apply sumList_eq_zero
    intro u hu
    by_cases hSu : S u
    · simp only [hSu, ↓reduceIte]
      apply sumList_eq_zero
      intro v hv
      by_cases hSv : S v
      · simp [hSv]
      · simp only [hSv, ↓reduceIte]
        exact hbwd_zero u hu v hv hSu hSv
    · simp [hSu]
  omega

/-- F3 / T2 Min-Cut Bottleneck Certificate: whenever any `s-t` cut has capacity strictly below
    `totalDemand`, no valid flow can seat all students in that slot. -/
theorem min_cut_proves_room_shortage {V : Type u} [DecidableEq V] (verts : List V)
    (cap : V → V → Nat) (s t : V) (totalDemand : Nat)
    (S : V → Prop) [DecidablePred S]
    (hnd : verts.Nodup) (hs_mem : s ∈ verts)
    (hcut : IsSTCut s t S)
    (hshort : cutCap verts cap S < totalDemand) :
    ∀ f : V → V → Nat, IsValidFlow verts cap s t f → outFlow verts f s < totalDemand := by
  intro f hf
  have hwd := weak_duality verts cap s t f S hnd hs_mem hf hcut
  omega

end ExamSched
