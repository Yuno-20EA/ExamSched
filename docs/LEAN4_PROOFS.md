# Giải thích ngắn gọn cách chứng minh các thuật toán trong Lean 4

Tài liệu này tóm tắt **bằng lời dễ hiểu** cách nhóm chứng minh tính đúng đắn cho toàn bộ thuật toán trong ExamSched bằng **Lean 4** (từ `T1` đến `T6`, kèm `F6` và `MPP`). Bạn có thể dùng nội dung này để đưa thẳng vào báo cáo học phần hoặc chuẩn bị khi bảo vệ.

---

## 1. Hiểu nhanh: Lean 4 làm gì ở đây?

Hãy hình dung **Lean 4** như một người chấm bài toán cực kỳ khó tính:
- Không cho phép *"dễ thấy rằng…"*, *"ta bỏ qua trường hợp này…"* hay nói miệng.
- Từng bước suy luận nhỏ đều được máy kiểm tra kiểu logic.
- Trong dự án, nhóm giữ **Lean 4 thuần (v4.34.0, không cài thêm Mathlib)** để tránh tải vài GB thư viện ngoài, giúp GitHub Actions kiểm tra rất nhanh và giữ toàn bộ phần chứng minh gọn, dễ đọc.

```text
┌──────────────────────────────────────────────────────────┐
│                 Kempe.lean (nền tảng T4)                 │
│     Định nghĩa đồ thị vô hướng · Phép tô màu hợp lệ      │
└────────────┬─────────────────────────────┬───────────────┘
             │                             │
   ┌─────────┴─────────┐         ┌─────────┴─────────┐
   ▼                   ▼         ▼                   ▼
ColoringBounds     ILPColoring  FractionalBound  ConstraintsMPP
 (T1: Clique,      (T5: ILP,     (T6: Sắc số     (F6 & MPP:
  Chuồng bồ câu)   hoán vị màu)   phân số)        khóa cứng, dời ca)

┌──────────────────────┐         ┌────────────────────────┐
│   NetworkFlow.lean   │         │ BipartiteMatching.lean │
│ (T2: Luồng & Lát cắt)│         │ (T3: Ghép cặp & Hall)  │
└──────────────────────┘         └────────────────────────┘
```

---

## 2. Hai "mẹo" kỹ thuật giúp chứng minh gọn và không bị lỗi

Trước khi đi vào từng thuật toán, có hai cách xử lý nhỏ nhưng rất hiệu quả giúp nhóm viết sạch hoàn toàn bằng Lean 4 thuần:

1. **Đổi phép trừ thành phép cộng (tránh lỗi số âm):** Trên số tự nhiên `Nat`, phép trừ `3 - 5` sẽ bị kẹp về `0`. Vì vậy ở bài toán luồng `T2`, thay vì viết `out - in = cutOut - cutIn`, nhóm chuyển vế thành `out + cutIn = in + cutOut`. Hai cách viết tương đương nhau hoàn toàn nhưng máy chứng minh mượt hơn rất nhiều.
2. **Nhân chéo để khử mẫu số (tránh số thực dấu phẩy động):** Ở bài toán sắc số phân số `T6`, thay vì dùng phân số hoặc số thực để viết $\frac{\sum y_v}{\theta} \le \frac{W}{q}$, nhóm chứng minh trực tiếp dạng nhân chéo $q \cdot \sum y_v \le W \cdot \theta$. Hoàn toàn chính xác, không có sai số làm tròn.

---

## 3. Ý tưởng chứng minh từng thuật toán

### T4 — Đổi màu chuỗi Kempe ([`Kempe.lean`](../lean/ExamSched/Kempe.lean))
- **Cần chắc chắn điều gì?** Đổi chỗ hai màu `a` và `b` trong một chuỗi liên thông `H` thì lịch mới vẫn không có hai môn trùng sinh viên nào rơi cùng ca.
- **Ý tưởng chứng minh:** Lấy bất kỳ cạnh nào nối hai môn `u` và `v`, chỉ có đúng 4 khả năng:
  1. *Cả hai cùng trong `H`:* cùng bị đổi màu bằng phép hoán đổi 1–1 (`a ↔ b`), trước khác nhau thì sau vẫn khác nhau.
  2. *`u` trong `H`, `v` ngoài `H`:* nếu đổi xong mà trùng màu thì màu của `v` phải là `a` hoặc `b`; nhưng như vậy `v` đã phải bị kéo vào `H` rồi — mâu thuẫn.
  3. *`u` ngoài `H`, `v` trong `H`:* ngược lại y hệt trường hợp 2.
  4. *Cả hai cùng ngoài `H`:* không ai bị đổi màu nên đương nhiên vẫn hợp lệ.
- **Kết quả thêm:** Đổi lần nữa trên cùng chuỗi sẽ quay về đúng lịch ban đầu (`kempe_swap_involutive`).

---

### T1 — Xếp ca tham lam, Clique & Nhánh cận ([`ColoringBounds.lean`](../lean/ExamSched/ColoringBounds.lean))
- **Cần chắc chắn điều gì?**
  1. Nếu có `k` môn mà đôi một đều chung sinh viên (Clique `K`), không thể nào xếp vào ít hơn `k` ca.
  2. Khi số ca đang dùng bằng đúng kích thước Clique lớn nhất, lịch đó **chắc chắn là tối ưu**.
  3. Thuật toán tham lam (DSATUR / Welsh–Powell) gán từng môn vẫn giữ lịch hợp lệ, và nhánh cận cắt bỏ nhánh xấu không làm mất đáp án tốt hơn.
- **Ý tưởng chứng minh:**
  - Dùng **nguyên lý Chuồng bồ câu** (`pigeonhole_nat`): quy nạp theo số ca `k`. Nếu có một môn đang chiếm ca cuối cùng `k - 1`, tạm gỡ môn đó ra khỏi nhóm rồi đẩy phần còn lại vào `k - 1` ca; nếu không ai chiếm ca cuối thì cả nhóm đã nằm gọn trong `k - 1` ca.
  - Từ đó suy ra ngay: mỗi lịch hợp lệ phải gán các màu khác nhau cho từng môn trong Clique `K`, nên `|K| ≤ k` (`clique_le_k_coloring`) và không thể tồn tại lịch nào nhỏ hơn `|K|` (`optimality_certificate`).
  - Với bước gán màu tham lam (`greedy_step_preserves_partial`): chỉ cần chọn màu chưa xuất hiện ở các môn kề đã tô thì mọi cạnh cũ vẫn khác màu, cạnh mới nối tới môn vừa tô cũng khác màu.
  - Với cắt nhánh (`bnb_prune_sound`): nếu số màu dùng dở đã lớn hơn hoặc bằng kỷ lục tốt nhất `best`, mọi cách hoàn thiện tiếp theo đều chỉ có thể dùng nhiều màu hơn hoặc bằng `best`.

---

### T2 — Phân phòng & Lát cắt cực tiểu ([`NetworkFlow.lean`](../lean/ExamSched/NetworkFlow.lean))
- **Cần chắc chắn điều gì?**
  1. Không có cách xếp chỗ nào đưa được nhiều sinh viên hơn sức chứa của một lát cắt bất kỳ.
  2. Khi thuật toán Edmonds–Karp dừng (không còn đường tăng trong đồ thị thặng dư), luồng hiện tại đạt cực đại và lát cắt thu được là **Lát cắt cực tiểu (Min-Cut)**.
  3. Nếu sức chứa lát cắt nhỏ hơn tổng sĩ số, chắc chắn bị thiếu phòng.
- **Ý tưởng chứng minh:**
  - Tách tổng luồng của các đỉnh trong `S` thành hai phần: *luồng chạy nội bộ bên trong `S`* và *luồng đi qua biên cắt*. Phần nội bộ tự triệt tiêu khi đổi thứ tự hai tổng (`sumList_swap`). Nhờ bảo toàn luồng ở các đỉnh giữa, ta thu được đẳng thức không dùng phép trừ (`cut_flow_balance`):
    `outFlow(s) + cutIn(S) = cutOut(S)`
  - Vì luồng đi ra luôn bị chặn bởi sức chứa (`cutOut ≤ cutCap`) và `cutIn ≥ 0`, suy ra ngay `outFlow(s) ≤ cutCap(S)` (**Đối ngẫu yếu**, `weak_duality`).
  - Khi hết đường tăng từ nguồn tới đích, mọi cung xuôi đi ra khỏi `S` đều đã đầy (`f = cap`) và mọi cung ngược đi vào `S` đều bằng `0`. Thay vào đẳng thức trên được `outFlow(s) = cutCap(S)` → chứng nhận luồng đạt cực đại và lát cắt đạt cực tiểu (`max_flow_eq_min_cut_optimal`, `residual_cut_is_optimal`).
  - Cuối cùng, nếu có lát cắt nào có `cutCap(S) < totalDemand` thì mọi luồng hợp lệ đều có `outFlow(s) < totalDemand`, chứng minh không thể xếp đủ chỗ (`min_cut_proves_room_shortage`).

---

### T3 — Phân công giám thị & Định lý Hall ([`BipartiteMatching.lean`](../lean/ExamSched/BipartiteMatching.lean))
- **Cần chắc chắn điều gì?**
  1. Không bao giờ xảy ra chuyện giảng viên coi thi chính môn mình dạy (`F4`).
  2. Muốn phân công đủ cho nhóm `S` ca thi thì số giảng viên khả dụng phải `≥ |S|` (chiều cần của Định lý Hall).
  3. Cận dưới cân bằng tải `⌈D / T⌉` là hợp lý.
- **Ý tưởng chứng minh:**
  - **Chống tự coi thi (`zero_self_proctoring`):** Chỉ cần chứng minh ở bước dựng đồ thị hai phía: nếu cạnh `(ca, giảng viên)` đã bị loại bỏ khi giảng viên dạy môn đó, thì mọi phép ghép cặp hợp lệ đều không thể chọn cạnh bị cấm.
  - **Định lý Hall (`hall_necessity`):** Quy nạp theo từng ca thi `u` trong `S`. Nếu `u` được ghép với giảng viên `v`, vì ghép cặp không cho hai ca chung một người, ta gỡ `v` ra khỏi danh sách giảng viên khả dụng `N` rồi áp dụng tiếp cho phần còn lại của `S`. Do số giảng viên giảm đúng 1 theo mỗi ca, suy ra `|S| ≤ |N|`.
  - **Đối ngẫu yếu với phủ đỉnh (`matching_le_vertex_cover`):** Tách tập ca đã ghép `S` thành hai nhóm: nhóm nằm trong tập phủ bên trái `CL` và nhóm còn lại (bắt buộc người ghép cặp của chúng phải nằm trong tập phủ bên phải `CR`). Cộng hai phần được `|S| ≤ |CL| + |CR|`.
  - **Cân bằng tải (`load_balance_lower_bound`):** Cộng số ca được giao của tất cả giảng viên thì ra đúng tổng số ca `D`; nếu ai cũng gác tối đa `B` ca thì tổng đó tối đa là `T · B`, suy ra `D ≤ T · B`.

---

### T5 — Mô hình ILP đối chứng ([`ILPColoring.lean`](../lean/ExamSched/ILPColoring.lean))
- **Cần chắc chắn điều gì?**
  1. Thêm bất đẳng thức Clique (`∑_{v ∈ K} x_{v,t} ≤ 1`) không làm mất bất kỳ nghiệm hợp lệ nào.
  2. Nghiệm nhị phân 0/1 của ILP khi đổi ngược ra lịch thi chắc chắn không có trùng ca.
  3. Đổi tên các ca thi (phá đối xứng) không làm thay đổi tính hợp lệ hay số ca tối thiểu.
- **Ý tưởng chứng minh:**
  - **Lát cắt Clique (`clique_cut_valid`):** Xét một Clique `K` và một ca `t`. Duyệt từng môn trong `K`: nếu gặp môn đầu tiên có `x = 1`, mọi môn còn lại trong `K` đều kề với nó nên buộc phải có `x = 0` (do `x_u + x_v ≤ 1`). Vậy tổng cả nhóm luôn `≤ 1`.
  - **Trích xuất lịch (`ilp_extract_is_kcoloring`):** Vì mỗi môn có tổng biến nhị phân đúng bằng `1`, hàm `findSlot` luôn tìm ra một ca `t < T` có `x v t = 1`. Nếu hai môn kề nhau rơi cùng ca `t` thì tổng của chúng thành `2 > 1`, trái ràng buộc cạnh.
  - **Phá đối xứng (`perm_preserves_kcoloring`, `swap_labels_preserves_kcoloring`):** Áp một phép ánh xạ 1–1 lên nhãn màu (ví dụ đổi chỗ nhãn `a ↔ b` bằng lại `swapColor` từ `Kempe.lean`) thì hai môn trước khác màu sau vẫn khác màu, và số màu vẫn nằm gọn trong `{0, …, k - 1}`.

---

### T6 — Sắc số phân số & Cận dưới sinh cột ([`FractionalBound.lean`](../lean/ExamSched/FractionalBound.lean))
- **Cần chắc chắn điều gì?**
  1. Bất đẳng thức cận dưới từ Column Generation $\frac{\sum y_v}{\theta} \le \chi_f(G)$ là đúng tuyệt đối.
  2. **Định lý kẹp:** $\omega(G) \le \chi_f(G) \le \chi(G)$.
  3. Nếu làm tròn lên $\lceil \sum y_v / \theta \rceil$ lớn hơn `k - 1`, chắc chắn không có lịch nào dưới `k` ca.
- **Ý tưởng chứng minh:**
  - Biểu diễn nghiệm phân số bằng mẫu số chung nguyên `q > 0` và danh sách các tập độc lập kèm trọng số nguyên `w_i` (mỗi đỉnh được phủ tổng trọng số `≥ q`).
  - **Cận dưới đối ngẫu (`dual_lower_bound_cleared`):** Nhân bất đẳng thức phủ của đỉnh `v` với trọng số `y_v`, cộng qua tất cả đỉnh rồi **đảo thứ tự hai tổng**. Bên trong mỗi tập độc lập `I`, tổng `y_v` bị chặn bởi `θ` (từ bài toán con định giá MWIS). Kết quả gọn sạch: $q \cdot \sum y_v \le W \cdot \theta$.
  - **Vế trái $\omega(G) \le \chi_f(G)$ (`clique_le_fractional`):** Đặt `y_v = 1` cho các môn thuộc Clique `K` và `0` ở ngoài. Vì một Clique và một tập độc lập chỉ giao nhau tối đa 1 đỉnh nên chọn được `θ = 1`. Thay thẳng vào bất đẳng thức đối ngẫu là ra `q · |K| ≤ W`.
  - **Vế phải $\chi_f(G) \le \chi(G)$ (`proper_coloring_gives_fractional`):** Từ bất kỳ lịch hợp lệ `k` ca nào, gom các môn cùng ca thành `k` tập độc lập và gán mỗi tập trọng số `1`. Ta được ngay một nghiệm phân số hợp lệ với `q = 1` và `W = k`.
  - **Chặn dưới làm tròn lên (`ceil_bound_blocks_smaller_k`):** Giả sử tồn tại lịch `k' < k` ca, đổi thành nghiệm phân số `(q = 1, W = k')` rồi đối chiếu với giả thiết `(k - 1)·θ < ∑ y_v` là ra mâu thuẫn ngay.

---

### F6 & MPP — Ràng buộc đặc biệt & Dời lịch động ([`ConstraintsMPP.lean`](../lean/ExamSched/ConstraintsMPP.lean))
- **Cần chắc chắn điều gì?**
  1. Hàm đếm vi phạm trả về `0` khi và chỉ khi đồng thời thỏa cả 5 ràng buộc cứng (trùng SV, khóa ca, F6 không thi 2 ca cùng ngày, `AFTER`, `COINCIDENCE`).
  2. Hoán đổi chuỗi Kempe khi né các môn khóa cứng vẫn giữ nguyên cả lịch hợp lệ lẫn các ca đã khóa.
  3. Khi có ca thi bị hủy đột xuất (`MPP`), cận dưới số sinh viên bị ảnh hưởng ít nhất bằng số sinh viên học các môn nằm trong ca bị hủy.
- **Ý tưởng chứng minh:**
  - **Đếm vi phạm bằng 0 (`hard_violations_zero_iff`):** Tổng 5 số tự nhiên bằng `0` khi và chỉ khi từng số đều bằng `0`. Với ràng buộc khóa ca, nhóm viết hàm `preSatisfied` khớp trực tiếp `none` / `some s` để Lean tự kiểm tra được tính quyết định mà không cần dùng tiên đề ngoài.
  - **Cấm trùng ngày F6 (`f6_no_same_day_conflict`):** Nếu thương số `ca / số_ca_mỗi_ngày` của hai môn khác nhau thì đương nhiên số ca của chúng cũng khác nhau.
  - **Kempe né môn khóa (`kempe_swap_preserves_fixed_and_proper`):** Gọi lại thẳng định lý `kempe_swap_preserves_proper` của `Kempe.lean` cho phần lịch hợp lệ; còn với môn bị khóa, vì nó nằm ngoài `H` nên phép hoán đổi bỏ qua không đụng vào.
  - **Cận dưới dời lịch (`mpp_affected_students_lower_bound`):** Bất kỳ môn nào trước nằm ở ca bị hủy, lịch mới hợp lệ đều không được dùng ca đó nữa nên môn đó *bắt buộc phải đổi ca* (`blocked_slot_forces_change`). Do vậy mọi sinh viên đăng ký các môn ấy đều chắc chắn nằm trong danh sách bị ảnh hưởng. Ngược lại, sinh viên nào mọi môn đều giữ nguyên ca cũ thì chắc chắn không bị ảnh hưởng (`unchanged_student_unaffected`).

---

## 4. Tóm tắt kiểm tra hiện tại

| Hạng mục | Trạng thái |
|---|---|
| `Kempe.lean` (T4) | Đã qua `lake build`, **0 `sorry`** |
| 6 file mới (`T1`, `T2`, `T3`, `T5`, `T6`, `F6/MPP`) | Đã quét tĩnh sạch **0 `sorry`, 0 `admit`, 0 `axiom`, 0 `unsafe`, 0 `partial def`** |
| Xác nhận cuối cùng bởi Lean kernel | Chạy `lake build` trong `lean/` trên máy local có Lean 4 v4.34.0 hoặc đẩy lên GitHub để workflow `lean-proofs` kiểm tra tự động |
