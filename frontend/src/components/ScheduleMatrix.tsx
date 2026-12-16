import { useMemo, useState } from 'react'
import type { ColoringResponse, PerturbationResponse } from '../types/api'

interface Props {
  coloring: ColoringResponse | null
  slotsPerDay: number
  preassignedSlots: Record<string, number>
  onToggleLock: (examId: string, slotId: number) => void
  onMoveExam: (examId: string, targetSlotId: number) => void
  onRescheduleMpp: (blockedSlots: number[], disruptedExams: string[]) => Promise<PerturbationResponse | null>
  busy: boolean
}

export function ScheduleMatrix({
  coloring,
  slotsPerDay,
  preassignedSlots,
  onToggleLock,
  onMoveExam,
  onRescheduleMpp,
  busy,
}: Props) {
  const [blockedSlotInput, setBlockedSlotInput] = useState<string>('')
  const [mppReport, setMppReport] = useState<PerturbationResponse | null>(null)
  const [draggedExam, setDraggedExam] = useState<string | null>(null)

  const groupedBySlot = useMemo(() => {
    const map = new Map<number, string[]>()
    if (!coloring) return map
    for (const [eid, slot] of Object.entries(coloring.assignment)) {
      const list = map.get(slot) ?? []
      list.push(eid)
      map.set(slot, list)
    }
    for (const [, list] of map) {
      list.sort()
    }
    return map
  }, [coloring])

  const allSlotIds = useMemo(() => {
    if (!coloring) return []
    const maxSlot = Math.max(0, ...Object.values(coloring.assignment))
    return Array.from({ length: maxSlot + 1 }, (_, i) => i)
  }, [coloring])

  if (!coloring) {
    return (
      <div className="rounded-lg border border-hairline bg-canvas-soft p-6 text-xs text-ink-muted">
        Chưa có kết quả xếp lịch. Bấm <strong>Chạy xếp lịch (F2/F6)</strong> ở thanh điều khiển.
      </div>
    )
  }

  const tierLabel = coloring.is_proven_optimal
    ? 'Exact / Optimal Certified'
    : coloring.fractional_lower_bound !== null || coloring.clique_lower_bound > 0
      ? 'Certified Heuristic'
      : 'Empirical'

  const handleMppSubmit = async () => {
    const parsedSlots = blockedSlotInput
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .map((s) => Number(s) - 1)
      .filter((n) => Number.isInteger(n) && n >= 0)
    if (parsedSlots.length === 0) return
    const res = await onRescheduleMpp(parsedSlots, [])
    if (res) setMppReport(res)
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
          <p className="text-xs text-ink-muted">Số ca sử dụng (UB)</p>
          <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
            {coloring.num_slots_used}
          </p>
        </div>
        <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
          <p className="text-xs text-ink-muted">Cận dưới ω(G) / ⌈χ_f⌉</p>
          <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
            {coloring.clique_lower_bound} / {coloring.fractional_lower_bound ?? '—'}
          </p>
        </div>
        <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
          <p className="text-xs text-ink-muted">Khoảng cách Gap</p>
          <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
            {(coloring.gap * 100).toFixed(1)}%
          </p>
        </div>
        <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
          <p className="text-xs text-ink-muted">Phạt Toronto Π(c)</p>
          <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
            {coloring.toronto_penalty.toFixed(3)}
          </p>
        </div>
        <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
          <p className="text-xs text-ink-muted">Phân loại M4/M5</p>
          <span
            className={`mt-1 inline-block rounded px-2 py-0.5 font-mono text-xs font-medium ${
              coloring.is_proven_optimal
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-blue-50 text-accent-primary'
            }`}
          >
            {tierLabel}
          </span>
        </div>
      </div>

      {/* Convergence SVG chart */}
      {coloring.convergence_history.length > 1 && (
        <div className="rounded-lg border border-hairline bg-canvas-soft p-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">Đồ thị Hội tụ Simulated Annealing (Chuỗi Kempe)</span>
            <span className="font-mono text-ink-muted tabular-nums">
              Xung đột ca kề: {coloring.consecutive_conflicts} · Thời gian:{' '}
              {coloring.solve_time_ms.toFixed(1)} ms
            </span>
          </div>
          <ConvergenceChart points={coloring.convergence_history} />
        </div>
      )}

      {/* MPP Dynamic Rescheduling panel */}
      <div className="rounded-lg border border-hairline bg-canvas-soft p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">
              Lập lịch lại Động khi có biến động (Minimum Perturbation Problem)
            </h3>
            <p className="text-xs text-ink-secondary">
              Nhập số ca bị sự cố (ví dụ <code className="font-mono">2</code> hoặc{' '}
              <code className="font-mono">1, 3</code>) để dời lịch cực tiểu số sinh viên bị ảnh hưởng.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={blockedSlotInput}
              onChange={(e) => setBlockedSlotInput(e.target.value)}
              placeholder="Ca sự cố (vd: 2)"
              className="w-40 rounded border border-hairline bg-canvas px-3 py-1.5 font-mono text-xs focus:border-accent-primary focus:outline-none"
            />
            <button
              type="button"
              disabled={busy}
              onClick={handleMppSubmit}
              className="rounded bg-ink-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              Chạy MPP
            </button>
          </div>
        </div>
        {mppReport && (
          <div className="rounded border border-accent-primary/30 bg-blue-50/50 p-3 text-xs">
            <strong>Kết quả MPP:</strong> Số sinh viên bị đổi lịch:{' '}
            <span className="font-mono font-semibold text-accent-primary">
              {mppReport.affected_students}
            </span>{' '}
            · Các môn thay đổi ({mppReport.changed_exams.length}):{' '}
            <span className="font-mono">{mppReport.changed_exams.slice(0, 10).join(', ')}</span>
          </div>
        )}
      </div>

      {/* Gantt/Matrix Slot Grid with Lock (F2) & Drag-and-Drop */}
      <div className="rounded-lg border border-hairline bg-canvas-soft p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">
            Ma trận Lịch thi theo Ca (Kéo-thả hoặc bấm khóa cứng ca F2)
          </h3>
          <span className="font-mono text-xs text-ink-muted">
            Đã khóa cứng: {Object.keys(preassignedSlots).length} môn
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {allSlotIds.map((slotId) => {
            const examsInSlot = groupedBySlot.get(slotId) ?? []
            const day = Math.floor(slotId / slotsPerDay) + 1
            const slotInDay = (slotId % slotsPerDay) + 1
            return (
              <div
                key={slotId}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedExam) {
                    onMoveExam(draggedExam, slotId)
                    setDraggedExam(null)
                  }
                }}
                className="rounded border border-hairline bg-canvas p-3 space-y-2"
              >
                <div className="flex items-center justify-between border-b border-hairline pb-1.5 text-xs">
                  <span className="font-mono font-semibold">
                    Ca {slotId + 1} (Ngày {day} · Kíp {slotInDay})
                  </span>
                  <span className="font-mono text-ink-muted tabular-nums">
                    {examsInSlot.length} môn
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 min-h-[32px]">
                  {examsInSlot.slice(0, 24).map((eid) => {
                    const isLocked = preassignedSlots[eid] !== undefined
                    return (
                      <button
                        key={eid}
                        type="button"
                        draggable
                        onDragStart={() => setDraggedExam(eid)}
                        onClick={() => onToggleLock(eid, slotId)}
                        title="Bấm để khóa/mở khóa cứng ca (F2) hoặc kéo sang ca khác"
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                          isLocked
                            ? 'border-accent-focal bg-accent-focal/10 font-semibold text-accent-focal'
                            : 'border-hairline bg-canvas-soft text-ink-primary hover:border-accent-primary'
                        }`}
                      >
                        {isLocked ? '🔒 ' : ''}
                        {eid}
                      </button>
                    )
                  })}
                  {examsInSlot.length > 24 && (
                    <span className="px-1 font-mono text-[11px] text-ink-muted">
                      +{examsInSlot.length - 24} môn
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function ConvergenceChart({ points }: { points: Array<[number, number]> }) {
  const maxIter = Math.max(1, ...points.map((p) => p[0]))
  const maxVal = Math.max(1e-6, ...points.map((p) => p[1]))
  const minVal = Math.min(...points.map((p) => p[1]))
  const span = Math.max(1e-6, maxVal - minVal)

  const coords = points
    .map(([it, val]) => {
      const x = 16 + (it / maxIter) * 568
      const y = 110 - ((val - minVal) / span) * 90
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg viewBox="0 0 600 130" className="mt-2 h-32 w-full rounded border border-hairline bg-canvas">
      <polyline fill="none" stroke="#0070f3" strokeWidth="2" points={coords} />
      <text x="16" y="16" fontSize="10" className="font-mono fill-ink-muted">
        Max Π={maxVal.toFixed(2)}
      </text>
      <text x="490" y="122" fontSize="10" className="font-mono fill-ink-muted">
        Min Π={minVal.toFixed(2)}
      </text>
    </svg>
  )
}
