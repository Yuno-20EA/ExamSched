import { useState } from 'react'
import { AlertTriangle, Loader2, Search, UserCheck } from 'lucide-react'
import type { InvigilatorResponse } from '../types/api'

interface Props {
  invigilators: InvigilatorResponse | null
  onAssignInvigilators: () => void
  busy: boolean
  hasRooms: boolean
}

export function InvigilatorTable({
  invigilators,
  onAssignInvigilators,
  busy,
  hasRooms,
}: Props) {
  const [search, setSearch] = useState('')
  const q = search.trim().toLowerCase()

  const filteredAssignments = invigilators
    ? invigilators.assignments.filter(
        (a) =>
          !q ||
          a.invigilator_id.toLowerCase().includes(q) ||
          a.exam_id.toLowerCase().includes(q) ||
          a.room_id.toLowerCase().includes(q),
      )
    : []

  return (
    <div className="studio-glass space-y-5 rounded-2xl border border-hairline bg-canvas-soft/75 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink-primary">
            Phân công giám thị coi thi công bằng
          </h2>
          <p className="text-sm text-ink-secondary">
            Tự động chia đều số buổi coi thi cho các giảng viên, tránh giờ bận và không phân giảng
            viên coi môn mình trực tiếp giảng dạy.
          </p>
        </div>
        <button
          type="button"
          disabled={!hasRooms || busy}
          onClick={onAssignInvigilators}
          className="studio-tile inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <UserCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>Tự động chia lịch coi thi</span>
        </button>
      </div>

      {!invigilators && (
        <div className="rounded-md border border-hairline bg-canvas p-6 text-sm text-ink-muted">
          Chưa phân công giám thị. Hãy hoàn thành bước{' '}
          <strong className="text-ink-primary">Chia phòng thi</strong> ở phía trên trước.
        </div>
      )}

      {invigilators && !invigilators.is_feasible && (
        <div className="flex items-start gap-2.5 rounded-md border border-accent-focal/40 bg-accent-focal/10 p-4 text-sm text-accent-focal">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong>Chưa đủ giám thị hợp lệ:</strong> Số lượng giảng viên rảnh trong khung giờ hiện
            tại chưa đáp ứng đủ số phòng thi cần người coi.
          </div>
        </div>
      )}

      {invigilators && invigilators.is_feasible && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3 text-xs text-ink-secondary">
            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
              <span>
                Ít nhất: <strong className="text-ink-primary">{invigilators.min_load} ca/người</strong>
              </span>
              <span aria-hidden="true">/</span>
              <span>
                Nhiều nhất:{' '}
                <strong className="text-ink-primary">{invigilators.max_load} ca/người</strong>
              </span>
              <span aria-hidden="true">/</span>
              <span>
                Tổng lượt coi:{' '}
                <strong className="text-ink-primary">
                  {invigilators.assignments.length.toLocaleString()} lượt
                </strong>
              </span>
            </div>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã giảng viên, phòng, môn..."
                className="w-60 rounded-md border border-hairline-strong bg-canvas pl-8 pr-3 py-1.5 font-mono text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
            {Object.entries(invigilators.load_per_invigilator)
              .slice(0, 18)
              .map(([id, load]) => (
                <div
                  key={id}
                  className="flex items-center justify-between rounded-md border border-hairline bg-canvas px-3 py-2 font-mono text-xs"
                >
                  <span className="truncate text-ink-secondary">{id}</span>
                  <span className="font-semibold text-accent-primary tabular-nums">{load} ca</span>
                </div>
              ))}
          </div>

          <div className="max-h-64 overflow-y-auto rounded-md border border-hairline bg-canvas">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-hairline bg-canvas-elevated text-ink-secondary">
                <tr className="h-10">
                  <th className="px-4 font-semibold">Ca thi</th>
                  <th className="px-4 font-semibold">Phòng thi</th>
                  <th className="px-4 font-semibold">Môn thi</th>
                  <th className="px-4 font-semibold">Giám thị phụ trách</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline font-mono tabular-nums">
                {filteredAssignments.slice(0, 80).map((a, idx) => (
                  <tr
                    key={`${a.slot_id}-${a.room_id}-${a.exam_id}-${idx}`}
                    className="h-10 transition-colors hover:bg-canvas-elevated/50"
                  >
                    <td className="px-4 text-ink-primary">Ca {a.slot_id + 1}</td>
                    <td className="px-4 text-ink-secondary">{a.room_id}</td>
                    <td className="px-4 text-ink-primary">{a.exam_id}</td>
                    <td className="px-4 font-semibold text-accent-primary">{a.invigilator_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <details className="rounded-md border border-hairline bg-canvas p-3 text-xs text-ink-secondary">
            <summary className="cursor-pointer font-medium text-ink-primary select-none">
              Xem chi tiết kỹ thuật (Circulation với cận dưới và Hopcroft-Karp, T3 F4)
            </summary>
            <div className="mt-2 border-t border-hairline pt-2 font-mono">
              Thời gian giải bài toán cân bằng tải: {invigilators.solve_time_ms.toFixed(1)} ms,
              Độ lệch tải max−min = {invigilators.max_load - invigilators.min_load} ca.
            </div>
          </details>
        </div>
      )}
    </div>
  )
}
