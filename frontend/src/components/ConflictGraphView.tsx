import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Database,
  ListChecks,
  Search,
  Users,
} from 'lucide-react'
import type { ConflictGraphNode, ConflictGraphPreview } from '../types/api'

interface Props {
  graph: ConflictGraphPreview | null
  minWeight: number
  onMinWeightChange: (w: number) => void
  onLoadQuickDemo?: () => void
  busy?: boolean
}

type ViewTab = 'by_course' | 'top_pairs'

const WEIGHT_PRESETS = [
  { label: 'Tất cả (1+ SV)', value: 1 },
  { label: 'Từ 5+ SV', value: 5 },
  { label: 'Từ 10+ SV', value: 10 },
]

export function ConflictGraphView({
  graph,
  minWeight,
  onMinWeightChange,
  onLoadQuickDemo,
  busy = false,
}: Props) {
  const [tab, setTab] = useState<ViewTab>('by_course')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const nodeMap = useMemo(() => {
    const map = new Map<string, ConflictGraphNode>()
    if (!graph) return map
    for (const nd of graph.nodes) map.set(nd.exam_id, nd)
    return map
  }, [graph])

  // Build conflict list per course sorted by shared students descending
  const conflictsByCourse = useMemo(() => {
    const map = new Map<string, Array<{ other: ConflictGraphNode; shared: number; sameSlot: boolean }>>()
    if (!graph) return map
    for (const nd of graph.nodes) map.set(nd.exam_id, [])

    for (const e of graph.edges) {
      const a = nodeMap.get(e.source)
      const b = nodeMap.get(e.target)
      if (!a || !b) continue
      const sameSlot = a.slot !== null && b.slot !== null && a.slot === b.slot
      map.get(a.exam_id)?.push({ other: b, shared: e.weight, sameSlot })
      map.get(b.exam_id)?.push({ other: a, shared: e.weight, sameSlot })
    }

    for (const list of map.values()) {
      list.sort((x, y) => {
        if (x.sameSlot !== y.sameSlot) return x.sameSlot ? -1 : 1
        return y.shared - x.shared
      })
    }
    return map
  }, [graph, nodeMap])

  // Ranked flat list of highest-overlap pairs
  const rankedPairs = useMemo(() => {
    if (!graph) return []
    return graph.edges
      .map((e) => {
        const a = nodeMap.get(e.source)
        const b = nodeMap.get(e.target)
        if (!a || !b) return null
        const sameSlot = a.slot !== null && b.slot !== null && a.slot === b.slot
        return { key: `${e.source}-${e.target}`, a, b, shared: e.weight, sameSlot }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((x, y) => {
        if (x.sameSlot !== y.sameSlot) return x.sameSlot ? -1 : 1
        return y.shared - x.shared
      })
  }, [graph, nodeMap])

  const filteredCourses = useMemo(() => {
    if (!graph) return []
    const q = search.trim().toLowerCase()
    const list = [...graph.nodes].sort((a, b) => {
      const ca = conflictsByCourse.get(a.exam_id)?.length ?? 0
      const cb = conflictsByCourse.get(b.exam_id)?.length ?? 0
      if (cb !== ca) return cb - ca
      return a.course_code.localeCompare(b.course_code)
    })
    if (!q) return list
    return list.filter((nd) => nd.course_code.toLowerCase().includes(q))
  }, [graph, search, conflictsByCourse])

  // Keep a valid course selected automatically so the right pane is never empty
  useEffect(() => {
    if (!graph || graph.nodes.length === 0) {
      setSelectedId(null)
      return
    }
    if (!selectedId || !nodeMap.has(selectedId)) {
      const first = filteredCourses[0] ?? graph.nodes[0]
      setSelectedId(first?.exam_id ?? null)
    }
  }, [graph, nodeMap, selectedId, filteredCourses])

  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-8 text-center space-y-3">
        <Users className="mx-auto h-7 w-7 text-ink-muted" strokeWidth={1.6} aria-hidden="true" />
        <h2 className="font-display text-base font-bold text-ink-primary">
          Chưa có dữ liệu các môn chung sinh viên
        </h2>
        <p className="mx-auto max-w-xl text-sm text-ink-secondary">
          Khi bạn tải danh sách đăng ký thi hoặc nạp dữ liệu mẫu, hệ thống sẽ liệt kê rõ những môn
          nào có chung sinh viên để tránh xếp thi trùng ca.
        </p>
        {onLoadQuickDemo && (
          <div className="pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onLoadQuickDemo}
              className="studio-tile inline-flex items-center gap-1.5 rounded-full bg-accent-primary px-4 py-2 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>Dùng thử ngay với bộ 24 môn</span>
            </button>
          </div>
        )}
      </div>
    )
  }

  const selectedNode = selectedId ? nodeMap.get(selectedId) ?? null : null
  const selectedConflicts = selectedId ? conflictsByCourse.get(selectedId) ?? [] : []
  const unresolvedCount = rankedPairs.filter((p) => p.sameSlot).length

  return (
    <section className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/80 p-5 sm:p-6 space-y-5">
      {/* Friendly Header + View Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold tracking-tight text-ink-primary">
            Môn nào cần tách khác ca?
          </h2>
          <p className="max-w-2xl text-xs leading-relaxed text-ink-secondary sm:text-sm">
            Hai môn có chung sinh viên bắt buộc phải xếp khác giờ thi. Chọn một môn bên trái để xem
            ngay danh sách các môn không được thi cùng.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Chọn cách xem môn trùng sinh viên"
          className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas/85 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'by_course'}
            onClick={() => setTab('by_course')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'by_course'
                ? 'bg-ink-primary text-canvas'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <ListChecks className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>Theo từng môn</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'top_pairs'}
            onClick={() => setTab('top_pairs')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'top_pairs'
                ? 'bg-ink-primary text-canvas'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>Cặp trùng nhiều nhất</span>
          </button>
        </div>
      </div>

      {/* 3 Simple Numbers + Filter Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/70 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <span className="text-ink-secondary">
            Tổng số môn:{' '}
            <strong className="font-mono font-bold tabular-nums text-ink-primary">
              {graph.nodes.length}
            </strong>
          </span>
          <span className="text-ink-secondary">
            Cặp chung SV đang hiện:{' '}
            <strong className="font-mono font-bold tabular-nums text-ink-primary">
              {rankedPairs.length}
            </strong>
          </span>
          <span className="text-ink-secondary">
            Cần tối thiểu:{' '}
            <strong className="font-mono font-bold tabular-nums text-accent-primary">
              {graph.clique_exam_ids.length} ca thi
            </strong>
          </span>
          {unresolvedCount > 0 ? (
            <span className="inline-flex items-center gap-1 font-semibold text-accent-focal">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>{unresolvedCount} cặp đang trùng ca</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 font-semibold text-accent-ok">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>Tất cả đã tách khác ca</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {WEIGHT_PRESETS.map((preset) => {
            const active = minWeight === preset.value
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => onMinWeightChange(preset.value)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'border-accent-primary bg-accent-primary/15 text-accent-primary'
                    : 'border-hairline-strong bg-canvas-soft/60 text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {preset.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* VIEW 1: By Course (Left selectable list -> Right clear conflict list) */}
      {tab === 'by_course' && (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left: Searchable course list */}
          <div className="flex flex-col rounded-xl border border-hairline bg-canvas/75 p-3 lg:col-span-5">
            <div className="relative mb-2.5">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã môn (ví dụ: CS101)..."
                aria-label="Tìm mã môn học"
                className="h-9 w-full rounded-lg border border-hairline-strong bg-canvas-soft pl-8 pr-3 text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
              />
            </div>

            <div className="max-h-[320px] space-y-1 overflow-y-auto pr-1">
              {filteredCourses.length === 0 ? (
                <p className="py-8 text-center text-xs text-ink-muted">
                  Không tìm thấy môn phù hợp.
                </p>
              ) : (
                filteredCourses.map((nd) => {
                  const list = conflictsByCourse.get(nd.exam_id) ?? []
                  const hasSameSlot = list.some((item) => item.sameSlot)
                  const active = nd.exam_id === selectedId
                  return (
                    <button
                      key={nd.exam_id}
                      type="button"
                      onClick={() => setSelectedId(nd.exam_id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-accent-primary bg-accent-primary/12 text-ink-primary'
                          : 'border-transparent hover:bg-canvas-elevated/55 text-ink-primary'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold">{nd.course_code}</span>
                          <span className="text-[11px] text-ink-muted">
                            {nd.slot !== null ? `Ca ${nd.slot + 1}` : 'Chưa xếp'}
                          </span>
                        </div>
                        <p className="text-[11px] text-ink-secondary">{nd.student_count} thí sinh</p>
                      </div>

                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                          hasSameSlot
                            ? 'bg-accent-focal/15 text-accent-focal'
                            : list.length === 0
                              ? 'bg-hairline/70 text-ink-muted'
                              : 'bg-accent-ok/12 text-accent-ok'
                        }`}
                      >
                        {list.length === 0 ? 'Không trùng' : `${list.length} môn`}
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          </div>

          {/* Right: Selected course details + conflicting courses */}
          <div className="rounded-xl border border-hairline bg-canvas/75 p-4 lg:col-span-7 flex flex-col gap-4">
            {selectedNode ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3.5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-lg font-bold text-ink-primary">
                        {selectedNode.course_code}
                      </span>
                      <span className="rounded-full border border-hairline-strong bg-canvas-soft px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
                        {selectedNode.slot !== null ? `Đang xếp Ca ${selectedNode.slot + 1}` : 'Chưa xếp ca'}
                      </span>
                    </div>
                    <p className="text-xs text-ink-secondary">
                      Có <strong className="text-ink-primary">{selectedNode.student_count}</strong>{' '}
                      sinh viên dự thi · Chung sinh viên với{' '}
                      <strong className="text-ink-primary">{selectedConflicts.length}</strong> môn
                      (theo mức lọc từ {minWeight}+ SV).
                    </p>
                  </div>
                </div>

                {selectedConflicts.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
                    <CheckCircle2 className="h-6 w-6 text-accent-ok" strokeWidth={1.8} aria-hidden="true" />
                    <p className="text-sm font-semibold text-ink-primary">
                      Không có môn nào trùng từ {minWeight}+ SV trở lên
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {minWeight > 1
                        ? 'Bạn có thể bấm "Tất cả (1+ SV)" ở trên để kiểm tra mọi cặp trùng nhỏ hơn.'
                        : 'Môn này có thể xếp chung ca với các môn còn lại.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                    {selectedConflicts.map(({ other, shared, sameSlot }) => (
                      <div
                        key={other.exam_id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-canvas-soft/75 px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setSelectedId(other.exam_id)}
                            className="font-mono text-sm font-bold text-ink-primary hover:text-accent-primary hover:underline"
                          >
                            {other.course_code}
                          </button>
                          <span className="text-ink-secondary">
                            {other.slot !== null ? `Ca ${other.slot + 1}` : 'Chưa xếp'}
                          </span>
                          <span className="font-semibold tabular-nums text-accent-primary">
                            {shared} SV chung
                          </span>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${
                            sameSlot ? 'text-accent-focal' : 'text-accent-ok'
                          }`}
                        >
                          {sameSlot ? (
                            <>
                              <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                              <span>Đang trùng ca</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                              <span>Đã tách khác ca</span>
                            </>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center py-10 text-xs text-ink-muted">
                Chọn một môn bên trái để xem danh sách môn trùng sinh viên.
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: Ranked Top Pairs (flat, scannable list) */}
      {tab === 'top_pairs' && (
        <div className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline bg-canvas/75">
          {rankedPairs.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-ink-secondary">
              Không có cặp môn nào trùng từ <strong>{minWeight}+ SV</strong> trở lên. Hãy chọn{' '}
              <strong>Tất cả (1+ SV)</strong> để xem đầy đủ.
            </div>
          ) : (
            rankedPairs.slice(0, 12).map((pair) => (
              <div
                key={pair.key}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-sm font-bold text-ink-primary">
                    {pair.a.course_code}
                  </span>
                  <span className="text-[11px] text-ink-muted">
                    ({pair.a.slot !== null ? `Ca ${pair.a.slot + 1}` : 'Chưa xếp'})
                  </span>
                  <ArrowLeftRight className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.8} aria-hidden="true" />
                  <span className="font-mono text-sm font-bold text-ink-primary">
                    {pair.b.course_code}
                  </span>
                  <span className="text-[11px] text-ink-muted">
                    ({pair.b.slot !== null ? `Ca ${pair.b.slot + 1}` : 'Chưa xếp'})
                  </span>
                </div>

                <div className="flex items-center gap-4">
                  <span className="font-semibold tabular-nums text-accent-primary whitespace-nowrap">
                    {pair.shared} SV chung
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${
                      pair.sameSlot ? 'text-accent-focal' : 'text-accent-ok'
                    }`}
                  >
                    {pair.sameSlot ? (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                        <span>Trùng ca</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                        <span>An toàn</span>
                      </>
                    )}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  )
}
