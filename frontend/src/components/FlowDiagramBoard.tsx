import { useEffect, useState } from 'react'
import { getFlowDiagrams } from '../api/client'
import type { FlowDiagramResponse } from '../types/api'

type DiagramMode = 'students' | 'invigilators' | 'rooms'

interface Props {
  runId: string
  slotsPerDay?: number
}

export function FlowDiagramBoard({ runId }: Props) {
  const [mode, setMode] = useState<DiagramMode>('students')
  const [data, setData] = useState<FlowDiagramResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    void getFlowDiagrams(runId)
      .then((res) => {
        if (active) setData(res)
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Không tải được sơ đồ luồng.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [runId])

  const studentConflictsCount = data?.student_flows.filter((f) => !f.resolved).length ?? 0
  const invConflictsCount = data?.invigilator_flows.filter((f) => f.has_conflict).length ?? 0
  const roomDeficitCount = data?.room_bottlenecks.filter((f) => f.status === 'deficit').length ?? 0

  return (
    <section className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Sơ đồ luồng tránh trùng lịch (Dễ hiểu cho mọi người)
          </h2>
          <p className="max-w-2xl text-sm text-ink-secondary">
            Biểu diễn trực quan cách hệ thống tách các môn chung sinh viên, giữ giảng viên không bị
            trùng ca coi thi và phát hiện phòng thi sắp quá tải chỗ ngồi.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Chọn góc nhìn sơ đồ luồng"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-hairline bg-canvas/70 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'students'}
            onClick={() => setMode('students')}
            className={`studio-tile rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              mode === 'students'
                ? 'bg-accent-primary text-accent-on-primary'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Trùng ca sinh viên {studentConflictsCount > 0 ? `(${studentConflictsCount})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'invigilators'}
            onClick={() => setMode('invigilators')}
            className={`studio-tile rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              mode === 'invigilators'
                ? 'bg-accent-primary text-accent-on-primary'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Trùng lịch coi thi {invConflictsCount > 0 ? `(${invConflictsCount})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'rooms'}
            onClick={() => setMode('rooms')}
            className={`studio-tile rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              mode === 'rooms'
                ? 'bg-accent-primary text-accent-on-primary'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Luồng chia phòng {roomDeficitCount > 0 ? `(${roomDeficitCount})` : ''}
          </button>
        </div>
      </div>

      {loading && (
        <div className="rounded-xl border border-hairline bg-canvas/60 p-10 text-center text-sm text-ink-muted">
          Đang dựng sơ đồ luồng kiểm tra...
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-accent-focal/40 bg-accent-focal/10 p-4 text-xs text-accent-focal">
          {error}
        </div>
      )}

      {!loading && !error && data && mode === 'students' && (
        <StudentConflictDiagram flows={data.student_flows} slotsPerDay={data.slots_per_day} />
      )}

      {!loading && !error && data && mode === 'invigilators' && (
        <InvigilatorConflictDiagram flows={data.invigilator_flows} />
      )}

      {!loading && !error && data && mode === 'rooms' && (
        <RoomFlowDiagram bottlenecks={data.room_bottlenecks} />
      )}
    </section>
  )
}

function StudentConflictDiagram({
  flows,
  slotsPerDay,
}: {
  flows: FlowDiagramResponse['student_flows']
  slotsPerDay: number
}) {
  const [onlyConflicts, setOnlyConflicts] = useState(false)

  if (flows.length === 0) {
    return (
      <p className="rounded-xl border border-hairline bg-canvas/60 p-6 text-sm text-ink-muted">
        Hiện chưa có cặp môn nào trùng sinh viên trong dữ liệu đang mở.
      </p>
    )
  }

  const conflictFlows = flows.filter((f) => !f.resolved)
  const visibleFlows = onlyConflicts ? conflictFlows : flows

  const fmtSlot = (s: number | null) =>
    s === null ? 'Chưa xếp' : `N${Math.floor(s / slotsPerDay) + 1} C${(s % slotsPerDay) + 1}`

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-secondary">
          Mỗi hộp hiển thị một cặp môn có chung sinh viên — dễ kiểm tra xem hai môn đã được tách
          khác ca hay đang trùng giờ thi.
        </p>

        <div
          role="group"
          aria-label="Lọc cặp môn trùng ca"
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-hairline bg-canvas/70 p-1"
        >
          <button
            type="button"
            aria-pressed={!onlyConflicts}
            onClick={() => setOnlyConflicts(false)}
            className={`studio-tile rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              !onlyConflicts
                ? 'bg-accent-primary text-accent-on-primary'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Tất cả ({flows.length})
          </button>
          <button
            type="button"
            aria-pressed={onlyConflicts}
            onClick={() => setOnlyConflicts(true)}
            className={`studio-tile rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              onlyConflicts
                ? 'border border-accent-focal/60 bg-accent-focal/20 text-accent-focal'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Chỉ hiện cặp bị trùng ({conflictFlows.length})
          </button>
        </div>
      </div>

      {visibleFlows.length === 0 ? (
        <div className="rounded-xl border border-accent-ok/35 bg-accent-ok/10 p-6 text-center space-y-1">
          <p className="text-sm font-semibold text-accent-ok">
            Không có cặp môn nào bị trùng giờ thi
          </p>
          <p className="text-xs text-ink-secondary">
            Toàn bộ {flows.length} cặp môn có chung sinh viên đều đã được xếp vào các ca khác nhau.
          </p>
        </div>
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {visibleFlows.map((f) => {
            const isConflict = !f.resolved
            return (
              <div
                key={`${f.source_exam_id}-${f.target_exam_id}`}
                className={`rounded-xl border p-3.5 transition-colors ${
                  isConflict
                    ? 'border-accent-focal/50 bg-accent-focal/10'
                    : 'border-hairline bg-canvas/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono tabular-nums text-ink-secondary">
                    Chung <strong className="text-ink-primary">{f.shared_students}</strong> SV
                  </span>
                  <span
                    className={`font-semibold ${
                      isConflict ? 'text-accent-focal' : 'text-accent-ok'
                    }`}
                  >
                    {isConflict ? 'Đang trùng ca' : 'Đã tách an toàn'}
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  <div className="min-w-0 rounded-lg border border-hairline-strong bg-canvas-soft px-2.5 py-2">
                    <div className="truncate font-mono text-xs font-semibold text-ink-primary">
                      {f.source_code}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] tabular-nums text-accent-primary">
                      {fmtSlot(f.source_slot)}
                    </div>
                  </div>

                  <span
                    aria-hidden="true"
                    className={`inline-flex items-center justify-center ${
                      isConflict ? 'text-accent-focal' : 'text-accent-ok'
                    }`}
                  >
                    {isConflict ? (
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
                        <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
                        <path d="M3 6h10M3 10h10M11 3L5 13" strokeLinecap="round" />
                      </svg>
                    )}
                  </span>

                  <div className="min-w-0 rounded-lg border border-hairline-strong bg-canvas-soft px-2.5 py-2 text-right">
                    <div className="truncate font-mono text-xs font-semibold text-ink-primary">
                      {f.target_code}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] tabular-nums text-accent-primary">
                      {fmtSlot(f.target_slot)}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function InvigilatorConflictDiagram({
  flows,
}: {
  flows: FlowDiagramResponse['invigilator_flows']
}) {
  if (flows.length === 0) {
    return (
      <p className="rounded-xl border border-hairline bg-canvas/60 p-6 text-sm text-ink-muted">
        Chưa có dữ liệu phân công giám thị để kiểm tra luồng trùng lịch.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-secondary">
        Mỗi dòng cho thấy toàn bộ các ca coi thi của một giảng viên theo thứ tự thời gian — tự động
        đánh dấu nếu gác 2 phòng cùng lúc, rơi vào lịch bận hoặc gác đúng môn mình dạy.
      </p>
      <div className="space-y-2.5">
        {flows.map((inv) => (
          <div
            key={inv.invigilator_id}
            className={`rounded-xl border p-3.5 ${
              inv.has_conflict
                ? 'border-accent-focal/50 bg-accent-focal/10'
                : 'border-hairline bg-canvas/70'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-ink-primary">
                <span className="font-mono">{inv.invigilator_id}</span>
                {inv.name && inv.name !== inv.invigilator_id && (
                  <span className="ml-2 font-normal text-ink-secondary">{inv.name}</span>
                )}
              </div>
              <span
                className={`text-xs font-medium ${
                  inv.has_conflict ? 'text-accent-focal' : 'text-accent-ok'
                }`}
              >
                {inv.shift_count} ca ({inv.conflict_note})
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {inv.day_pairs.map((dp, i) => (
                <div key={`${dp.slot_id}-${dp.room_id}-${i}`} className="flex items-center gap-2">
                  <div className="rounded-lg border border-hairline-strong bg-canvas-soft px-2.5 py-1.5 text-[11px] font-mono tabular-nums">
                    <span className="font-semibold text-accent-primary">
                      N{dp.day} C{dp.slot_in_day}
                    </span>{' '}
                    <span className="text-ink-primary">{dp.room_id}</span>{' '}
                    <span className="text-ink-muted">({dp.course_code})</span>
                  </div>
                  {i < inv.day_pairs.length - 1 && (
                    <span aria-hidden="true" className="text-ink-muted">
                      /
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function RoomFlowDiagram({
  bottlenecks,
}: {
  bottlenecks: FlowDiagramResponse['room_bottlenecks']
}) {
  if (bottlenecks.length === 0) {
    return (
      <p className="rounded-xl border border-hairline bg-canvas/60 p-6 text-sm text-ink-muted">
        Chưa có kết quả chia phòng thi để vẽ sơ đồ luồng chỗ ngồi.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-secondary">
        Theo dõi luồng từ <strong>Môn thi, tổng số ghế cần, đến sức chứa đáp ứng</strong> ở từng ca
        để nhận biết ngay ca nào đủ chỗ, ca nào gần đầy hoặc đang thiếu ghế.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {bottlenecks.map((b) => {
          const pct = b.total_demand > 0 ? Math.min(100, Math.round((b.max_flow_value / b.total_demand) * 100)) : 100
          const color =
            b.status === 'deficit'
              ? 'text-accent-focal'
              : b.status === 'tight'
                ? 'text-accent-warn'
                : 'text-accent-ok'
          const barBg =
            b.status === 'deficit'
              ? 'bg-accent-focal'
              : b.status === 'tight'
                ? 'bg-accent-warn'
                : 'bg-accent-ok'
          const label =
            b.status === 'deficit'
              ? `Thiếu ${b.seat_deficit} ghế`
              : b.status === 'tight'
                ? 'Gần đầy phòng'
                : 'Đủ chỗ ngồi'
          return (
            <div
              key={b.slot_id}
              className="rounded-xl border border-hairline bg-canvas/70 p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold text-ink-primary">
                  Ngày {b.day}, Ca {b.slot_in_day}
                </span>
                <span className={`text-xs font-semibold ${color}`}>{label}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-ink-secondary">
                <span>{b.contending_exams.length} môn</span>
                <span aria-hidden="true">/</span>
                <span>Cần {b.total_demand} ghế</span>
                <span aria-hidden="true">/</span>
                <span>Xếp được {b.max_flow_value}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-hairline/50">
                <div
                  className={`h-full w-full origin-left transition-transform duration-300 ${barBg}`}
                  style={{ transform: `scaleX(${pct / 100})` }}
                />
              </div>
              <div className="text-[11px] text-ink-muted">
                Phòng liên quan: <span className="font-mono text-ink-secondary">{b.saturated_rooms.join(', ') || '—'}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
