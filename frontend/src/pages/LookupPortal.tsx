import { useState } from 'react'
import { getExportUrl, lookupPersonal } from '../api/client'
import type { PersonalLookupResponse } from '../types/api'

interface Props {
  runId: string | null
  isMock: boolean
}

export function LookupPortal({ runId, isMock }: Props) {
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PersonalLookupResponse | null>(null)

  const handleSearch = async () => {
    if (!runId || isMock || !code.trim()) return
    setLoading(true)
    setError(null)
    try {
      const data = await lookupPersonal(runId, code.trim())
      setResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tra cứu lịch thi')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-hairline bg-canvas-soft p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold">Cổng Tra cứu Lịch thi Cá nhân (F5)</h2>
          <p className="text-xs text-ink-secondary">
            Nhập mã sinh viên (ví dụ <code className="font-mono">S000000</code> ở Demo nhỏ hoặc{' '}
            <code className="font-mono">VJU_ANON_000000</code>) hoặc mã giảng viên (
            <code className="font-mono">LEC_00</code>).
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Mã sinh viên hoặc giảng viên..."
            className="w-72 rounded border border-hairline bg-canvas px-3 py-2 font-mono text-xs focus:border-accent-primary focus:outline-none"
          />
          <button
            type="button"
            disabled={!runId || isMock || loading || !code.trim()}
            onClick={handleSearch}
            className="rounded bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {loading ? 'Đang tìm...' : 'Tra cứu'}
          </button>
        </div>

        {isMock && (
          <p className="text-xs text-amber-700">
            Đang ở chế độ Mock Preview. Hãy bấm <strong>Tải Demo / Upload</strong> để kích hoạt
            tra cứu và xuất báo cáo thật từ FastAPI.
          </p>
        )}

        {error && (
          <div className="rounded border border-accent-focal/40 bg-red-50/40 p-3 text-xs text-accent-focal">
            {error}
          </div>
        )}

        {result && (
          <div className="space-y-4 pt-2">
            {result.student_exams.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Lịch thi Sinh viên ({result.student_exams.length} môn)
                </h3>
                <table className="mt-2 w-full text-left text-xs">
                  <thead className="border-b border-hairline text-ink-muted">
                    <tr>
                      <th className="py-2 pr-4">Môn thi</th>
                      <th className="py-2 pr-4">Ngày / Ca</th>
                      <th className="py-2 pr-4">Thời lượng</th>
                      <th className="py-2">Phòng thi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline font-mono">
                    {result.student_exams.map((ex) => (
                      <tr key={ex.exam_id} className="h-9">
                        <td className="pr-4">
                          {ex.exam_id} ({ex.course_code})
                        </td>
                        <td className="pr-4">
                          {ex.slot_id !== null ? `Ngày ${ex.day} · Ca ${ex.slot_id + 1}` : 'Chưa xếp'}
                        </td>
                        <td className="pr-4">{ex.duration_minutes} phút</td>
                        <td>
                          {ex.rooms.length > 0
                            ? ex.rooms.map((r) => `${r.room_id} (${r.assigned_students})`).join(', ')
                            : 'Chưa phân phòng'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {result.invigilator_duties.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Lịch coi thi Giảng viên ({result.invigilator_duties.length} ca)
                </h3>
                <table className="mt-2 w-full text-left text-xs">
                  <thead className="border-b border-hairline text-ink-muted">
                    <tr>
                      <th className="py-2 pr-4">Ngày / Ca</th>
                      <th className="py-2 pr-4">Phòng thi</th>
                      <th className="py-2">Môn thi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline font-mono">
                    {result.invigilator_duties.map((d, idx) => (
                      <tr key={`${d.slot_id}-${d.room_id}-${idx}`} className="h-9">
                        <td className="pr-4">
                          Ngày {d.day} · Ca {d.slot_id + 1}
                        </td>
                        <td className="pr-4">{d.room_id}</td>
                        <td>{d.exam_id}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {result.student_exams.length === 0 && result.invigilator_duties.length === 0 && (
              <p className="text-xs text-ink-muted">
                Không tìm thấy lịch thi hoặc coi thi cho mã <code className="font-mono">{result.query}</code>.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Export section */}
      <div className="rounded-lg border border-hairline bg-canvas-soft p-6 space-y-3">
        <h3 className="text-sm font-semibold">Xuất Biểu mẫu Hành chính (OpenPyXL &amp; ReportLab)</h3>
        <div className="flex flex-wrap gap-3">
          {runId && !isMock ? (
            <>
              <a
                href={getExportUrl(runId, 'xlsx')}
                className="rounded border border-hairline bg-canvas px-4 py-2 text-xs font-medium text-ink-primary hover:border-accent-primary"
              >
                Tải Lịch tổng thể (.xlsx)
              </a>
              <a
                href={getExportUrl(runId, 'pdf')}
                className="rounded border border-hairline bg-canvas px-4 py-2 text-xs font-medium text-ink-primary hover:border-accent-primary"
              >
                Tải Báo cáo Lịch thi (.pdf)
              </a>
              {code.trim() && (
                <a
                  href={getExportUrl(runId, 'pdf', code.trim())}
                  className="rounded bg-ink-primary px-4 py-2 text-xs font-medium text-white hover:opacity-90"
                >
                  Tải Thẻ dự thi ({code.trim()}.pdf)
                </a>
              )}
            </>
          ) : (
            <span className="text-xs text-ink-muted">
              Cần khởi tạo một phiên chạy thật để kích hoạt nút tải xuống Excel/PDF.
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
