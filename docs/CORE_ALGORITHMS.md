# Core Algorithms — Verified Code Excerpts (T1–T6, M6, R1)

Tài liệu này trích xuất trực tiếp các đoạn mã lõi **tự cài đặt 100%** (tuân thủ **R1**: không dùng `NetworkX`, `OR-Tools`, `HiGHS`, `SymPy`, `PuLP`, `scikit-learn` bên ngoài `core/exact/` và `tests/oracle/`).

---

## 1. T1 — DSATUR (Tô màu theo độ bão hòa + Lan truyền F2)
- **Tệp:** [`core/coloring/greedy.py`](../core/coloring/greedy.py#L75-L108)
- **Độ phức tạp:** $O(|V|^2 + |E|)$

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

    # Propagate preassigned slots into uncolored neighbors' saturation sets.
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

## 2. T1 / M7 — Bron–Kerbosch có Pivot (Cận dưới Clique $\omega(G)$)
- **Tệp:** [`core/coloring/clique.py`](../core/coloring/clique.py#L45-L105)
- **Ý tưởng:** Sử dụng bitmask 64/arbitrary-precision int của Python và chọn trục Tomita ($u \in P \cup X$ cực đại hóa $|P \cap N(u)|$) để tìm clique cực đại $\omega(G) \le \chi(G)$.

```python
# Tomita pivot selection: choose u in P | X maximizing |P & N(u)|.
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

## 3. T4 — Chuỗi Kempe & Đánh giá gia tăng $\Delta\Pi$ cục bộ
- **Tệp:** [`core/metaheuristic/kempe.py`](../core/metaheuristic/kempe.py#L44-L105)
- **Độ phức tạp:** $O(|H| \cdot \deg_{\max})$ thay vì $O(|E|)$ khi tính lại toàn bộ hàm phạt.
- **Tăng tốc R8:** Kernel Numba `@njit` + CSR tại [`core/fast_ext/csr_sa.py`](../core/fast_ext/csr_sa.py) đạt **20,96× speedup** (`6.972,10 ms` → `332,58 ms` median, 30 lượt trên 2.419 môn / 30.032 SV).

```python
def compute_delta_penalty(
    graph: ConflictGraph,
    colors: Sequence[int],
    chain: Sequence[int],
    color_a: int,
    color_b: int,
) -> float:
    """Compute incremental Delta Pi in O(|H| * deg_max) without scanning full graph."""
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

## 4. T2 — Edmonds–Karp Max-Flow & Trích xuất Lát cắt cực tiểu (Min-Cut $S^*$)
- **Tệp:** [`core/network_flow/edmonds_karp.py`](../core/network_flow/edmonds_karp.py#L47-L110)
- **Độ phức tạp:** $O(|V||E|^2)$
- **Kiểm chứng:** 0 sai số trên 50 mạng ngẫu nhiên so với `NetworkX`; `mutmut` đạt **281 killed + 8 timeout / 344 (84,0%)**.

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
    # Find bottleneck & augment along shortest augmenting path...

# BFS on final residual graph G_{f*} from source to extract Min-Cut S*.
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

## 5. T3 — Hopcroft–Karp Bipartite Matching
- **Tệp:** [`core/matching/hopcroft_karp.py`](../core/matching/hopcroft_karp.py#L11-L71)
- **Độ phức tạp:** $O(|E|\sqrt{|V|})$
- **Mở rộng cân bằng tải F4:** [`core/matching/circulation.py`](../core/matching/circulation.py) quy bài toán Luồng có cận dưới `[min_shifts, max_shifts]` về Edmonds–Karp tự cài đặt + tìm kiếm nhị phân ép cân bằng tải.

```python
while _bfs():
    for u in range(num_left):
        if pair_u[u] == -1:
            _dfs(u)
return {u: v for u, v in enumerate(pair_u) if v != -1}
```

---

## 6. M6 — Chứng minh hình thức Lean 4 (0 `sorry`)
- **Tệp:** [`lean/ExamSched/Kempe.lean`](../lean/ExamSched/Kempe.lean#L56-L85)
- **Kiểm tra:** `cd lean && lake build` → **Build completed successfully (4 jobs), 0 `sorry`**.

```lean
/-- Main M6 Theorem: Swapping colors along a Kempe component `H` preserves proper coloring. -/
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

## 7. Các mô-đun đối chứng & mở rộng khác
- **T5 (ILP đối chứng):** [`core/exact/ilp_coloring.py`](../core/exact/ilp_coloring.py) — OR-Tools CP-SAT / HiGHS với bất đẳng thức clique & phá đối xứng.
- **T6 (Sắc số phân số $\chi_f(G)$):** [`core/exact/column_generation.py`](../core/exact/column_generation.py) — Sinh cột Mehrotra–Trick (RMP + MWIS B&B).
- **Mở rộng 1 (Hàm Theta Lovász $\vartheta(\overline{G})$):** [`core/exact/lovasz_theta.py`](../core/exact/lovasz_theta.py) — LogSumExp + Adam kiểm chứng Định lý Kẹp Sandwich.
- **Mở rộng 2 (MPP Dynamic Rescheduling):** [`core/metaheuristic/mpp.py`](../core/metaheuristic/mpp.py) — Tối thiểu hóa số sinh viên bị đổi lịch khi gián đoạn ca/phòng.
