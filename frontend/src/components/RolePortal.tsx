import { useState } from 'react'
import { AlertTriangle, Loader2, Lock, Search } from 'lucide-react'
import { lookupPersonal } from '../api/client'
import type { PersonalLookupResponse } from '../types/api'
import { ExamScheduleShowcase } from './ExamScheduleShowcase'

interface Props {
  runId: string | null
  datasetName: string
  isDemo: boolean
  isMock: boolean
  onOpen3DRoom?: (roomId: string, studentCode?: string | null) => void
  lightingControl?: React.ReactNode
}

export function RolePortal({
  runId,
  datasetName,
  isDemo,
  isMock,
  onOpen3DRoom,
  lightingControl,
}: Props) {
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PersonalLookupResponse | null>(null)

  const isVju = datasetName.toLowerCase().includes('vju')
  const sampleCode = isVju ? 'VJU_ANON_000000' : 'S000000'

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

  return (
    <section className="space-y-8 pt-4">
      {/* Calm, Student-only Left-aligned Hero */}
      <div className="relative space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="font-mono text-xs font-medium tracking-[0.14em] text-accent-primary">
            TRA CỨU LỊCH THI CÁ NHÂN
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
            Nhập mã sinh viên để xem riêng ngày thi, giờ thi, số báo danh và vị trí ghế của bạn.
            Mọi thông tin cá nhân khác và danh sách thí sinh khác đều được ẩn hoàn toàn.
          </p>
        </div>

        <div className="space-y-3">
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
                aria-label="Mã sinh viên"
                placeholder="Nhập mã sinh viên của bạn"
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
              <span>{loading ? 'Đang tìm...' : 'Xem lịch thi'}</span>
            </button>

            {isDemo && !isMock && (
              <button
                type="button"
                onClick={() => {
                  setCode(sampleCode)
                  void runSearch(sampleCode)
                }}
                className="text-sm text-ink-secondary transition-colors hover:text-ink-primary whitespace-nowrap"
              >
                Thử mã minh họa{' '}
                <span className="font-mono font-semibold text-accent-primary hover:underline">
                  {sampleCode}
                </span>
              </button>
            )}
          </form>

          <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
            <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>Chế độ Sinh viên chỉ hiển thị đúng lịch thi gắn với mã số được nhập.</span>
          </p>
        </div>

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

      {/* Personal-only 2-Column Exam Schedule Showcase */}
      {result && (
        <ExamScheduleShowcase
          role="student"
          result={result}
          runId={runId}
          isMock={isMock}
          onOpen3DRoom={onOpen3DRoom}
        />
      )}
    </section>
  )
}
