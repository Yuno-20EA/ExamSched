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
  return (
    <div className="space-y-4 rounded-lg border border-hairline bg-canvas-soft p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold">
            Phân công Cán bộ coi thi Cân bằng tải (Luồng có cận dưới &amp; Hopcroft–Karp, F4)
          </h2>
          <p className="text-xs text-ink-secondary">
            Đảm bảo giảng viên không coi môn mình dạy, không trùng giờ và cân bằng số ca giữa các
            cán bộ.
          </p>
        </div>
        <button
          type="button"
          disabled={!hasRooms || busy}
          onClick={onAssignInvigilators}
          className="rounded bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
        >
          Phân công Giám thị (F4)
        </button>
      </div>

      {!invigilators && (
        <p className="text-xs text-ink-muted">
          Chưa chạy phân công giám thị. Hãy hoàn thành bước Phân phòng trước.
        </p>
      )}

      {invigilators && !invigilators.is_feasible && (
        <div className="rounded border border-accent-focal/40 bg-red-50/40 p-3 text-xs text-accent-focal">
          Không đủ cán bộ coi thi hợp lệ đáp ứng cận tải hoặc lịch rảnh hiện tại.
        </div>
      )}

      {invigilators && invigilators.is_feasible && (
        <>
          <div className="flex flex-wrap gap-3 text-xs font-mono">
            <span className="rounded border border-hairline bg-canvas px-3 py-1">
              Min ca: <strong>{invigilators.min_load}</strong>
            </span>
            <span className="rounded border border-hairline bg-canvas px-3 py-1">
              Max ca: <strong>{invigilators.max_load}</strong>
            </span>
            <span className="rounded border border-hairline bg-canvas px-3 py-1">
              Thời gian: <strong>{invigilators.solve_time_ms.toFixed(1)} ms</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {Object.entries(invigilators.load_per_invigilator)
              .slice(0, 24)
              .map(([id, load]) => (
                <div
                  key={id}
                  className="flex items-center justify-between rounded border border-hairline bg-canvas px-3 py-1.5 font-mono text-xs"
                >
                  <span className="truncate">{id}</span>
                  <span className="font-semibold text-accent-primary tabular-nums">{load} ca</span>
                </div>
              ))}
          </div>

          <div className="max-h-60 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-hairline bg-canvas-soft text-ink-muted">
                <tr>
                  <th className="py-2 pr-4">Ca thi</th>
                  <th className="py-2 pr-4">Phòng thi</th>
                  <th className="py-2 pr-4">Môn thi</th>
                  <th className="py-2">Cán bộ coi thi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline font-mono tabular-nums">
                {invigilators.assignments.slice(0, 80).map((a, idx) => (
                  <tr key={`${a.slot_id}-${a.room_id}-${a.exam_id}-${idx}`} className="h-9">
                    <td className="pr-4">Ca {a.slot_id + 1}</td>
                    <td className="pr-4">{a.room_id}</td>
                    <td className="pr-4">{a.exam_id}</td>
                    <td className="font-semibold text-accent-primary">{a.invigilator_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
