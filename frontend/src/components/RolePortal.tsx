import { useMemo, useState } from 'react'
import { getExportUrl, lookupPersonal } from '../api/client'
import type { PersonalLookupResponse } from '../types/api'

export type UserRoleMode = 'admin' | 'lecturer' | 'student'

interface Props {
  role: 'lecturer' | 'student'
  runId: string | null
  datasetName: string
  isMock: boolean
  onLoadQuickDemo: () => void
  onOpen3DRoom?: (roomId: string, studentCode?: string | null) => void
  busy: boolean
}

export function RolePortal({
  role,
  runId,
  datasetName,
  isMock,
  onLoadQuickDemo,
  onOpen3DRoom,
  busy,
}: Props) {
  const [code, setCode] = useState('')
  const [selectedDay, setSelectedDay] = useState<number | 'all'>('all')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PersonalLookupResponse | null>(null)

  const isVju = datasetName.toLowerCase().includes('vju')
  const sampleCode =
    role === 'student' ? (isVju ? 'VJU_ANON_000000' : 'S000000') : isVju ? 'LEC_000' : 'LEC_00'

  const runSearch = async (targetCode: string) => {
    const clean = targetCode.trim()
    if (!runId || isMock || !clean) return
    setLoading(true)
    setError(null)
    try {
      const data = await lookupPersonal(runId, clean)
      setResult(data)
      if (role === 'lecturer' && data.invigilator_duties.length > 0) {
        setSelectedDay(data.invigilator_duties[0].day)
      } else {
        setSelectedDay('all')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tra cứu lịch lúc này')
    } finally {
      setLoading(false)
    }
  }

  const availableDays = useMemo(() => {
    if (!result) return []
    const days = new Set(result.invigilator_duties.map((d) => d.day))
    return Array.from(days).sort((a, b) => a - b)
  }, [result])

  const filteredDuties = useMemo(() => {
    if (!result) return []
    if (selectedDay === 'all') return result.invigilator_duties
    return result.invigilator_duties.filter((d) => d.day === selectedDay)
  }, [result, selectedDay])

  return (
    <section className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-ink-primary">
            {role === 'lecturer'
              ? 'Lịch coi thi của Giảng viên theo ngày'
              : 'Lịch thi cá nhân của Sinh viên / Học sinh'}
          </h2>
          <p className="text-sm text-ink-secondary">
            {role === 'lecturer'
              ? 'Nhập mã giảng viên và chọn ngày thi để xem hôm đó cần gác những ca nào, từ mấy giờ đến mấy giờ và tại phòng nào.'
              : 'Nhập mã sinh viên để xem danh sách các môn thi của bản thân, giờ thi chi tiết, số báo danh (SBD) và phòng thi.'}
          </p>
        </div>

        {isMock && (
          <button
            type="button"
            disabled={busy}
            onClick={onLoadQuickDemo}
            className="studio-tile h-10 rounded-lg bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {busy ? 'Đang nạp...' : 'Bật dữ liệu mẫu để tra cứu'}
          </button>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void runSearch(code)
        }}
        className="flex flex-wrap items-center gap-3"
      >
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={
            role === 'lecturer'
              ? `Nhập mã giảng viên (vd: ${sampleCode})`
              : `Nhập mã sinh viên (vd: ${sampleCode})`
          }
          className="h-10 w-72 rounded-lg border border-hairline-strong bg-canvas/80 px-3.5 font-mono text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
        />
        <button
          type="submit"
          disabled={!runId || isMock || loading || !code.trim()}
          className="studio-tile h-10 rounded-lg bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {loading
            ? 'Đang tìm...'
            : role === 'lecturer'
              ? 'Xem lịch gác thi'
              : 'Xem lịch thi của tôi'}
        </button>

        {!isMock && (
          <button
            type="button"
            onClick={() => {
              setCode(sampleCode)
              void runSearch(sampleCode)
            }}
            className="text-xs font-medium text-accent-primary hover:underline whitespace-nowrap"
          >
            Thử nhanh mã mẫu: <span className="font-mono">{sampleCode}</span>
          </button>
        )}
      </form>

      {isMock && (
        <p className="text-xs text-ink-muted">
          Bạn đang ở chế độ xem minh họa. Bấm{' '}
          <strong className="text-ink-primary">Bật dữ liệu mẫu để tra cứu</strong> hoặc{' '}
          <strong className="text-ink-primary">Dùng thử ngay</strong> ở trên để xem lịch thật.
        </p>
      )}

      {error && (
        <div className="rounded-xl border border-accent-focal/40 bg-accent-focal/10 p-3.5 text-xs text-accent-focal">
          {error}
        </div>
      )}

      {result && role === 'student' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
            <div className="text-sm text-ink-secondary">
              Sinh viên <span className="font-mono font-semibold text-ink-primary">{result.query}</span>
              {' · '}
              <span className="tabular-nums font-medium text-ink-primary">
                {result.student_exams.length} môn thi
              </span>
            </div>
            {runId && !isMock && result.student_exams.length > 0 && (
              <a
                href={getExportUrl(runId, 'pdf', result.query)}
                className="studio-tile inline-flex h-9 items-center rounded-lg border border-hairline-strong bg-canvas/70 px-3.5 text-xs font-medium text-ink-primary hover:border-accent-primary hover:text-accent-primary whitespace-nowrap"
              >
                Tải phiếu báo dự thi (.pdf)
              </a>
            )}
          </div>

          {result.student_exams.length === 0 ? (
            <p className="text-sm text-ink-muted">
              Không tìm thấy môn thi nào cho mã sinh viên{' '}
              <code className="font-mono text-ink-primary">{result.query}</code>.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-hairline bg-canvas/60">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline bg-canvas-elevated/80 text-ink-secondary">
                  <tr className="h-10">
                    <th className="px-4 font-semibold">Môn thi</th>
                    <th className="px-4 font-semibold">Số báo danh</th>
                    <th className="px-4 font-semibold">Ngày &amp; Ca thi</th>
                    <th className="px-4 font-semibold">Giờ thi</th>
                    <th className="px-4 font-semibold">Phòng thi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline font-mono tabular-nums">
                  {result.student_exams.map((ex) => (
                    <tr key={ex.exam_id} className="h-11 transition-colors hover:bg-canvas-elevated/45">
                      <td className="px-4 font-sans text-ink-primary">
                        <span className="font-mono font-semibold">{ex.course_code}</span>
                        {ex.course_name && (
                          <span className="ml-2 text-ink-secondary">{ex.course_name}</span>
                        )}
                      </td>
                      <td className="px-4 font-semibold text-accent-primary">
                        {ex.seat_number ?? '—'}
                      </td>
                      <td className="px-4 text-ink-primary">
                        {ex.slot_id !== null
                          ? `Ngày ${ex.day} · Ca ${ex.slot_in_day ?? (ex.slot_id % 3) + 1}`
                          : 'Chưa xếp ca'}
                      </td>
                      <td className="px-4 text-ink-primary">
                        {ex.time_window ?? `${ex.duration_minutes} phút`}
                      </td>
                      <td className="px-4 text-ink-primary">
                        <div className="flex items-center gap-2">
                          <span>
                            {ex.assigned_room ??
                              (ex.rooms.length > 0 ? ex.rooms.map((r) => r.room_id).join(', ') : 'Chưa chia phòng')}
                          </span>
                          {onOpen3DRoom && (ex.assigned_room || ex.rooms[0]?.room_id) && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpen3DRoom(ex.assigned_room ?? ex.rooms[0].room_id, result.query)
                              }
                              className="font-sans text-[11px] font-medium text-accent-primary hover:underline whitespace-nowrap"
                            >
                              Xem 3D →
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {result && role === 'lecturer' && (
        <div className="space-y-4 border-t border-hairline pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-ink-secondary">
              Giảng viên{' '}
              <span className="font-mono font-semibold text-ink-primary">{result.query}</span>
              {' · '}
              <span className="tabular-nums font-medium text-ink-primary">
                {filteredDuties.length} ca gác thi
                {selectedDay !== 'all' ? ` trong Ngày ${selectedDay}` : ' (tổng cộng)'}
              </span>
            </div>

            {availableDays.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedDay('all')}
                  className={`studio-tile rounded-md border px-2.5 py-1 text-xs font-medium ${
                    selectedDay === 'all'
                      ? 'border-accent-primary bg-accent-primary/15 text-accent-primary'
                      : 'border-hairline bg-canvas/60 text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  Tất cả các ngày
                </button>
                {availableDays.map((day, idx) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`studio-tile rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums ${
                      selectedDay === day
                        ? 'border-accent-primary bg-accent-primary/15 text-accent-primary'
                        : 'border-hairline bg-canvas/60 text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    Ngày {day}
                    {idx === 0 ? ' (Ngày đầu)' : ''}
                  </button>
                ))}
              </div>
            )}
          </div>

          {filteredDuties.length === 0 ? (
            <p className="text-sm text-ink-muted">
              Không có lịch gác thi nào trong ngày được chọn cho mã{' '}
              <code className="font-mono text-ink-primary">{result.query}</code>.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-hairline bg-canvas/60">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline bg-canvas-elevated/80 text-ink-secondary">
                  <tr className="h-10">
                    <th className="px-4 font-semibold">Ngày &amp; Ca gác</th>
                    <th className="px-4 font-semibold">Khung giờ (Từ – Đến)</th>
                    <th className="px-4 font-semibold">Phòng thi</th>
                    <th className="px-4 font-semibold">Môn thi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline font-mono tabular-nums">
                  {filteredDuties.map((d, idx) => (
                    <tr
                      key={`${d.slot_id}-${d.room_id}-${idx}`}
                      className="h-11 transition-colors hover:bg-canvas-elevated/45"
                    >
                      <td className="px-4 text-ink-primary">
                        Ngày {d.day} · Ca {d.slot_in_day ?? (d.slot_id % 3) + 1}
                      </td>
                      <td className="px-4 font-semibold text-accent-primary">
                        {d.time_window ?? `${d.duration_minutes ?? 90} phút`}
                      </td>
                      <td className="px-4 text-ink-primary">
                        <div className="flex items-center gap-2">
                          <span>{d.room_id}</span>
                          {onOpen3DRoom && (
                            <button
                              type="button"
                              onClick={() => onOpen3DRoom(d.room_id, null)}
                              className="font-sans text-[11px] font-medium text-accent-primary hover:underline whitespace-nowrap"
                            >
                              Sơ đồ 3D →
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-4 font-sans text-ink-primary">
                        <span className="font-mono font-semibold">{d.course_code ?? d.exam_id}</span>
                        {d.course_name && (
                          <span className="ml-2 text-ink-secondary">{d.course_name}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
