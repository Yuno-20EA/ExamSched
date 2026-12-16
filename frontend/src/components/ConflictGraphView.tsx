import { useMemo, useState } from 'react'
import type { ConflictGraphNode, ConflictGraphPreview } from '../types/api'

interface Props {
  graph: ConflictGraphPreview | null
  minWeight: number
  onMinWeightChange: (w: number) => void
}

const SLOT_PALETTE = [
  '#0070f3',
  '#16a34a',
  '#d97706',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#4f46e5',
  '#059669',
]

export function ConflictGraphView({ graph, minWeight, onMinWeightChange }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const layout = useMemo(() => {
    if (!graph || graph.nodes.length === 0) {
      return { positions: new Map<string, { x: number; y: number }>(), nodeMap: new Map<string, ConflictGraphNode>() }
    }
    const positions = new Map<string, { x: number; y: number }>()
    const nodeMap = new Map<string, ConflictGraphNode>()
    const cx = 300
    const cy = 200
    const n = graph.nodes.length

    // Place clique nodes on an inner ring for immediate visual focus, remaining on outer ring.
    const cliqueNodes = graph.nodes.filter((nd) => nd.in_clique)
    const outerNodes = graph.nodes.filter((nd) => !nd.in_clique)

    cliqueNodes.forEach((nd, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, cliqueNodes.length) - Math.PI / 2
      const r = cliqueNodes.length <= 1 ? 0 : 72
      positions.set(nd.exam_id, { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) })
      nodeMap.set(nd.exam_id, nd)
    })

    outerNodes.forEach((nd, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, outerNodes.length) - Math.PI / 2
      const r = n > 28 ? 168 : 148
      positions.set(nd.exam_id, { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) })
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
      <div className="rounded-lg border border-hairline bg-canvas-soft p-6 text-xs text-ink-muted">
        Chưa có dữ liệu đồ thị xung đột. Tải tệp hoặc chọn dữ liệu Demo ở thanh trên để trực quan hóa{' '}
        <span className="font-mono">G = (M, E)</span>.
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-hairline bg-canvas-soft p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold">
            Trực quan hóa Đồ thị Xung đột <span className="font-mono">G = (M, E)</span>
          </h2>
          <p className="text-xs text-ink-secondary">
            Hiển thị {graph.nodes.length} đỉnh bậc cao nhất · Clique cực đại ω(G) ={' '}
            <span className="font-mono font-semibold text-accent-focal">
              {graph.clique_exam_ids.length}
            </span>{' '}
            ({graph.clique_exam_ids.slice(0, 6).join(', ')}
            {graph.clique_exam_ids.length > 6 ? '…' : ''})
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-ink-secondary">
          <span>Ngưỡng trọng số w_uv ≥</span>
          <input
            type="range"
            min={1}
            max={15}
            value={minWeight}
            onChange={(e) => onMinWeightChange(Number(e.target.value))}
            className="w-28 accent-accent-primary"
          />
          <span className="w-6 font-mono font-semibold tabular-nums text-ink-primary">{minWeight}</span>
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded border border-hairline bg-canvas p-2">
          <svg viewBox="0 0 600 400" className="h-80 w-full select-none">
            {graph.edges.map((e) => {
              const p1 = layout.positions.get(e.source)
              const p2 = layout.positions.get(e.target)
              if (!p1 || !p2) return null
              const isHighlighted =
                selectedId !== null && (e.source === selectedId || e.target === selectedId)
              const bothInClique =
                layout.nodeMap.get(e.source)?.in_clique && layout.nodeMap.get(e.target)?.in_clique
              const stroke = isHighlighted
                ? '#0070f3'
                : bothInClique
                  ? '#bf4520'
                  : '#d4d4d4'
              return (
                <line
                  key={`${e.source}-${e.target}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={stroke}
                  strokeWidth={isHighlighted ? 2 : bothInClique ? 1.5 : 0.8}
                  strokeOpacity={selectedId && !isHighlighted ? 0.25 : 0.75}
                />
              )
            })}

            {graph.nodes.map((nd) => {
              const pos = layout.positions.get(nd.exam_id)
              if (!pos) return null
              const isSelected = nd.exam_id === selectedId
              const isNeighbor = neighborsOfSelected.has(nd.exam_id)
              const fill = nd.in_clique
                ? '#bf4520'
                : nd.slot !== null
                  ? SLOT_PALETTE[nd.slot % SLOT_PALETTE.length]
                  : '#171717'
              const radius = isSelected ? 11 : nd.in_clique ? 8 : 6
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
                    stroke={isSelected ? '#0070f3' : isNeighbor ? '#0070f3' : '#ffffff'}
                    strokeWidth={isSelected ? 3 : isNeighbor ? 2 : 1.2}
                    opacity={selectedId && !isSelected && !isNeighbor ? 0.35 : 1}
                  />
                  {(nd.in_clique || isSelected || graph.nodes.length <= 28) && (
                    <text
                      x={pos.x}
                      y={pos.y - radius - 3}
                      textAnchor="middle"
                      fontSize="9"
                      className="font-mono fill-ink-primary"
                    >
                      {nd.course_code}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
        </div>

        <div className="rounded border border-hairline bg-canvas p-4 space-y-3 text-xs">
          <div className="font-semibold text-ink-primary">Chú giải &amp; Chi tiết đỉnh</div>
          <div className="space-y-1.5 text-ink-secondary">
            <div className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-accent-focal" />
              <span>Thuộc Clique cực đại ω(G)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-accent-primary" />
              <span>Đã tô màu ca thi / Đỉnh lân cận</span>
            </div>
          </div>
          <hr className="border-hairline" />
          {selectedNode ? (
            <div className="space-y-1.5 font-mono">
              <div className="text-sm font-semibold text-ink-primary">{selectedNode.exam_id}</div>
              <div>Mã HP: {selectedNode.course_code}</div>
              <div>Số SV S(m): {selectedNode.student_count}</div>
              <div>Bậc xung đột: {selectedNode.degree}</div>
              <div>
                Ca thi: {selectedNode.slot !== null ? `Ca ${selectedNode.slot + 1}` : 'Chưa xếp'}
              </div>
              <div>Trong Clique: {selectedNode.in_clique ? 'Có' : 'Không'}</div>
            </div>
          ) : (
            <p className="text-ink-muted">
              Nhấp vào một đỉnh trên đồ thị để xem các môn xung đột trực tiếp và bậc của đỉnh đó.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
