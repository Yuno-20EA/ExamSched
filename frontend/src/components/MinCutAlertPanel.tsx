import { useState } from 'react'
import { AlertTriangle, CheckCircle2, LayoutGrid, Loader2, Scissors, Search } from 'lucide-react'
import type { MinCutDiagnosticSchema, RoomAllocationResponse } from '../types/api'

interface Props {
  roomAllocation: RoomAllocationResponse | null
  onAllocateRooms: () => void
  busy: boolean
  hasColoring: boolean
}

export function MinCutAlertPanel({
  roomAllocation,
  onAllocateRooms,
  busy,
  hasColoring,
}: Props) {
  const [search, setSearch] = useState('')
  const q = search.trim().toLowerCase()

  const filteredAllocations = roomAllocation
    ? roomAllocation.allocations.filter(
        (a) =>
          !q ||
          a.exam_id.toLowerCase().includes(q) ||
          a.room_id.toLowerCase().includes(q) ||
          `ca ${a.slot_id + 1}`.includes(q),
      )
    : []

  return (
    <div className="studio-glass space-y-5 rounded-2xl border border-hairline bg-canvas-soft/75 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink-primary">
            Chia phòng thi tự động theo sức chứa
          </h2>
          <p className="text-sm text-ink-secondary">
            Hệ thống ghép từng môn vào các phòng còn trống vừa đủ chỗ ngồi (ưu tiên phòng thuận tiện
            cho thí sinh cần hỗ trợ đặc biệt) và báo ngay nếu có ca nào bị thiếu ghế.
          </p>
        </div>
        <button
          type="button"
          disabled={!hasColoring || busy}
          onClick={onAllocateRooms}
          className="studio-tile inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <LayoutGrid className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>Tự động chia phòng thi</span>
        </button>
      </div>

      {!roomAllocation && (
        <div className="rounded-md border border-hairline bg-canvas p-6 text-sm text-ink-muted">
          Chưa chia phòng thi. Sau khi xếp ca thi xong ở Bước 2, hãy bấm nút{' '}
          <strong className="text-ink-primary">Tự động chia phòng thi</strong> ở bên trên.
        </div>
      )}

      {roomAllocation && roomAllocation.min_cut_diagnostics.length > 0 && (
        <div className="space-y-4">
          {roomAllocation.min_cut_diagnostics.map((diag) => (
            <MinCutCard key={diag.slot_id} diag={diag} />
          ))}
        </div>
      )}

      {roomAllocation && roomAllocation.is_feasible && (
        <div className="flex items-start gap-2.5 rounded-md border border-accent-ok/40 bg-accent-ok/10 p-4 text-sm text-accent-ok">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong>Đã chia đủ chỗ ngồi 100%:</strong> Toàn bộ{' '}
            <span className="font-mono font-semibold tabular-nums">
              {roomAllocation.allocations.reduce((s, a) => s + a.assigned_students, 0).toLocaleString()}
            </span>{' '}
            lượt sinh viên đều đã có phòng thi phù hợp, không có ca nào bị thiếu ghế.
          </div>
        </div>
      )}

      {roomAllocation && roomAllocation.allocations.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-ink-primary">
              Danh sách phân bổ phòng thi ({filteredAllocations.length.toLocaleString()} lượt)
            </h3>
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
                placeholder="Lọc theo mã môn, phòng hoặc ca..."
                className="w-60 rounded-md border border-hairline-strong bg-canvas pl-8 pr-3 py-1.5 font-mono text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto rounded-md border border-hairline bg-canvas">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-hairline bg-canvas-elevated text-ink-secondary">
                <tr className="h-10">
                  <th className="px-4 font-semibold">Ca thi</th>
                  <th className="px-4 font-semibold">Mã môn</th>
                  <th className="px-4 font-semibold">Phòng thi</th>
                  <th className="px-4 text-right font-semibold">Số sinh viên</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline font-mono tabular-nums">
                {filteredAllocations.slice(0, 120).map((a, i) => (
                  <tr
                    key={`${a.slot_id}-${a.exam_id}-${a.room_id}-${i}`}
                    className="h-10 transition-colors hover:bg-canvas-elevated/50"
                  >
                    <td className="px-4 text-ink-primary">Ca {a.slot_id + 1}</td>
                    <td className="px-4 text-ink-primary">{a.exam_id}</td>
                    <td className="px-4 text-ink-secondary">{a.room_id}</td>
                    <td className="px-4 text-right font-semibold text-ink-primary">
                      {a.assigned_students}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

function MinCutCard({ diag }: { diag: MinCutDiagnosticSchema }) {
  const exams = diag.contending_exam_ids.slice(0, 6)
  const rooms = diag.saturated_room_ids.slice(0, 6)

  return (
    <div className="rounded-md border border-accent-focal/40 bg-accent-focal/10 p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-accent-focal">
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>
            Cảnh báo thiếu chỗ ngồi ở Ca {diag.slot_id + 1}: Thiếu{' '}
            <span className="font-mono tabular-nums">{diag.seat_deficit}</span> chỗ
          </span>
        </div>
        <span className="font-mono text-xs text-ink-secondary tabular-nums">
          Cần: {diag.total_demand} chỗ, đáp ứng tối đa: {diag.max_flow_value} chỗ
        </span>
      </div>

      <p className="text-xs leading-relaxed text-ink-secondary">
        <strong className="text-ink-primary">Gợi ý khắc phục:</strong> Cần mở thêm phòng chứa tối
        thiểu <strong className="font-mono text-accent-focal">{diag.seat_deficit} chỗ</strong> cho
        ca này, hoặc chuyển bớt một trong các môn đang thi cùng lúc sang ca khác:{' '}
        <span className="font-mono text-ink-primary">{diag.contending_exam_ids.join(', ')}</span>.
      </p>

      <details className="rounded border border-accent-focal/35 bg-canvas p-3 text-xs text-ink-secondary">
        <summary className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-ink-primary select-none">
          <Scissors className="h-3.5 w-3.5 shrink-0 text-accent-focal" strokeWidth={1.75} aria-hidden="true" />
          <span>Xem chi tiết kỹ thuật (Phân tích lát cắt cực tiểu Min-Cut S*, T*, Edmonds-Karp R7)</span>
        </summary>
        <div className="mt-3 space-y-2 border-t border-hairline pt-3">
          <div className="font-mono">
            Phòng đã bão hòa: {diag.saturated_room_ids.join(', ') || 'Không có phòng tương thích'}
          </div>
          <svg viewBox="0 0 620 150" className="h-36 w-full rounded border border-hairline bg-canvas-soft">
            <circle cx="48" cy="75" r="18" fill="rgb(var(--ink-primary))" />
            <text
              x="48"
              y="79"
              textAnchor="middle"
              fontSize="11"
              fill="rgb(var(--canvas))"
              className="font-mono"
            >
              s
            </text>
            <circle cx="572" cy="75" r="18" fill="rgb(var(--ink-primary))" />
            <text
              x="572"
              y="79"
              textAnchor="middle"
              fontSize="11"
              fill="rgb(var(--canvas))"
              className="font-mono"
            >
              t
            </text>

            {exams.map((eid, idx) => {
              const y = 24 + idx * (102 / Math.max(1, exams.length - 1 || 1))
              return (
                <g key={eid}>
                  <line
                    x1="66"
                    y1="75"
                    x2="188"
                    y2={y}
                    stroke="rgb(var(--accent-primary))"
                    strokeWidth="1.5"
                  />
                  <rect
                    x="188"
                    y={y - 11}
                    width="96"
                    height="22"
                    rx="4"
                    fill="rgb(var(--canvas))"
                    stroke="rgb(var(--accent-focal))"
                  />
                  <text
                    x="236"
                    y={y + 4}
                    textAnchor="middle"
                    fontSize="10"
                    className="font-mono fill-accent-focal"
                  >
                    {eid}
                  </text>
                </g>
              )
            })}

            {rooms.map((rid, idx) => {
              const y = 24 + idx * (102 / Math.max(1, rooms.length - 1 || 1))
              const ey =
                24 + (idx % Math.max(1, exams.length)) * (102 / Math.max(1, exams.length - 1 || 1))
              return (
                <g key={rid}>
                  {exams.length > 0 && (
                    <line
                      x1="284"
                      y1={ey}
                      x2="380"
                      y2={y}
                      stroke="rgb(var(--hairline-strong))"
                      strokeDasharray="3 3"
                    />
                  )}
                  <rect
                    x="380"
                    y={y - 11}
                    width="84"
                    height="22"
                    rx="4"
                    fill="rgb(var(--canvas-elevated))"
                    stroke="rgb(var(--accent-focal))"
                  />
                  <text
                    x="422"
                    y={y + 4}
                    textAnchor="middle"
                    fontSize="10"
                    className="font-mono fill-ink-primary"
                  >
                    {rid}
                  </text>
                  <line
                    x1="464"
                    y1={y}
                    x2="554"
                    y2="75"
                    stroke="rgb(var(--accent-focal))"
                    strokeWidth="2.2"
                  />
                </g>
              )
            })}

            <line
              x1="335"
              y1="8"
              x2="335"
              y2="142"
              stroke="rgb(var(--accent-focal))"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <text x="335" y="14" textAnchor="middle" fontSize="9" className="font-mono fill-accent-focal">
              Min-Cut (S*, T*)
            </text>
          </svg>
        </div>
      </details>
    </div>
  )
}
