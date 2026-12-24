import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronDown, Loader2, Lock, RefreshCw, Search } from 'lucide-react'
import type { ColoringResponse, PerturbationResponse } from '../types/api'

interface Props {
  coloring: ColoringResponse | null
  slotsPerDay: number
  preassignedSlots: Record<string, number>
  onToggleLock: (examId: string, slotId: number) => void
  onMoveExam: (examId: string, targetSlotId: number) => void
  onRescheduleMpp: (
    blockedSlots: number[],
    disruptedExams: string[],
  ) => Promise<PerturbationResponse | null>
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
  const [blockedSlotInput, setBlockedSlotInput] = useState('')
  const [mppReport, setMppReport] = useState<PerturbationResponse | null>(null)
  const [draggedExam, setDraggedExam] = useState<string | null>(null)
  const [examSearch, setExamSearch] = useState('')

  const normalizedQuery = examSearch.trim().toLowerCase()

  const groupedBySlot = useMemo(() => {
    const map = new Map<number, string[]>()
    if (!coloring) return map
    for (const [eid, slot] of Object.entries(coloring.assignment)) {
      if (normalizedQuery && !eid.toLowerCase().includes(normalizedQuery)) continue
      const list = map.get(slot) ?? []
      list.push(eid)
      map.set(slot, list)
    }
    for (const [, list] of map) {
      list.sort()
    }
    return map
  }, [coloring, normalizedQuery])

  const allSlotIds = useMemo(() => {
    if (!coloring) return []
    const maxSlot = Math.max(0, ...Object.values(coloring.assignment))
    return Array.from({ length: maxSlot + 1 }, (_, i) => i)
  }, [coloring])

  if (!coloring) {
    return (
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-8 text-center space-y-2">
        <h2 className="text-base font-semibold text-ink-primary">Chưa có lịch thi được sắp xếp</h2>
        <p className="mx-auto max-w-lg text-sm text-ink-secondary">
          Hãy chọn dữ liệu ở Bước 1 rồi bấm nút <strong>Bắt đầu xếp lịch thi</strong> ở thanh công
          cụ phía trên để hệ thống chia ca tự động.
        </p>
      </div>
    )
  }

  const friendlyQuality = coloring.is_proven_optimal
    ? 'Tối ưu tuyệt đối'
    : coloring.fractional_lower_bound !== null || coloring.clique_lower_bound > 0
      ? 'Tốt — Đã kiểm chứng'
      : 'Lịch tham khảo'

  const technicalTier = coloring.is_proven_optimal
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
      {coloring.exceeded_max_slots && coloring.warning_message && (
        <div
          role="alert"
          className="studio-glass flex items-start gap-2.5 rounded-xl border border-accent-focal/50 bg-accent-focal/10 px-4 py-3 text-sm text-accent-focal"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong>Cảnh báo giới hạn số ca:</strong> {coloring.warning_message}
          </div>
        </div>
      )}

      {/* Plain-language KPI Summary */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-4">
          <p className="text-xs text-ink-muted">Tổng số ca thi cần dùng</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-ink-primary">
            {coloring.num_slots_used} ca
          </p>
        </div>
        <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-4">
          <p className="text-xs text-ink-muted">Mức tối thiểu bắt buộc</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-ink-primary">
            {coloring.clique_lower_bound > 0 ? `${coloring.clique_lower_bound} ca` : '—'}
          </p>
        </div>
        <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-4">
          <p className="text-xs text-ink-muted">Lượt SV thi 2 ca sát nhau</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-ink-primary">
            {coloring.consecutive_conflicts.toLocaleString()} lượt
          </p>
        </div>
        <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-4">
          <p className="text-xs text-ink-muted">Đánh giá chất lượng lịch</p>
          <p
            className={`mt-1.5 text-sm font-semibold ${
              coloring.is_proven_optimal ? 'text-accent-ok' : 'text-accent-primary'
            }`}
          >
            {friendlyQuality}
          </p>
        </div>
      </div>

      {/* Sudden Disruption / Emergency Rescheduling */}
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-ink-primary">
              Xử lý sự cố đột xuất (Đổi ca ít ảnh hưởng sinh viên nhất)
            </h3>
            <p className="text-xs text-ink-secondary">
              Nếu có ca thi bị mất điện hoặc trùng sự kiện trường (ví dụ nhập{' '}
              <code className="font-mono text-ink-primary">2</code> hoặc{' '}
              <code className="font-mono text-ink-primary">1, 3</code>), hệ thống sẽ tự dời môn sang
              ca trống sao cho ít sinh viên phải đổi giờ nhất.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={blockedSlotInput}
              onChange={(e) => setBlockedSlotInput(e.target.value)}
              placeholder="Nhập số ca sự cố (vd: 2)"
              className="w-48 rounded-md border border-hairline-strong bg-canvas px-3 py-2 font-mono text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
            />
            <button
              type="button"
              disabled={busy || !blockedSlotInput.trim()}
              onClick={() => void handleMppSubmit()}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-accent-primary px-4 py-2 text-xs font-semibold text-accent-on-primary transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>Dời lịch khẩn cấp</span>
            </button>
          </div>
        </div>
        {mppReport && (
          <div className="rounded-md border border-accent-primary/35 bg-accent-primary/10 p-3.5 text-xs text-ink-primary">
            <strong>Đã điều chỉnh xong:</strong> Số sinh viên phải đổi giờ thi là{' '}
            <span className="font-mono font-semibold text-accent-primary tabular-nums">
              {mppReport.affected_students.toLocaleString()} người
            </span>, có{' '}
            <span className="font-mono font-semibold tabular-nums">
              {mppReport.changed_exams.length}
            </span>{' '}
            môn được dời ca:{' '}
            <span className="font-mono text-ink-secondary">
              {mppReport.changed_exams.slice(0, 10).join(', ')}
              {mppReport.changed_exams.length > 10 ? '…' : ''}
            </span>
          </div>
        )}
      </div>

      {/* Timetable Grid */}
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-ink-primary">
              Bảng lịch thi theo từng ngày &amp; ca
            </h3>
            <p className="text-xs text-ink-secondary">
              Bấm vào tên môn để khóa cố định vào ca đó, hoặc kéo thả sang ca khác để đổi giờ thi.
              Đang khóa cố định:{' '}
              <strong className="font-mono tabular-nums text-ink-primary">
                {Object.keys(preassignedSlots).length} môn
              </strong>
              .
            </p>
          </div>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              value={examSearch}
              onChange={(e) => setExamSearch(e.target.value)}
              placeholder="Tìm nhanh mã môn..."
              className="w-52 rounded-md border border-hairline-strong bg-canvas pl-8 pr-3 py-1.5 font-mono text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
            />
          </div>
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
                className="rounded-md border border-hairline bg-canvas p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-hairline pb-2 text-xs">
                  <span className="font-semibold text-ink-primary">
                    Ca {slotId + 1}, Ngày {day} (Kíp {slotInDay})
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
                        title="Bấm để khóa/mở khóa cố định ca, hoặc kéo sang ô ca khác"
                        className={`studio-tile inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] ${
                          isLocked
                            ? 'border-accent-focal bg-accent-focal/15 font-semibold text-accent-focal'
                            : 'border-hairline bg-canvas-soft/80 text-ink-primary hover:border-accent-primary hover:text-accent-primary'
                        }`}
                      >
                        {isLocked && (
                          <Lock
                            className="h-3 w-3 shrink-0"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        )}
                        <span>{eid}</span>
                      </button>
                    )
                  })}
                  {examsInSlot.length > 24 && (
                    <span className="px-1 py-0.5 font-mono text-[11px] text-ink-muted">
                      +{examsInSlot.length - 24} môn khác
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Friendly Mathematical Verification Panel (M4/M5/M7) */}
      <details className="group studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-5 text-xs text-ink-secondary">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 select-none">
          <div className="space-y-0.5">
            <span className="block text-sm font-semibold text-ink-primary">
              Kiểm chứng chất lượng lịch thi &amp; chi tiết toán học
            </span>
            <span className="block text-xs text-ink-muted">
              Xem khoảng cách tối ưu (LB/UB/gap), điểm phạt thi sát giờ Π(c) và quá trình tinh chỉnh lịch
            </span>
          </div>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 group-open:rotate-180"
            strokeWidth={1.9}
            aria-hidden="true"
          />
        </summary>

        <div className="mt-4 space-y-4 border-t border-hairline pt-4">
          {/* Plain-language mathematical conclusion */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 ${
              coloring.is_proven_optimal
                ? 'border-accent-ok/35 bg-accent-ok/10 text-accent-ok'
                : 'border-accent-primary/35 bg-accent-primary/10 text-accent-primary'
            }`}
          >
            <span className="inline-flex items-center gap-2 text-xs font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>
                {coloring.is_proven_optimal
                  ? `Đạt số ca ít nhất có thể (${coloring.num_slots_used} ca) — đã chứng minh không thể rút gọn thêm.`
                  : `Đang dùng ${coloring.num_slots_used} ca — cách mức tối thiểu lý thuyết ${(coloring.gap * 100).toFixed(1)}%.`}
              </span>
            </span>
            <span className="font-mono text-[11px] opacity-90">
              {coloring.is_proven_optimal ? 'UB = LB' : 'LB ≤ χ(G) ≤ UB'}
            </span>
          </div>

          {/* 5 Clean Math + Plain-Vietnamese Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-xl border border-hairline bg-canvas/85 p-3.5 space-y-1">
              <div className="text-[11px] font-medium text-ink-secondary">Số ca đang dùng</div>
              <div className="font-mono text-lg font-bold tabular-nums text-ink-primary">
                {coloring.num_slots_used} <span className="text-xs font-normal text-ink-muted">ca</span>
              </div>
              <div className="text-[11px] text-ink-muted">Cận trên: UB = {coloring.num_slots_used}</div>
            </div>

            <div className="rounded-xl border border-hairline bg-canvas/85 p-3.5 space-y-1">
              <div className="text-[11px] font-medium text-ink-secondary">Mức tối thiểu bắt buộc</div>
              <div className="font-mono text-lg font-bold tabular-nums text-ink-primary">
                {coloring.clique_lower_bound}
                <span className="mx-1 text-sm font-normal text-ink-muted">/</span>
                {coloring.fractional_lower_bound ?? '—'}
              </div>
              <div className="font-mono text-[11px] text-ink-muted">
                LB: ω(G) / ⌈χ_f(G)⌉
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-canvas/85 p-3.5 space-y-1">
              <div className="text-[11px] font-medium text-ink-secondary">Khoảng cách tối ưu</div>
              <div className="font-mono text-lg font-bold tabular-nums text-ink-primary">
                {(coloring.gap * 100).toFixed(1)}%
              </div>
              <div className="font-mono text-[11px] text-ink-muted" title="(UB − LB) / max(10⁻⁹, |LB|)">
                (UB − LB) / |LB|
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-canvas/85 p-3.5 space-y-1">
              <div className="text-[11px] font-medium text-ink-secondary">Điểm phạt thi sát giờ</div>
              <div className="font-mono text-lg font-bold tabular-nums text-ink-primary">
                {coloring.toronto_penalty.toFixed(3)}
              </div>
              <div className="text-[11px] text-ink-muted">
                Π(c) — càng thấp càng tốt
              </div>
            </div>

            <div className="col-span-2 rounded-xl border border-hairline bg-canvas/85 p-3.5 space-y-1 lg:col-span-1">
              <div className="text-[11px] font-medium text-ink-secondary">Mức độ kiểm chứng</div>
              <div className="text-sm font-bold leading-snug text-accent-primary">
                {friendlyQuality}
              </div>
              <div className="font-mono text-[11px] text-ink-muted">{technicalTier}</div>
            </div>
          </div>

          {/* Upgraded Friendly Convergence Chart */}
          {coloring.convergence_history.length > 1 && (
            <div className="rounded-xl border border-hairline bg-canvas/85 p-4 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-ink-primary">
                    Quá trình giảm điểm phạt thi sát giờ
                  </div>
                  <div className="text-[11px] text-ink-secondary">
                    Thuật toán tinh chỉnh (Simulated Annealing + Chuỗi Kempe) hoán đổi các cặp môn để sinh viên không bị thi dồn dập.
                  </div>
                </div>
                <div className="font-mono text-[11px] tabular-nums text-ink-muted">
                  Thi sát nhau: <strong className="text-ink-primary">{coloring.consecutive_conflicts} lượt</strong> · Thời gian:{' '}
                  <strong className="text-ink-primary">{coloring.solve_time_ms.toFixed(1)} ms</strong>
                </div>
              </div>
              <ConvergenceChart points={coloring.convergence_history} />
            </div>
          )}

          {/* Compact Mathematical Formula Reference */}
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 border-t border-hairline pt-3 text-[11px] text-ink-muted">
            <span>
              <strong className="font-medium text-ink-secondary">Định lý kẹp:</strong>{' '}
              <span className="font-mono">ω(G) ≤ χ_f(G) ≤ χ(G) ≤ UB</span>
            </span>
            <span>
              <strong className="font-medium text-ink-secondary">Hàm phạt Toronto:</strong>{' '}
              <span className="font-mono">Π(c) = (1/N_S) · Σ w_uv · 2^(5−δ)</span> (với 1 ≤ δ ≤ 5 ca cách nhau)
            </span>
          </div>
        </div>
      </details>
    </div>
  )
}

function ConvergenceChart({ points }: { points: Array<[number, number]> }) {
  const maxIter = Math.max(1, ...points.map((p) => p[0]))
  const startVal = points[0]?.[1] ?? 0
  const endVal = points[points.length - 1]?.[1] ?? 0
  const maxVal = Math.max(1e-6, ...points.map((p) => p[1]))
  const minVal = Math.min(...points.map((p) => p[1]))
  const span = Math.max(1e-6, maxVal - minVal)
  const dropPct = startVal > 0 ? Math.max(0, ((startVal - endVal) / startVal) * 100) : 0

  const padLeft = 48
  const padRight = 24
  const padTop = 20
  const padBottom = 26
  const plotW = 600 - padLeft - padRight
  const plotH = 148 - padTop - padBottom

  const mapped = points.map(([it, val]) => ({
    x: padLeft + (it / maxIter) * plotW,
    y: padTop + (1 - (val - minVal) / span) * plotH,
    val,
  }))

  const lineCoords = mapped.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const areaPath =
    mapped.length > 0
      ? `M ${mapped[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} ` +
        mapped.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') +
        ` L ${mapped[mapped.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : ''

  const first = mapped[0]
  const last = mapped[mapped.length - 1]
  const midVal = (maxVal + minVal) / 2

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        <span className="text-ink-secondary">
          Bắt đầu:{' '}
          <strong className="font-mono tabular-nums text-ink-primary">
            Π = {startVal.toFixed(2)}
          </strong>
        </span>
        <span className="text-ink-secondary">
          Kết thúc:{' '}
          <strong className="font-mono tabular-nums text-ink-primary">
            Π = {endVal.toFixed(2)}
          </strong>
        </span>
        {dropPct > 0.05 && (
          <span className="font-semibold tabular-nums text-accent-ok">
            Đã giảm {dropPct.toFixed(1)}% điểm phạt
          </span>
        )}
      </div>

      <svg
        viewBox="0 0 600 148"
        className="h-36 w-full rounded-lg border border-hairline bg-canvas-soft"
        role="img"
        aria-label={`Biểu đồ điểm phạt giảm từ ${startVal.toFixed(2)} xuống ${endVal.toFixed(2)}`}
      >
        {/* Subtle horizontal reference grid lines */}
        {[0, 0.5, 1].map((t) => {
          const gy = padTop + t * plotH
          return (
            <line
              key={t}
              x1={padLeft}
              y1={gy}
              x2={600 - padRight}
              y2={gy}
              stroke="rgb(var(--hairline))"
              strokeDasharray="3 4"
              strokeWidth="1"
            />
          )
        })}

        {/* Y-axis numeric labels */}
        <text
          x={padLeft - 8}
          y={padTop + 4}
          textAnchor="end"
          fontSize="10"
          fill="rgb(var(--ink-muted))"
          fontFamily="var(--font-sans)"
        >
          {maxVal.toFixed(1)}
        </text>
        <text
          x={padLeft - 8}
          y={padTop + plotH / 2 + 4}
          textAnchor="end"
          fontSize="10"
          fill="rgb(var(--ink-muted))"
          fontFamily="var(--font-sans)"
        >
          {midVal.toFixed(1)}
        </text>
        <text
          x={padLeft - 8}
          y={padTop + plotH + 4}
          textAnchor="end"
          fontSize="10"
          fill="rgb(var(--ink-muted))"
          fontFamily="var(--font-sans)"
        >
          {minVal.toFixed(1)}
        </text>

        {/* Soft area fill under curve */}
        {areaPath && (
          <path d={areaPath} fill="rgb(var(--accent-primary))" fillOpacity="0.12" />
        )}

        {/* Trend line */}
        <polyline
          fill="none"
          stroke="rgb(var(--accent-primary))"
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={lineCoords}
        />

        {/* Start & End markers */}
        {first && (
          <circle
            cx={first.x}
            cy={first.y}
            r="4"
            fill="rgb(var(--canvas-soft))"
            stroke="rgb(var(--accent-primary))"
            strokeWidth="2"
          />
        )}
        {last && (
          <circle
            cx={last.x}
            cy={last.y}
            r="4.5"
            fill="rgb(var(--accent-ok))"
            stroke="rgb(var(--canvas-soft))"
            strokeWidth="1.5"
          />
        )}

        {/* X-axis plain labels */}
        <text
          x={padLeft}
          y={139}
          textAnchor="start"
          fontSize="10"
          fill="rgb(var(--ink-muted))"
          fontFamily="var(--font-sans)"
        >
          Lúc bắt đầu
        </text>
        <text
          x={padLeft + plotW / 2}
          y={139}
          textAnchor="middle"
          fontSize="10"
          fill="rgb(var(--ink-muted))"
          fontFamily="var(--font-sans)"
        >
          Số lượt tối ưu →
        </text>
        <text
          x={600 - padRight}
          y={139}
          textAnchor="end"
          fontSize="10"
          fill="rgb(var(--ink-muted))"
          fontFamily="var(--font-sans)"
        >
          Kết thúc
        </text>
      </svg>
    </div>
  )
}
