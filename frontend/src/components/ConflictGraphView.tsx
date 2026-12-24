import { useMemo, useState } from 'react'
import { Database, Minus, Network, Plus, RotateCcw } from 'lucide-react'
import type { ConflictGraphNode, ConflictGraphPreview } from '../types/api'

interface Props {
  graph: ConflictGraphPreview | null
  minWeight: number
  onMinWeightChange: (w: number) => void
  onLoadQuickDemo?: () => void
  busy?: boolean
}

const SLOT_PALETTE = [
  'var(--slot-0)',
  'var(--slot-1)',
  'var(--slot-2)',
  'var(--slot-3)',
  'var(--slot-4)',
  'var(--slot-5)',
  'var(--slot-6)',
  'var(--slot-7)',
]

export function ConflictGraphView({
  graph,
  minWeight,
  onMinWeightChange,
  onLoadQuickDemo,
  busy = false,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)

  const layout = useMemo(() => {
    if (!graph || graph.nodes.length === 0) {
      return {
        positions: new Map<string, { x: number; y: number; angle: number; outer: boolean }>(),
        nodeMap: new Map<string, ConflictGraphNode>(),
      }
    }
    const positions = new Map<string, { x: number; y: number; angle: number; outer: boolean }>()
    const nodeMap = new Map<string, ConflictGraphNode>()
    const cx = 360
    const cy = 240
    const n = graph.nodes.length

    const cliqueNodes = graph.nodes.filter((nd) => nd.in_clique)
    const outerNodes = graph.nodes.filter((nd) => !nd.in_clique)

    cliqueNodes.forEach((nd, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, cliqueNodes.length) - Math.PI / 2
      const r = cliqueNodes.length <= 1 ? 0 : n > 28 ? 88 : 74
      positions.set(nd.exam_id, {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
        angle,
        outer: false,
      })
      nodeMap.set(nd.exam_id, nd)
    })

    outerNodes.forEach((nd, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, outerNodes.length) - Math.PI / 2
      // Slight radial staggering prevents 12h/6h label collisions on dense rings
      const stagger = outerNodes.length > 14 ? (idx % 2 === 0 ? 16 : -14) : 0
      const r = (n > 28 ? 186 : 164) + stagger
      positions.set(nd.exam_id, {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
        angle,
        outer: true,
      })
      nodeMap.set(nd.exam_id, nd)
    })

    return { positions, nodeMap }
  }, [graph])

  const selectedNode = selectedId ? layout.nodeMap.get(selectedId) ?? null : null
  const neighborsOfSelected = useMemo(() => {
    const s = new Set<string>()
    if (!graph || !selectedId) return s
    for (const e of graph.edges) {
      if (e.source === selectedId) s.add(e.target)
      else if (e.target === selectedId) s.add(e.source)
    }
    return s
  }, [graph, selectedId])

  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-8 text-center space-y-3">
        <Network className="mx-auto h-7 w-7 text-ink-muted" strokeWidth={1.6} aria-hidden="true" />
        <h2 className="text-base font-semibold text-ink-primary">
          Chưa có bản đồ môn thi trùng lịch
        </h2>
        <p className="mx-auto max-w-xl text-sm text-ink-secondary">
          Khi bạn chọn dữ liệu mẫu hoặc tải lên danh sách đăng ký thi, hệ thống sẽ vẽ sơ đồ các môn
          có chung sinh viên để bạn dễ dàng theo dõi những môn không thể xếp thi cùng giờ.
        </p>
        {onLoadQuickDemo && (
          <div className="pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onLoadQuickDemo}
              className="studio-tile inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Dùng thử ngay với bộ 24 môn</span>
            </button>
          </div>
        )}
      </div>
    )
  }

  const vw = 720 / zoom
  const vh = 480 / zoom
  const vx = (720 - vw) / 2
  const vy = (480 - vh) / 2

  return (
    <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink-primary">
            Bản đồ các môn học có sinh viên thi trùng nhau
          </h2>
          <p className="max-w-2xl text-sm text-ink-secondary">
            Hai môn có đường nối là hai môn có chung sinh viên nên bắt buộc phải tách khác ca thi.
            Nhấp vào một vòng tròn để xem chi tiết hoặc phóng to/thu nhỏ để quan sát rõ mã môn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-canvas px-1.5 py-1 text-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.15).toFixed(2))))}
              aria-label="Thu nhỏ bản đồ"
              className="inline-flex items-center justify-center rounded p-1 text-ink-secondary hover:bg-canvas-elevated hover:text-ink-primary"
            >
              <Minus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <span className="min-w-[44px] text-center font-mono text-[11px] tabular-nums text-ink-primary">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
              aria-label="Phóng to bản đồ"
              className="inline-flex items-center justify-center rounded p-1 text-ink-secondary hover:bg-canvas-elevated hover:text-ink-primary"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            {zoom !== 1 && (
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="ml-1 inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-accent-primary hover:underline whitespace-nowrap"
              >
                <RotateCcw className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Đặt lại</span>
              </button>
            )}
          </div>

          <label className="flex items-center gap-3 rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink-secondary">
            <span className="whitespace-nowrap">Lọc cặp trùng từ</span>
            <input
              type="range"
              min={1}
              max={15}
              value={minWeight}
              onChange={(e) => onMinWeightChange(Number(e.target.value))}
              className="w-24 accent-accent-primary"
            />
            <span className="font-mono font-semibold tabular-nums text-ink-primary whitespace-nowrap">
              {minWeight}+ SV
            </span>
          </label>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-hairline bg-canvas p-3">
          <svg viewBox={`${vx} ${vy} ${vw} ${vh}`} className="h-[360px] w-full select-none">
            {graph.edges.map((e) => {
              const p1 = layout.positions.get(e.source)
              const p2 = layout.positions.get(e.target)
              if (!p1 || !p2) return null
              const isHighlighted =
                selectedId !== null && (e.source === selectedId || e.target === selectedId)
              const bothInClique =
                layout.nodeMap.get(e.source)?.in_clique && layout.nodeMap.get(e.target)?.in_clique
              const stroke = isHighlighted
                ? 'rgb(var(--accent-primary))'
                : bothInClique
                  ? 'rgb(var(--accent-focal))'
                  : 'rgb(var(--hairline-strong))'
              return (
                <line
                  key={`${e.source}-${e.target}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={stroke}
                  strokeWidth={isHighlighted ? 2.1 : bothInClique ? 1.35 : 0.85}
                  strokeOpacity={selectedId && !isHighlighted ? 0.14 : bothInClique ? 0.65 : 0.45}
                />
              )
            })}

            {graph.nodes.map((nd) => {
              const pos = layout.positions.get(nd.exam_id)
              if (!pos) return null
              const isSelected = nd.exam_id === selectedId
              const isNeighbor = neighborsOfSelected.has(nd.exam_id)
              const fill = nd.in_clique
                ? 'rgb(var(--accent-focal))'
                : nd.slot !== null
                  ? SLOT_PALETTE[nd.slot % SLOT_PALETTE.length]
                  : 'rgb(var(--ink-muted))'
              const radius = isSelected ? 11 : nd.in_clique ? 8 : 6.5

              // Place labels radially outward with left/middle/right anchor to prevent collisions
              const cosA = Math.cos(pos.angle)
              const sinA = Math.sin(pos.angle)
              const labelDist = radius + (pos.outer ? 12 : 9)
              const lx = pos.x + labelDist * cosA
              const ly = pos.y + labelDist * sinA + 3
              const anchor: 'start' | 'middle' | 'end' =
                Math.abs(cosA) < 0.25 ? 'middle' : cosA > 0 ? 'start' : 'end'

              const showLabel =
                isSelected || isNeighbor || nd.in_clique || zoom >= 1.2 || graph.nodes.length <= 28

              return (
                <g
                  key={nd.exam_id}
                  onClick={() => setSelectedId(isSelected ? null : nd.exam_id)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={radius}
                    fill={fill}
                    stroke={
                      isSelected || isNeighbor
                        ? 'rgb(var(--accent-primary))'
                        : 'rgb(var(--canvas))'
                    }
                    strokeWidth={isSelected ? 3 : isNeighbor ? 2 : 1.5}
                    opacity={selectedId && !isSelected && !isNeighbor ? 0.3 : 1}
                  />
                  {showLabel && (
                    <text
                      x={lx}
                      y={ly}
                      textAnchor={anchor}
                      fontSize={isSelected ? '11' : '9.5'}
                      paintOrder="stroke"
                      stroke="rgb(var(--canvas))"
                      strokeWidth="3"
                      className="font-mono font-semibold fill-ink-primary"
                    >
                      {nd.course_code}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-hairline bg-canvas p-4 text-xs space-y-4">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-ink-primary">
              Giải thích ký hiệu &amp; Chi tiết
            </h3>
            <div className="space-y-2 text-ink-secondary">
              <div className="flex items-center gap-2">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-accent-focal shrink-0" />
                <span>Nhóm môn bắt buộc phải tách hoàn toàn khác ca</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-accent-primary shrink-0" />
                <span>Môn đã được xếp ca thi (màu đậm/sáng tự đổi theo nền)</span>
              </div>
            </div>
            <hr className="border-hairline" />
            {selectedNode ? (
              <div className="space-y-2 text-xs">
                <div className="font-mono text-sm font-semibold text-ink-primary">
                  {selectedNode.course_code}{' '}
                  <span className="font-normal text-ink-muted">({selectedNode.exam_id})</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-secondary">Số sinh viên dự thi</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {selectedNode.student_count} SV
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-secondary">Số môn trùng sinh viên</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {selectedNode.degree} môn
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-secondary">Ca thi hiện tại</span>
                  <span className="font-mono font-semibold">
                    {selectedNode.slot !== null ? `Ca ${selectedNode.slot + 1}` : 'Chưa xếp'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-secondary">Thuộc nhóm tách ca bắt buộc</span>
                  <span className="font-medium">
                    {selectedNode.in_clique ? 'Có' : 'Không'}
                  </span>
                </div>
              </div>
            ) : (
              <p className="leading-relaxed text-ink-muted">
                Nhấp chuột vào một vòng tròn bên trái để xem số sinh viên dự thi và các môn học đang
                trùng lịch với môn đó.
              </p>
            )}
          </div>

          <div className="border-t border-hairline pt-3 text-xs text-ink-secondary">
            Nhóm tách ca lớn nhất hiện cần ít nhất{' '}
            <strong className="font-mono text-accent-focal tabular-nums">
              {graph.clique_exam_ids.length} ca thi
            </strong>{' '}
            khác nhau.
          </div>
        </div>
      </div>

      <details className="rounded-xl border border-hairline bg-canvas p-4 text-xs text-ink-secondary">
        <summary className="cursor-pointer font-medium text-ink-primary select-none">
          Xem chi tiết kỹ thuật (Đồ thị xung đột G = (M, E) &amp; Clique cực đại ω(G) — R6/R7)
        </summary>
        <div className="mt-3 space-y-1.5 border-t border-hairline pt-3 font-mono">
          <div>
            Hiển thị top {graph.nodes.length} đỉnh bậc cao nhất, số cạnh đang vẽ (w_uv ≥{' '}
            {minWeight}): {graph.edges.length}
          </div>
          <div>
            Cận dưới Clique cực đại ω(G) = {graph.clique_exam_ids.length}:{' '}
            {graph.clique_exam_ids.slice(0, 10).join(', ')}
            {graph.clique_exam_ids.length > 10 ? '…' : ''}
          </div>
        </div>
      </details>
    </div>
  )
}
