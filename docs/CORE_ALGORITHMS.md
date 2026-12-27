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

## 6. Chứng minh đổi màu chuỗi Kempe — Lean 4
- **File:** [`lean/ExamSched/Kempe.lean`](../lean/ExamSched/Kempe.lean#L56-L85)
- **Ý nghĩa:** Máy tính tự kiểm tra lại rằng đổi hai màu `a` và `b` trong một thành phần Kempe `H` thì lịch mới vẫn không có hai môn kề nhau nào trùng giờ. Biên dịch sạch bằng `lake build`, **0 `sorry`**.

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

---

## 7. Các file đối chứng & mở rộng
- [`core/exact/ilp_coloring.py`](../core/exact/ilp_coloring.py) — Chạy đối chứng bằng OR-Tools / HiGHS.
- [`core/exact/column_generation.py`](../core/exact/column_generation.py) — Tính cận dưới sắc số phân số $\chi_f(G)$.
- [`core/exact/lovasz_theta.py`](../core/exact/lovasz_theta.py) — Thử nghiệm cận dưới Lovász Theta $\vartheta(\overline{G})$.
- [`core/metaheuristic/mpp.py`](../core/metaheuristic/mpp.py) — Xếp lại lịch khi có ca thi/phòng thi bị hủy đột xuất, cố gắng ít SV đổi giờ nhất.
