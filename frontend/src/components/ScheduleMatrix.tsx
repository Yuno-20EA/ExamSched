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

  const hasLowerBound =
    coloring.is_proven_optimal ||
    coloring.clique_lower_bound > 0 ||
    coloring.fractional_lower_bound !== null

  const friendlyQuality = coloring.is_proven_optimal
    ? 'Tối ưu tuyệt đối'
    : coloring.fractional_lower_bound !== null || coloring.clique_lower_bound > 0
      ? 'Tốt — Đã kiểm chứng'
      : 'Lịch tham khảo'

  const technicalTier = coloring.is_proven_optimal
    ? 'Đã chứng minh tối ưu'
    : coloring.fractional_lower_bound !== null || coloring.clique_lower_bound > 0
      ? 'Có cận dưới kiểm chứng'
      : 'Đánh giá thực nghiệm'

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
              Xem lịch đã sát mức tối thiểu chưa, điểm phạt thi sát giờ và cách thuật toán tinh chỉnh lịch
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
                  ? `Đạt số ca ít nhất có thể (${coloring.num_slots_used} ca) — không thể xếp ít hơn.`
                  : hasLowerBound
                    ? `Đang dùng ${coloring.num_slots_used} ca — dư ${(coloring.gap * 100).toFixed(1)}% so với mức tối thiểu lý thuyết.`
                    : `Đang dùng ${coloring.num_slots_used} ca — mẫu lớn chưa tính mức tối thiểu để so sánh.`}
              </span>
            </span>
            <span className="math-expr text-sm font-medium opacity-95">
              {coloring.is_proven_optimal
                ? 'UB = LB'
                : hasLowerBound
                  ? 'LB ≤ χ(G) ≤ UB'
                  : `UB = ${coloring.num_slots_used}`}
            </span>
          </div>

          {/* 5 Simple Vietnamese Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-xl border border-hairline bg-canvas/85 p-3.5 space-y-1">
              <div className="text-[11px] font-medium text-ink-secondary">Số ca đang dùng</div>
              <div className="font-mono text-lg font-bold tabular-nums text-ink-primary">
                {coloring.num_slots_used} <span className="text-xs font-normal text-ink-muted">ca</span>
              </div>
              <div className="text-[11px] text-ink-muted">
                Thực tế đã xếp (<span className="math-expr italic">UB</span>)
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-canvas/85 p-3.5 space-y-1">
              <div className="text-[11px] font-medium text-ink-secondary">Mức tối thiểu cần</div>
              <div className="font-mono text-lg font-bold tabular-nums text-ink-primary">
                {hasLowerBound
                  ? `${Math.max(coloring.clique_lower_bound, coloring.fractional_lower_bound ?? 0)} `
                  : '—'}
                {hasLowerBound && <span className="text-xs font-normal text-ink-muted">ca</span>}
              </div>
              <div className="text-[11px] text-ink-muted">
                {hasLowerBound
                  ? coloring.fractional_lower_bound !== null
                    ? `Nhóm trùng: ${coloring.clique_lower_bound > 0 ? coloring.clique_lower_bound : '—'} · Phân số: ${coloring.fractional_lower_bound}`
                    : 'Ít nhất phải có chừng này ca'
                  : 'Chưa tính ở bộ dữ liệu lớn'}
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-canvas/85 p-3.5 space-y-1">
              <div className="text-[11px] font-medium text-ink-secondary">Mức chênh so tối thiểu</div>
              <div className="font-mono text-lg font-bold tabular-nums text-ink-primary">
                {hasLowerBound ? `${(coloring.gap * 100).toFixed(1)}%` : '—'}
              </div>
              <div className="text-[11px] text-ink-muted">
                {hasLowerBound ? (
                  <span className="math-expr">
                    (<span className="italic">UB</span> − <span className="italic">LB</span>) ÷ <span className="italic">UB</span>
                  </span>
                ) : (
                  'Cần mức tối thiểu để tính'
                )}
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-canvas/85 p-3.5 space-y-1">
              <div className="text-[11px] font-medium text-ink-secondary">Điểm phạt thi sát giờ</div>
              <div className="font-mono text-lg font-bold tabular-nums text-ink-primary">
                {coloring.toronto_penalty.toFixed(3)}
              </div>
              <div className="text-[11px] text-ink-muted">
                Càng thấp lịch càng thoáng
              </div>
            </div>

            <div className="col-span-2 rounded-xl border border-hairline bg-canvas/85 p-3.5 space-y-1 lg:col-span-1">
              <div className="text-[11px] font-medium text-ink-secondary">Độ tin cậy của lịch</div>
              <div
                className={`text-sm font-bold leading-snug ${
                  coloring.is_proven_optimal ? 'text-accent-ok' : 'text-accent-primary'
                }`}
              >
                {friendlyQuality}
              </div>
              <div className="text-[11px] text-ink-muted">{technicalTier}</div>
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
                    Hệ thống thử đổi chỗ các cặp môn (Simulated Annealing + Chuỗi Kempe) để sinh viên không phải thi dồn dập.
                  </div>
                </div>
                <div className="font-mono text-[11px] tabular-nums text-ink-muted">
                  Thi sát nhau: <strong className="text-ink-primary">{coloring.consecutive_conflicts.toLocaleString()} lượt</strong> · Thời gian:{' '}
                  <strong className="text-ink-primary">{coloring.solve_time_ms.toFixed(1)} ms</strong>
                </div>
              </div>
              <ConvergenceChart points={coloring.convergence_history} />
            </div>
          )}

          {/* Friendly Math Reference: Plain Meaning First + Crisp STIX Two Text Equations */}
          <div className="grid gap-3 border-t border-hairline pt-4 md:grid-cols-2">
            <div className="rounded-xl border border-hairline bg-canvas/75 p-3.5 space-y-2.5">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-ink-primary">1. Cách biết lịch đã ít ca nhất chưa</div>
                <p className="text-[11px] leading-relaxed text-ink-secondary">
                  Số ca đang dùng luôn lớn hơn hoặc bằng mức tối thiểu lý thuyết. Khi hai đầu bằng nhau, lịch chắc chắn tối ưu.
                </p>
              </div>
              <div className="math-expr rounded-lg bg-canvas-soft px-3 py-2 text-center text-[15px] text-ink-primary">
                <span className="italic">ω</span>(<span className="italic">G</span>) ≤{' '}
                <span className="italic">χ</span>
                <sub>
                  <span className="italic">f</span>
                </sub>
                (<span className="italic">G</span>) ≤{' '}
                <span className="italic">χ</span>(<span className="italic">G</span>) ≤{' '}
                <span className="italic">UB</span>
              </div>
              <div className="grid grid-cols-1 gap-y-1.5 text-[11px] sm:grid-cols-2 sm:gap-x-6">
                <div className="flex items-baseline justify-between gap-2 border-b border-hairline/60 pb-1">
                  <span className="text-ink-secondary">
                    <span className="math-expr italic text-ink-primary">ω(G)</span> · Nhóm trùng nhau
                  </span>
                  <span className="font-mono tabular-nums text-ink-primary">
                    {coloring.clique_lower_bound > 0 ? `${coloring.clique_lower_bound} ca` : '—'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 border-b border-hairline/60 pb-1">
                  <span className="text-ink-secondary">
                    <span className="math-expr italic text-ink-primary">
                      χ<sub>f</sub>(G)
                    </span>{' '}
                    · Cận phân số
                  </span>
                  <span className="font-mono tabular-nums text-ink-primary">
                    {coloring.fractional_lower_bound !== null ? `${coloring.fractional_lower_bound} ca` : '—'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-ink-secondary">
                    <span className="math-expr italic text-ink-primary">χ(G)</span> · Ít nhất thực tế
                  </span>
                  <span className="font-mono text-ink-muted">Mục tiêu</span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-ink-secondary">
                    <span className="math-expr italic text-ink-primary">UB</span> · Đang dùng
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-ink-primary">
                    {coloring.num_slots_used} ca
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-canvas/75 p-3.5 space-y-2.5">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-ink-primary">2. Cách tính điểm phạt thi sát giờ</div>
                <p className="text-[11px] leading-relaxed text-ink-secondary">
                  Hai môn có chung sinh viên mà xếp càng gần nhau thì phạt càng nặng, tính trung bình trên tổng số sinh viên.
                </p>
              </div>
              <div className="math-expr flex items-center justify-center gap-1.5 rounded-lg bg-canvas-soft px-3 py-1.5 text-[15px] text-ink-primary">
                <span>
                  Π(<span className="italic">c</span>) =
                </span>
                <span className="inline-flex flex-col items-center px-0.5 text-[0.76em] leading-none">
                  <span className="border-b border-current px-1 pb-0.5">1</span>
                  <span className="pt-0.5">
                    <span className="italic">N</span>
                    <sub>
                      <span className="italic">S</span>
                    </sub>
                  </span>
                </span>
                <span className="px-0.5 text-[1.18em]">∑</span>
                <span>
                  <span className="italic">w</span>
                  <sub>
                    <span className="italic">uv</span>
                  </sub>{' '}
                  × 2
                  <sup>
                    5 − <span className="italic">δ</span>
                  </sup>
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1 text-center text-[10.5px]">
                {[
                  { gap: '1 ca', pts: '16đ' },
                  { gap: '2 ca', pts: '8đ' },
                  { gap: '3 ca', pts: '4đ' },
                  { gap: '4 ca', pts: '2đ' },
                  { gap: '5 ca', pts: '1đ' },
                  { gap: '6+ ca', pts: '0đ' },
                ].map((item) => (
                  <div
                    key={item.gap}
                    className="rounded-md border border-hairline/70 bg-canvas-soft/80 px-1 py-1"
                  >
                    <div className="text-ink-muted">{item.gap}</div>
                    <div className="font-mono font-semibold tabular-nums text-ink-primary">
                      {item.pts}
                    </div>
                  </div>
                ))}
              </div>
            </div>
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
  const spanRaw = maxVal - minVal
  const isFlat = spanRaw < 1e-4
  const span = Math.max(1e-6, spanRaw)
  const dropPct = startVal > 0 ? Math.max(0, ((startVal - endVal) / startVal) * 100) : 0

  if (isFlat) {
    return (
      <div className="rounded-lg border border-hairline bg-canvas-soft px-4 py-3 text-xs text-ink-secondary">
        Điểm phạt giữ ổn định ở{' '}
        <strong className="font-mono tabular-nums text-ink-primary">
          {endVal.toFixed(3)}
        </strong>{' '}
        từ lúc bắt đầu đến khi kết thúc — không tìm thấy phép đổi ca nào giảm phạt thêm trong lượt chạy này.
      </div>
    )
  }

  const padLeft = 52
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
  const yDecimals = spanRaw < 0.05 ? 3 : spanRaw < 0.5 ? 2 : 1

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        <span className="text-ink-secondary">
          Lúc bắt đầu:{' '}
          <strong className="font-mono tabular-nums text-ink-primary">
            {startVal.toFixed(3)}
          </strong>
        </span>
        <span className="text-ink-secondary">
          Sau tinh chỉnh:{' '}
          <strong className="font-mono tabular-nums text-ink-primary">
            {endVal.toFixed(3)}
          </strong>
        </span>
        {dropPct > 0.05 && (
          <span className="font-semibold tabular-nums text-accent-ok">
            Giảm được {dropPct.toFixed(1)}% điểm phạt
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
          {maxVal.toFixed(yDecimals)}
        </text>
        <text
          x={padLeft - 8}
          y={padTop + plotH / 2 + 4}
          textAnchor="end"
          fontSize="10"
          fill="rgb(var(--ink-muted))"
          fontFamily="var(--font-sans)"
        >
          {midVal.toFixed(yDecimals)}
        </text>
        <text
          x={padLeft - 8}
          y={padTop + plotH + 4}
          textAnchor="end"
          fontSize="10"
          fill="rgb(var(--ink-muted))"
          fontFamily="var(--font-sans)"
        >
          {minVal.toFixed(yDecimals)}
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
          Số lượt tối ưu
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
