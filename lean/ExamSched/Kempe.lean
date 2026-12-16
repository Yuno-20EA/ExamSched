namespace ExamSched

/-- Swapping two colors `a` and `b` on a vertex color value is an involution. -/
def swapColor (a b c : Nat) : Nat :=
  if c = a then b else if c = b then a else c

theorem swapColor_involutive (a b c : Nat) : swapColor a b (swapColor a b c) = c := by
  unfold swapColor
  split <;> split <;> simp_all

end ExamSched
