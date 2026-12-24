import { useState } from 'react'
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Search,
} from 'lucide-react'
import { downloadProtectedExport, getExportUrl, lookupPersonal } from '../api/client'
import { ExamScheduleShowcase } from '../components/ExamScheduleShowcase'
import type { PersonalLookupResponse } from '../types/api'

interface Props {
  runId: string | null
  datasetName: string
  isMock: boolean
  onOpen3DRoom?: (roomId: string, studentCode?: string | null) => void
}

export function LookupPortal({ runId, datasetName, isMock, onOpen3DRoom }: Props) {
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
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Tra cứu lịch thi &amp; coi thi cá nhân
          </h2>
          <p className="text-sm text-ink-secondary">
            Nhập mã sinh viên hoặc mã giảng viên để xem bố cục thẻ lịch thi mới, kiểm tra trùng giờ,
            mở phòng 3D hoặc tải lịch `.ics` và phiếu `.pdf`.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void runSearch(code)
          }}
          className="flex flex-wrap items-center gap-3"
        >
          <div className="relative w-full sm:w-80">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={`Ví dụ: ${sampleStudent} hoặc ${sampleLecturer}`}
              className="h-11 w-full rounded-xl border border-hairline-strong bg-canvas/80 pl-10 pr-3.5 font-mono text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!runId || isMock || loading || !code.trim()}
            className="studio-tile inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-accent-primary px-5 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Search className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{loading ? 'Đang tìm...' : 'Xem lịch cá nhân'}</span>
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
                className="font-mono font-semibold text-accent-primary hover:underline whitespace-nowrap"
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
                className="font-mono font-semibold text-accent-primary hover:underline whitespace-nowrap"
              >
                {sampleLecturer}
              </button>
            </div>
          )}
        </form>

        {isMock && (
          <p className="text-xs text-accent-warn">
            Bạn đang xem dữ liệu minh họa. Hãy tạo dữ liệu mẫu hoặc tải tệp ở Bước 1 để kích hoạt
            tra cứu thật.
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-accent-focal/40 bg-accent-focal/10 p-3 text-xs text-accent-focal"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Synchronized 2-Column Showcase Results */}
      {result && (
        <div className="space-y-6">
          {result.student_exams.length > 0 && (
            <ExamScheduleShowcase
              role="student"
              result={result}
              runId={runId}
              isMock={isMock}
              onOpen3DRoom={onOpen3DRoom}
            />
          )}

          {result.invigilator_duties.length > 0 && (
            <ExamScheduleShowcase
              role="lecturer"
              result={result}
              runId={runId}
              isMock={isMock}
              onOpen3DRoom={onOpen3DRoom}
            />
          )}

          {result.student_exams.length === 0 && result.invigilator_duties.length === 0 && (
            <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 text-sm text-ink-secondary">
              Không tìm thấy lịch thi hoặc coi thi nào cho mã{' '}
              <code className="font-mono font-semibold text-ink-primary">{result.query}</code>.
            </div>
          )}
        </div>
      )}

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
                className="studio-tile inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas px-4 py-2 text-xs font-medium text-ink-primary transition-colors hover:border-accent-primary hover:text-accent-primary whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Tải bảng tổng hợp Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void downloadProtectedExport(runId, 'pdf').catch((err) =>
                    setError(err instanceof Error ? err.message : 'Không tải được tệp PDF.'),
                  )
                }}
                className="studio-tile inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas px-4 py-2 text-xs font-medium text-ink-primary transition-colors hover:border-accent-primary hover:text-accent-primary whitespace-nowrap shrink-0"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Tải báo cáo lịch thi (.pdf)</span>
              </button>
              {code.trim() && (
                <a
                  href={getExportUrl(runId, 'pdf', code.trim())}
                  className="studio-tile inline-flex items-center gap-1.5 rounded-full bg-accent-primary px-4 py-2 text-xs font-semibold text-accent-on-primary transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Tải thẻ dự thi cá nhân ({code.trim()}.pdf)</span>
                </a>
              )}
            </>
          ) : (
            <span className="text-xs text-ink-muted">
              Hãy tạo dữ liệu mẫu ở Bước 1 để kích hoạt nút tải tệp Excel/PDF.
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
