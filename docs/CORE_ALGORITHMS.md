# Các thuật toán chính (nhóm tự viết)

Trang này tóm tắt nhanh các thuật toán trong `core/` kèm đoạn code quan trọng. Nhóm tự cài đặt toàn bộ phần lõi — không dùng thư viện giải sẵn (`NetworkX`, `OR-Tools`, `HiGHS`, `PuLP`, `SymPy`, `scikit-learn`) ngoài thư mục đối chứng `core/exact/` và kiểm thử `tests/oracle/`.

![Quy trình xử lý dữ liệu và thuật toán](./diagrams/02-algorithm-pipeline.svg)

---

## 1. Xếp ca không trùng — DSATUR
- **File:** [`core/coloring/greedy.py`](../core/coloring/greedy.py#L75-L108)
- **Ý tưởng:** Môn nào đang bị "chặn" nhiều ca nhất thì xếp trước để dễ tìm ca trống; hỗ trợ khóa cứng một số môn trước.
- **Độ phức tạp:** $O(|V|^2 + |E|)$.

```python
def dsatur(
    graph: ConflictGraph,
    preassigned: dict[int, int] | None = None,
) -> list[int]:
    """DSATUR coloring with preassignment constraint propagation (T1, F2)."""
    colors = validate_preassigned(graph, preassigned)
    n = graph.num_vertices
    neighbor_colors: list[set[int]] = [set() for _ in range(n)]
    uncolored_deg: list[int] = [graph.degree(v) for v in range(n)]
    uncolored: set[int] = {v for v in range(n) if colors[v] == -1}

    # Đưa các môn đã khóa ca vào tập màu bị chặn của các môn kề nó.
    for u in range(n):
        cu = colors[u]
        if cu != -1:
            for nb in graph.adj[u]:
                if colors[nb] == -1:
                    neighbor_colors[nb].add(cu)
                    uncolored_deg[nb] -= 1

    while uncolored:
        chosen = max(
            uncolored,
            key=lambda v: (len(neighbor_colors[v]), uncolored_deg[v], -v),
        )
        slot = _smallest_available_slot(neighbor_colors[chosen])
        colors[chosen] = slot
        uncolored.remove(chosen)
        for nb in graph.adj[chosen]:
            if nb in uncolored:
                neighbor_colors[nb].add(slot)
                uncolored_deg[nb] -= 1

    return colors
```

---

## 2. Tìm số ca tối thiểu bắt buộc — Bron–Kerbosch
- **File:** [`core/coloring/clique.py`](../core/coloring/clique.py#L45-L105)
- **Ý tưởng:** Tìm nhóm môn lớn nhất mà đôi một đều chung sinh viên (clique $\omega(G)$). Nếu có $k$ môn như vậy thì chắc chắn phải dùng ít nhất $k$ ca. Dùng bitmask và chọn đỉnh trục Tomita để cắt nhánh nhanh hơn.

```python
# Chọn đỉnh u trong (P | X) nối với nhiều đỉnh trong P nhất làm trục cắt nhánh.
px = p_mask | x_mask
pivot_adj = 0
best_deg = -1
tmp = px
while tmp:
    lsb = tmp & -tmp
    u = lsb.bit_length() - 1
    deg = (p_mask & adj_masks[u]).bit_count()
    if deg > best_deg:
        best_deg = deg
        pivot_adj = adj_masks[u]
        if best_deg == p_mask.bit_count():
            break
    tmp ^= lsb
```

---

## 3. Giảm thi sát giờ — Chuỗi Kempe & tính điểm phạt nhanh
- **File:** [`core/metaheuristic/kempe.py`](../core/metaheuristic/kempe.py#L44-L105)
- **Ý tưởng:** Đổi chỗ 2 màu trên một chuỗi môn liên thông để **không bao giờ sinh trùng ca mới**, rồi chỉ tính lại phần điểm phạt bị thay đổi thay vì quét cả đồ thị ($O(|H|\cdot\deg_{\max})$).
- **Tăng tốc:** Bản Numba + CSR trong [`core/fast_ext/csr_sa.py`](../core/fast_ext/csr_sa.py) nhanh hơn **20,96×** trên dữ liệu lớn (`6.972,10 ms` → `332,58 ms` trung vị).

```python
def compute_delta_penalty(
    graph: ConflictGraph,
    colors: Sequence[int],
    chain: Sequence[int],
    color_a: int,
    color_b: int,
) -> float:
    """Chỉ tính độ chênh điểm phạt quanh các môn nằm trong chuỗi Kempe."""
    if not chain or color_a == color_b:
        return 0.0
    chain_set = set(chain)
    delta_sum = 0
    for u in chain:
        old_cu = colors[u]
        new_cu = color_b if old_cu == color_a else color_a
        for v, w in graph.adj[u].items():
            if v in chain_set:
                continue
            cv = colors[v]
            old_pen = toronto_weight_penalty(abs(old_cu - cv))
            new_pen = toronto_weight_penalty(abs(new_cu - cv))
            delta_sum += w * (new_pen - old_pen)
    return delta_sum / max(1, graph.total_students)
```

---

## 4. Chia phòng & chỉ chỗ thiếu ghế — Edmonds–Karp
- **File:** [`core/network_flow/edmonds_karp.py`](../core/network_flow/edmonds_karp.py#L47-L110)
- **Ý tưởng:** Đưa sinh viên từ môn thi vào các phòng còn chỗ bằng đường tăng ngắn nhất (BFS). Khi hết đường tăng mà vẫn còn sinh viên chưa có ghế, phần `reachable` còn lại chính là **Lát cắt cực tiểu (Min-Cut)** chỉ ra nhóm môn/phòng bị nghẽn.
- **Độ phức tạp:** $O(|V||E|^2)$. Kiểm tra 50 mạng ngẫu nhiên khớp 100% với `NetworkX`.

```python
while True:
    parent_node = [-1] * n
    parent_edge: list[FlowEdge | None] = [None] * n
    parent_node[source] = source
    queue: deque[int] = deque([source])

    while queue and parent_node[sink] == -1:
        u = queue.popleft()
        for edge in self.adj[u]:
            if parent_node[edge.to] == -1 and edge.cap - edge.flow > 0:
                parent_node[edge.to] = u
                parent_edge[edge.to] = edge
                queue.append(edge.to)
                if edge.to == sink:
                    break

    if parent_node[sink] == -1:
        break
    # Tăng luồng dọc theo đường vừa tìm...

# BFS lần cuối từ nguồn để tách nhóm môn/phòng bị thiếu ghế (Min-Cut).
reachable: set[int] = {source}
q: deque[int] = deque([source])
while q:
    u = q.popleft()
    for edge in self.adj[u]:
        if edge.to not in reachable and edge.cap - edge.flow > 0:
            reachable.add(edge.to)
            q.append(edge.to)
return total_flow, reachable
```

---

## 5. Phân công giám thị — Hopcroft–Karp
- **File:** [`core/matching/hopcroft_karp.py`](../core/matching/hopcroft_karp.py#L11-L71)
- **Ý tưởng:** Ghép cặp giữa ca thi và giảng viên không bận, độ phức tạp $O(|E|\sqrt{|V|})$. Khi cần chia đều số buổi gác, [`core/matching/circulation.py`](../core/matching/circulation.py) quy về bài toán luồng có cận dưới và tìm kiếm nhị phân.

```python
while _bfs():
    for u in range(num_left):
        if pair_u[u] == -1:
            _dfs(u)
return {u: v for u, v in enumerate(pair_u) if v != -1}
```

---

## 6. Kiểm chứng hình thức bằng Lean 4 thuần (T1–T6, F6/MPP)
- **Thư mục:** [`lean/ExamSched/`](../lean/ExamSched/) (gom import tại [`lean/ExamSched.lean`](../lean/ExamSched.lean), giữ nguyên **Lean 4 v4.34.0 thuần**, không thêm Mathlib).
- **Giải thích dễ hiểu cách chứng minh:** xem [`docs/LEAN4_PROOFS.md`](./LEAN4_PROOFS.md).
- **Ý nghĩa:** Mọi mệnh đề dùng để bảo vệ tính đúng đắn, cận dưới và chứng nhận tối ưu đều được viết thành định lý Lean 4 để CI GitHub (`lean-proofs`) kiểm tra tự động qua `lake build` và quét **0 `sorry`**.

| Cụm | File Lean 4 | Các định lý chính |
|---|---|---|
| **T1** (DSATUR, Clique, B&B) | [`ColoringBounds.lean`](../lean/ExamSched/ColoringBounds.lean) | Nguyên lý Chuồng bồ câu (`pigeonhole_nat`), cận dưới Clique (`clique_le_k_coloring`), chứng nhận tối ưu (`optimality_certificate`), bất biến tô màu tham lam (`greedy_step_preserves_partial`), cắt nhánh an toàn (`bnb_prune_sound`) |
| **T2** (Edmonds–Karp) | [`NetworkFlow.lean`](../lean/ExamSched/NetworkFlow.lean) | Bảo toàn luồng qua lát cắt (`cut_flow_balance`), đối ngẫu yếu (`weak_duality`), chứng nhận Max-Flow = Min-Cut (`max_flow_eq_min_cut_optimal`), điều kiện dừng đồ thị thặng dư (`residual_cut_is_optimal`), chứng minh thiếu phòng (`min_cut_proves_room_shortage`) |
| **T3** (Hopcroft–Karp, Hall) | [`BipartiteMatching.lean`](../lean/ExamSched/BipartiteMatching.lean) | Triệt tiêu tự coi thi F4 (`zero_self_proctoring`), chiều cần Định lý Hall (`hall_necessity`), đối ngẫu yếu ghép cặp–phủ đỉnh (`matching_le_vertex_cover`), tăng lực lượng đường tăng (`augmenting_path_increases_cardinality`), cận cân bằng tải (`load_balance_lower_bound`) |
| **T4** (Chuỗi Kempe) | [`Kempe.lean`](../lean/ExamSched/Kempe.lean) | Tính đối hợp (`kempe_swap_involutive`) và bảo toàn lịch hợp lệ (`kempe_swap_preserves_proper`) |
| **T5** (Đối chứng ILP) | [`ILPColoring.lean`](../lean/ExamSched/ILPColoring.lean) | Tính hợp lệ của bất đẳng thức Clique (`clique_cut_valid`), trích xuất lịch hợp lệ từ nghiệm ILP (`ilp_extract_is_kcoloring`), bảo toàn qua hoán vị màu phá đối xứng (`perm_preserves_kcoloring`, `swap_labels_preserves_kcoloring`) |
| **T6** (Sắc số phân số) | [`FractionalBound.lean`](../lean/ExamSched/FractionalBound.lean) | Cận dưới đối ngẫu dạng khử mẫu `q·∑y ≤ W·θ` (`dual_lower_bound_cleared`), định lý kẹp `ω(G) ≤ χf(G) ≤ χ(G)` (`clique_le_fractional`, `proper_coloring_gives_fractional`), chặn dưới làm tròn lên (`ceil_bound_blocks_smaller_k`) |
| **F6 / MPP** (Ràng buộc & dời lịch) | [`ConstraintsMPP.lean`](../lean/ExamSched/ConstraintsMPP.lean) | Tương đương 0 vi phạm 5 nhóm ràng buộc cứng (`hard_violations_zero_iff`), cấm trùng ngày F6 (`f6_no_same_day_conflict`), Kempe bảo toàn ca khóa (`kempe_swap_preserves_fixed_and_proper`), cận dưới số SV bị ảnh hưởng (`mpp_affected_students_lower_bound`), tính ổn định cục bộ (`unchanged_student_unaffected`) |

```lean
theorem kempe_swap_preserves_proper {V : Type u} (G : UndirectedGraph V)
    (c : V → Nat) (a b : Nat) (H : V → Prop) [DecidablePred H]
    (hproper : ProperColoring G c)
    (hkempe : IsKempeComponent G c a b H) :
    ProperColoring G (kempeSwap c a b H) := by
  intro u v hadj
  unfold kempeSwap
  by_cases hu : H u <;> by_cases hv : H v
  · simp only [hu, hv, ↓reduceIte]
    intro heq
    exact hproper hadj (swapColor_injective a b (c u) (c v) heq)
  · simp only [hu, hv, ↓reduceIte]
    intro heq
    have hsw : swapColor a b (c u) = a ∨ swapColor a b (c u) = b :=
      swapColor_mem_ab (hkempe.in_ab hu)
    rw [heq] at hsw
    exact hv (hkempe.closed hu hadj hsw)
  · simp only [hu, hv, ↓reduceIte]
    intro heq
    have hsw : swapColor a b (c v) = a ∨ swapColor a b (c v) = b :=
      swapColor_mem_ab (hkempe.in_ab hv)
    rw [← heq] at hsw
    exact hu (hkempe.closed hv (G.symm hadj) hsw)
  · simp only [hu, hv, ↓reduceIte]
    exact hproper hadj
```

> Lưu ý: `Kempe.lean` đã qua `lake build` trước đó. Sáu file mới (`ColoringBounds`, `NetworkFlow`, `BipartiteMatching`, `ILPColoring`, `FractionalBound`, `ConstraintsMPP`) đã được quét tĩnh sạch **0 `sorry`**, cần chạy `lake build` trên máy local có Lean 4 v4.34.0 hoặc qua GitHub Actions (`lean-proofs`) để xác nhận biên dịch cuối cùng.

---

## 7. Các file đối chứng & mở rộng
- [`core/exact/ilp_coloring.py`](../core/exact/ilp_coloring.py) — Chạy đối chứng bằng OR-Tools / HiGHS.
- [`core/exact/column_generation.py`](../core/exact/column_generation.py) — Tính cận dưới sắc số phân số $\chi_f(G)$.
- [`core/exact/lovasz_theta.py`](../core/exact/lovasz_theta.py) — Thử nghiệm cận dưới Lovász Theta $\vartheta(\overline{G})$.
- [`core/metaheuristic/mpp.py`](../core/metaheuristic/mpp.py) — Xếp lại lịch khi có ca thi/phòng thi bị hủy đột xuất, cố gắng ít SV đổi giờ nhất.
