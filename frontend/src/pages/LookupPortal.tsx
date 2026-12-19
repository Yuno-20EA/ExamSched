import { useState } from 'react'
import { downloadProtectedExport, getExportUrl, lookupPersonal } from '../api/client'
import type { PersonalLookupResponse } from '../types/api'

interface Props {
  runId: string | null
  datasetName: string
  isMock: boolean
}

export function LookupPortal({ runId, datasetName, isMock }: Props) {
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PersonalLookupResponse | null>(null)

  const runSearch = async (targetCode: string) => {
    const clean = targetCode.trim()
    if (!runId || isMock || !clean) return
    setLoading(true)
    setError(null)
    try {
      const data = await lookupPersonal(runId, clean)
      setResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tra cứu lịch thi lúc này')
    } finally {
      setLoading(false)
    }
  }

  const isVjuDataset = datasetName.toLowerCase().includes('vju')
  const sampleStudent = isVjuDataset ? 'VJU_ANON_000000' : 'S000000'
  const sampleLecturer = isVjuDataset ? 'LEC_000' : 'LEC_00'

  return (
    <div className="space-y-6">
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink-primary">
            Tra cứu lịch thi &amp; coi thi cá nhân
          </h2>
          <p className="text-sm text-ink-secondary">
            Nhập mã sinh viên hoặc mã giảng viên để xem ngày giờ, số báo danh, phòng thi và nhiệm vụ
            coi thi chi tiết.
          </p>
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
            placeholder={`Ví dụ: ${sampleStudent} hoặc ${sampleLecturer}`}
            className="h-10 w-72 rounded-lg border border-hairline-strong bg-canvas/80 px-3.5 font-mono text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
          />
          <button
            type="submit"
            disabled={!runId || isMock || loading || !code.trim()}
            className="studio-tile h-10 rounded-lg bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loading ? 'Đang tìm...' : 'Xem lịch cá nhân'}
          </button>

          {!isMock && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span>Thử nhanh:</span>
              <button
                type="button"
                onClick={() => {
                  setCode(sampleStudent)
                  void runSearch(sampleStudent)
                }}
                className="font-mono text-accent-primary hover:underline whitespace-nowrap"
              >
                {sampleStudent}
              </button>
              <span aria-hidden="true">/</span>
              <button
                type="button"
                onClick={() => {
                  setCode(sampleLecturer)
                  void runSearch(sampleLecturer)
                }}
                className="font-mono text-accent-primary hover:underline whitespace-nowrap"
              >
                {sampleLecturer}
              </button>
            </div>
          )}
        </form>

        {isMock && (
          <p className="text-xs text-accent-warn">
            Bạn đang xem dữ liệu minh họa. Hãy bấm <strong>Dùng thử ngay</strong> hoặc{' '}
            <strong>Tải tệp lên</strong> ở đầu trang để kích hoạt tra cứu thật.
          </p>
        )}

        {error && (
          <div className="rounded-xl border border-accent-focal/40 bg-accent-focal/10 p-3 text-xs text-accent-focal">
            {error}
          </div>
        )}

        {result && (
          <div className="space-y-5 pt-2">
            {result.student_exams.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-ink-primary">
                  Lịch thi của sinh viên ({result.student_exams.length} môn)
                </h3>
                <div className="overflow-x-auto rounded-xl border border-hairline bg-canvas/60">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-hairline bg-canvas-elevated/80 text-ink-secondary">
                      <tr className="h-10">
                        <th className="px-4 font-semibold">Môn thi</th>
                        <th className="px-4 font-semibold">Số báo danh</th>
                        <th className="px-4 font-semibold">Ngày &amp; Giờ thi</th>
                        <th className="px-4 font-semibold">Phòng thi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline font-mono tabular-nums">
                      {result.student_exams.map((ex) => (
                        <tr key={ex.exam_id} className="h-10">
                          <td className="px-4 text-ink-primary">
                            {ex.course_code} ({ex.exam_id})
                          </td>
                          <td className="px-4 font-semibold text-accent-primary">
                            {ex.seat_number ?? '—'}
                          </td>
                          <td className="px-4 text-ink-primary">
                            {ex.slot_id !== null
                              ? `Ngày ${ex.day} · Ca ${ex.slot_in_day ?? (ex.slot_id % 3) + 1} (${ex.time_window ?? `${ex.duration_minutes} phút`})`
                              : 'Chưa xếp'}
                          </td>
                          <td className="px-4 text-ink-primary">
                            {ex.assigned_room ??
                              (ex.rooms.length > 0
                                ? ex.rooms
                                    .map((r) => `${r.room_id} (${r.assigned_students} SV)`)
                                    .join(', ')
                                : 'Chưa phân phòng')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {result.invigilator_duties.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-ink-primary">
                  Lịch coi thi của giảng viên ({result.invigilator_duties.length} buổi)
                </h3>
                <div className="overflow-x-auto rounded-xl border border-hairline bg-canvas/60">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-hairline bg-canvas-elevated/80 text-ink-secondary">
                      <tr className="h-10">
                        <th className="px-4 font-semibold">Ngày &amp; Ca</th>
                        <th className="px-4 font-semibold">Khung giờ</th>
                        <th className="px-4 font-semibold">Phòng thi</th>
                        <th className="px-4 font-semibold">Môn thi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline font-mono tabular-nums">
                      {result.invigilator_duties.map((d, idx) => (
                        <tr key={`${d.slot_id}-${d.room_id}-${idx}`} className="h-10">
                          <td className="px-4 text-ink-primary">
                            Ngày {d.day} · Ca {d.slot_in_day ?? (d.slot_id % 3) + 1}
                          </td>
                          <td className="px-4 font-semibold text-accent-primary">
                            {d.time_window ?? `${d.duration_minutes ?? 90} phút`}
                          </td>
                          <td className="px-4 text-ink-secondary">{d.room_id}</td>
                          <td className="px-4 text-ink-primary">{d.course_code ?? d.exam_id}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {result.student_exams.length === 0 && result.invigilator_duties.length === 0 && (
              <p className="text-sm text-ink-muted">
                Không tìm thấy lịch thi hoặc coi thi nào cho mã{' '}
                <code className="font-mono font-semibold text-ink-primary">{result.query}</code>.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Export section */}
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 space-y-3">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-ink-primary">Tải lịch về máy (Excel &amp; PDF)</h3>
          <p className="text-sm text-ink-secondary">
            Xuất toàn bộ danh sách lịch thi, phòng thi và phân công giám thị để in ấn hoặc gửi thông
            báo.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 pt-1">
          {runId && !isMock ? (
            <>
              <button
                type="button"
                onClick={() => {
                  void downloadProtectedExport(runId, 'xlsx').catch((err) =>
                    setError(err instanceof Error ? err.message : 'Không tải được tệp Excel.'),
                  )
                }}
                className="studio-tile rounded-md border border-hairline-strong bg-canvas px-4 py-2 text-xs font-medium text-ink-primary transition-colors hover:border-accent-primary hover:text-accent-primary whitespace-nowrap"
              >
                Tải bảng tổng hợp Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => {
                  void downloadProtectedExport(runId, 'pdf').catch((err) =>
                    setError(err instanceof Error ? err.message : 'Không tải được tệp PDF.'),
                  )
                }}
                className="studio-tile rounded-md border border-hairline-strong bg-canvas px-4 py-2 text-xs font-medium text-ink-primary transition-colors hover:border-accent-primary hover:text-accent-primary whitespace-nowrap"
              >
                Tải báo cáo lịch thi (.pdf)
              </button>
              {code.trim() && (
                <a
                  href={getExportUrl(runId, 'pdf', code.trim())}
                  className="studio-tile rounded-md bg-accent-primary px-4 py-2 text-xs font-semibold text-accent-on-primary transition-opacity hover:opacity-90 whitespace-nowrap"
                >
                  Tải thẻ dự thi cá nhân ({code.trim()}.pdf)
                </a>
              )}
            </>
          ) : (
            <span className="text-xs text-ink-muted">
              Hãy bấm <strong>Dùng thử bộ nhỏ</strong> hoặc tải dữ liệu lên để kích hoạt nút tải
              tệp Excel/PDF.
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
