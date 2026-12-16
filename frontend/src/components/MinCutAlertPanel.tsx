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
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-hairline bg-canvas-soft p-5">
        <div>
          <h2 className="text-sm font-semibold">
            Phân phòng thi bằng Edmonds–Karp &amp; Chẩn đoán Lát cắt cực tiểu (F3)
          </h2>
          <p className="text-xs text-ink-secondary">
            Tối đa hóa luồng sinh viên từ từng ca vào phòng tương thích; trích xuất đồ thị thặng dư{' '}
            <span className="font-mono">(S*, T*)</span> nếu thiếu chỗ.
          </p>
        </div>
        <button
          type="button"
          disabled={!hasColoring || busy}
          onClick={onAllocateRooms}
          className="rounded bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
        >
          Chạy Phân phòng (Edmonds–Karp)
        </button>
      </div>

      {!roomAllocation && (
        <div className="rounded-lg border border-hairline bg-canvas-soft p-6 text-xs text-ink-muted">
          Chưa chạy phân phòng. Hãy xếp lịch thi trước rồi bấm <strong>Chạy Phân phòng</strong>.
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
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 text-xs text-emerald-800">
          <strong>Phân phòng hợp lệ 100%:</strong> Đã xếp đủ chỗ cho toàn bộ{' '}
          <span className="font-mono font-semibold">
            {roomAllocation.allocations.reduce((s, a) => s + a.assigned_students, 0)}
          </span>{' '}
          lượt sinh viên trong{' '}
          <span className="font-mono">{roomAllocation.solve_time_ms.toFixed(1)} ms</span> (0 thiếu
          hụt).
        </div>
      )}

      {roomAllocation && roomAllocation.allocations.length > 0 && (
        <div className="rounded-lg border border-hairline bg-canvas-soft p-5">
          <h3 className="text-sm font-semibold">Bảng phân bổ chi tiết Môn → Phòng</h3>
          <div className="mt-3 max-h-72 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-hairline bg-canvas-soft text-ink-muted">
                <tr>
                  <th className="py-2 pr-4">Ca thi</th>
                  <th className="py-2 pr-4">Mã môn</th>
                  <th className="py-2 pr-4">Phòng thi</th>
                  <th className="py-2 text-right">Số SV phân vào</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline font-mono tabular-nums">
                {roomAllocation.allocations.slice(0, 120).map((a, i) => (
                  <tr key={`${a.slot_id}-${a.exam_id}-${a.room_id}-${i}`} className="h-9">
                    <td className="pr-4">Ca {a.slot_id + 1}</td>
                    <td className="pr-4">{a.exam_id}</td>
                    <td className="pr-4">{a.room_id}</td>
                    <td className="text-right font-semibold">{a.assigned_students}</td>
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
    <div className="rounded-lg border border-accent-focal/40 bg-red-50/40 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold text-accent-focal">
          Cảnh báo Lát cắt cực tiểu (Min-Cut) — Ca {diag.slot_id + 1}: Thiếu{' '}
          <span className="font-mono">{diag.seat_deficit}</span> chỗ ngồi
        </div>
        <span className="rounded bg-accent-focal/10 px-2.5 py-1 font-mono text-xs text-accent-focal">
          Nhu cầu: {diag.total_demand} · |f*|: {diag.max_flow_value}
        </span>
      </div>

      <p className="text-xs text-ink-secondary">
        <strong>Gợi ý xử lý:</strong> Cần bổ sung tối thiểu{' '}
        <span className="font-mono font-semibold text-accent-focal">{diag.seat_deficit}</span> chỗ
        ngồi phòng thi (hoặc chuyển bớt môn sang ca khác) cho nhóm môn đang tranh chấp:{' '}
        <span className="font-mono">{diag.contending_exam_ids.join(', ')}</span>.
      </p>

      {/* SVG Min-Cut residual bottleneck diagram */}
      <svg viewBox="0 0 620 150" className="h-36 w-full rounded border border-hairline bg-canvas">
        <circle cx="48" cy="75" r="18" fill="#171717" />
        <text x="48" y="79" textAnchor="middle" fontSize="11" fill="#ffffff" className="font-mono">
          s
        </text>
        <circle cx="572" cy="75" r="18" fill="#171717" />
        <text x="572" y="79" textAnchor="middle" fontSize="11" fill="#ffffff" className="font-mono">
          t
        </text>

        {exams.map((eid, idx) => {
          const y = 24 + idx * (102 / Math.max(1, exams.length - 1 || 1))
          return (
            <g key={eid}>
              <line x1="66" y1="75" x2="188" y2={y} stroke="#0070f3" strokeWidth="1.5" />
              <rect x="188" y={y - 11} width="96" height="22" rx="4" fill="#fff1ed" stroke="#bf4520" />
              <text x="236" y={y + 4} textAnchor="middle" fontSize="10" className="font-mono fill-accent-focal">
                {eid}
              </text>
            </g>
          )
        })}

        {rooms.map((rid, idx) => {
          const y = 24 + idx * (102 / Math.max(1, rooms.length - 1 || 1))
          const ey = 24 + (idx % Math.max(1, exams.length)) * (102 / Math.max(1, exams.length - 1 || 1))
          return (
            <g key={rid}>
              {exams.length > 0 && (
                <line x1="284" y1={ey} x2="380" y2={y} stroke="#d4d4d4" strokeDasharray="3 3" />
              )}
              <rect x="380" y={y - 11} width="84" height="22" rx="4" fill="#fafafa" stroke="#bf4520" />
              <text x="422" y={y + 4} textAnchor="middle" fontSize="10" className="font-mono fill-ink-primary">
                {rid}
              </text>
              <line x1="464" y1={y} x2="554" y2="75" stroke="#bf4520" strokeWidth="2.2" />
            </g>
          )
        })}

        <line
          x1="335"
          y1="8"
          x2="335"
          y2="142"
          stroke="#bf4520"
          strokeWidth="1.5"
          strokeDasharray="5 4"
        />
        <text x="335" y="14" textAnchor="middle" fontSize="9" className="font-mono fill-accent-focal">
          Min-Cut (S*, T*)
        </text>
      </svg>
    </div>
  )
}
