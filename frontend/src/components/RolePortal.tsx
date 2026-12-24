import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Database,
  GraduationCap,
  Loader2,
  Search,
  UserCheck,
} from 'lucide-react'
import { lookupPersonal } from '../api/client'
import type { PersonalLookupResponse } from '../types/api'
import { ExamScheduleShowcase } from './ExamScheduleShowcase'

interface Props {
  role: 'lecturer' | 'student'
  onRoleChange: (nextRole: 'student' | 'lecturer') => void
  runId: string | null
  datasetName: string
  isMock: boolean
  onLoadQuickDemo: () => void
  onOpen3DRoom?: (roomId: string, studentCode?: string | null) => void
  busy: boolean
  lightingControl?: React.ReactNode
}

export function RolePortal({
  role,
  onRoleChange,
  runId,
  datasetName,
  isMock,
  onLoadQuickDemo,
  onOpen3DRoom,
  busy,
  lightingControl,
}: Props) {
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PersonalLookupResponse | null>(null)

  const isVju = datasetName.toLowerCase().includes('vju')
  const sampleCode =
    role === 'student' ? (isVju ? 'VJU_ANON_000000' : 'S000000') : isVju ? 'LEC_000' : 'LEC_00'

  const contextLabel = useMemo(() => {
    const clean = datasetName.trim()
    if (!clean || isMock) return 'Học kỳ hiện hành'
    return isVju ? 'Dữ liệu học kỳ VJU' : clean.replace(/[_-]+/g, ' ')
  }, [datasetName, isMock, isVju])

  const runSearch = async (targetCode: string) => {
    const clean = targetCode.trim()
    if (!runId || isMock || !clean) return
    setLoading(true)
    setError(null)
    try {
      const data = await lookupPersonal(runId, clean)
      setResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tra cứu lịch lúc này')
    } finally {
      setLoading(false)
    }
  }

  const handleSwitchRole = (nextRole: 'student' | 'lecturer') => {
    if (nextRole === role) return
    onRoleChange(nextRole)
    setCode('')
    setResult(null)
    setError(null)
  }

  return (
    <section className="space-y-8 pt-2">
      {/* Left-aligned Hero with integrated lookup */}
      <div className="relative space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="font-mono text-xs font-medium tracking-[0.14em] text-accent-primary uppercase">
            {contextLabel}
          </p>
          {lightingControl && <div className="shrink-0">{lightingControl}</div>}
        </div>

        <div className="max-w-3xl space-y-3.5">
          <h1
            className="font-display font-bold tracking-tight text-ink-primary leading-[1.06]"
            style={{ fontSize: 'clamp(2.35rem, 4.8vw, 3.65rem)' }}
          >
            Biết mình thi gì, ở đâu, lúc nào.
          </h1>
          <p className="max-w-xl text-sm sm:text-base leading-relaxed text-ink-secondary">
            {role === 'student'
              ? 'Nhập mã sinh viên để xem ngày thi, giờ thi, số báo danh và phòng thi 3D. Lưu lịch nhanh hoặc tải phiếu báo dự thi ngay tại đây.'
              : 'Nhập mã giảng viên để xem lịch coi thi theo từng ngày, khung giờ, phòng thi 3D và lưu vào lịch cá nhân.'}
          </p>
        </div>

        {/* Role Switcher directly above the lookup input */}
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Chọn đối tượng tra cứu"
              className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas-soft/80 p-1"
            >
              <button
                type="button"
                aria-pressed={role === 'student'}
                onClick={() => handleSwitchRole('student')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  role === 'student'
                    ? 'bg-ink-primary text-canvas'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <GraduationCap className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>Sinh viên</span>
              </button>
              <button
                type="button"
                aria-pressed={role === 'lecturer'}
                onClick={() => handleSwitchRole('lecturer')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  role === 'lecturer'
                    ? 'bg-ink-primary text-canvas'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>Giảng viên</span>
              </button>
            </div>

            {isMock && (
              <button
                type="button"
                disabled={busy}
                onClick={onLoadQuickDemo}
                className="studio-tile inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-accent-primary/50 bg-accent-primary/15 px-3.5 text-xs font-semibold text-accent-primary hover:bg-accent-primary/25 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.8} aria-hidden="true" />
                ) : (
                  <Database className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                )}
                <span>{busy ? 'Đang nạp...' : 'Bật dữ liệu mẫu'}</span>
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
            <div className="relative w-full sm:w-[340px]">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                aria-label={role === 'student' ? 'Mã sinh viên' : 'Mã giảng viên'}
                placeholder={sampleCode}
                className="h-12 w-full rounded-xl border border-hairline-strong bg-canvas-soft/85 pl-11 pr-4 font-mono text-sm text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={!runId || isMock || loading || !code.trim()}
              className="studio-tile inline-flex h-12 items-center justify-center gap-2 rounded-full bg-accent-primary px-6 text-sm font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {loading && (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" strokeWidth={2} aria-hidden="true" />
              )}
              <span>
                {loading
                  ? 'Đang tìm...'
                  : role === 'lecturer'
                    ? 'Xem lịch coi thi'
                    : 'Xem lịch thi'}
              </span>
            </button>

            {!isMock && (
              <button
                type="button"
                onClick={() => {
                  setCode(sampleCode)
                  void runSearch(sampleCode)
                }}
                className="text-sm text-ink-secondary transition-colors hover:text-ink-primary whitespace-nowrap"
              >
                Thử mã mẫu{' '}
                <span className="font-mono font-semibold text-accent-primary hover:underline">
                  {sampleCode}
                </span>
              </button>
            )}
          </form>
        </div>

        {isMock && (
          <p className="text-xs text-ink-muted">
            Hệ thống đang hiển thị khung minh họa. Bấm{' '}
            <strong className="text-ink-primary">Bật dữ liệu mẫu</strong> để tra cứu dữ liệu thật.
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-accent-focal/40 bg-accent-focal/10 px-4 py-3 text-xs text-accent-focal"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Asymmetric 2-Column Exam Schedule Showcase */}
      {result ? (
        <ExamScheduleShowcase
          role={role}
          result={result}
          runId={runId}
          isMock={isMock}
          onOpen3DRoom={onOpen3DRoom}
        />
      ) : (
        !isMock && (
          <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/60 p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-ink-primary">
                  Sẵn sàng tra cứu lịch {role === 'student' ? 'thi cá nhân' : 'coi thi theo ngày'}
                </p>
                <p className="text-xs text-ink-secondary">
                  Sau khi nhập mã, môn thi kế tiếp, kiểm tra trùng giờ và danh sách các ca còn lại
                  sẽ hiện ngay thành bố cục 2 cột bên dưới.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCode(sampleCode)
                  void runSearch(sampleCode)
                }}
                className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas/70 px-4 text-xs font-medium text-ink-primary hover:border-accent-primary hover:text-accent-primary whitespace-nowrap shrink-0"
              >
                <Search className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Xem thử mã {sampleCode}</span>
              </button>
            </div>
          </div>
        )
      )}
    </section>
  )
}
