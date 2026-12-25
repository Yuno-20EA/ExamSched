import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Eye,
  HelpCircle,
  Loader2,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react'
import {
  allocateRooms,
  assignInvigilators,
  createDemoRun,
  fetchProofQueue,
  getConflictGraph,
  getFlowDiagrams,
  getPublicActiveRun,
  getRun,
  logoutTeacherSession,
  rescheduleMpp,
  scheduleRun,
} from './api/client'
import { BrandLogo } from './components/BrandLogo'
import { ConflictGraphView } from './components/ConflictGraphView'
import { FlowDiagramBoard } from './components/FlowDiagramBoard'
import { GuideDrawer } from './components/GuideDrawer'
import { InvigilatorTable } from './components/InvigilatorTable'
import { MinCutAlertPanel } from './components/MinCutAlertPanel'
import { OwnerSettingsPanel } from './components/OwnerSettingsPanel'
import { RolePortal } from './components/RolePortal'
import { ScheduleMatrix } from './components/ScheduleMatrix'
import { StudioAtmosphere, type StudioPreset } from './components/StudioAtmosphere'
import { StudioLightingPanel } from './components/StudioLightingPanel'
import { TeacherAllocationStudio } from './components/TeacherAllocationStudio'
import { MOCK_RUN } from './mocks/sampleRun'
import { LookupPortal } from './pages/LookupPortal'
import type {
  AutoAllocateResponse,
  ColoringAlgorithm,
  ConflictGraphPreview,
  FlowDiagramResponse,
  PerturbationResponse,
  RunStatusResponse,
  TeacherSessionInfo,
} from './types/api'

const TeacherAuthModal = lazy(() =>
  import('./components/TeacherAuthModal').then((m) => ({ default: m.TeacherAuthModal })),
)
const Classroom3DView = lazy(() =>
  import('./components/Classroom3DView').then((m) => ({ default: m.Classroom3DView })),
)

type TeacherTabKey = 'allocate' | 'conflicts' | 'rooms' | 'settings'

const TEACHER_TABS: Array<{ key: TeacherTabKey; label: string }> = [
  { key: 'allocate', label: 'Tự phân phòng' },
  { key: 'conflicts', label: 'Lịch & Xung đột' },
  { key: 'rooms', label: 'Phòng 3D & Xuất' },
  { key: 'settings', label: 'Cài đặt' },
]

const ALGORITHM_OPTIONS: Array<{
  value: ColoringAlgorithm
  label: string
  mathName: string
  description: string
}> = [
  {
    value: 'sa_kempe',
    label: 'Tốt nhất (Khuyên dùng)',
    mathName: 'SA + Chuỗi Kempe',
    description: 'Giảm tối đa sinh viên phải thi sát giờ',
  },
  {
    value: 'dsatur',
    label: 'Nhanh & cân bằng',
    mathName: 'DSATUR',
    description: 'Ưu tiên xếp trước môn trùng nhiều nhất',
  },
  {
    value: 'welsh_powell',
    label: 'Đơn giản & nhanh',
    mathName: 'Welsh–Powell',
    description: 'Xếp lần lượt theo số lượng môn trùng',
  },
  {
    value: 'exact_bnb',
    label: 'Chính xác tuyệt đối',
    mathName: 'Branch & Bound',
    description: 'Chứng minh tối ưu cho bộ dữ liệu nhỏ',
  },
]

function AlgorithmPicker({
  value,
  onChange,
}: {
  value: ColoringAlgorithm
  onChange: (next: ColoringAlgorithm) => void
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const activeOption = ALGORITHM_OPTIONS.find((o) => o.value === value) ?? ALGORITHM_OPTIONS[0]

  useEffect(() => {
    if (!open) return
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-hairline-strong bg-canvas px-3 text-xs text-ink-primary transition-colors hover:border-accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/70"
      >
        <span className="font-semibold">{activeOption.label}</span>
        <span className="hidden text-[11px] text-ink-muted sm:inline">
          ({activeOption.mathName})
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.9}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Chọn cách xếp ca thi"
          className="absolute left-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-xl border border-hairline-strong bg-canvas-elevated p-1.5 shadow-2xl"
        >
          {ALGORITHM_OPTIONS.map((opt) => {
            const selected = opt.value === value
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(opt.value)
                  setOpen(false)
                }}
                className={`flex w-full items-start justify-between gap-2 rounded-lg px-3 py-2.5 text-left transition-colors ${
                  selected
                    ? 'bg-accent-primary/15 text-ink-primary'
                    : 'text-ink-primary hover:bg-canvas-soft/80'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-semibold">{opt.label}</span>
                    <span className="font-mono text-[10.5px] text-ink-muted">
                      {opt.mathName}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-secondary">{opt.description}</p>
                </div>
                {selected && (
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-accent-primary"
                    strokeWidth={2.2}
                    aria-hidden="true"
                  />
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

const PRESET_DEFAULT_BRIGHTNESS: Record<StudioPreset, number> = {
  morning: 78,
  storm: 36,
  afternoon: 100,
  sunset: 64,
  night: 22,
}

function getInitialPreset(): StudioPreset {
  try {
    const saved = localStorage.getItem('examsched-studio-preset')
    if (
      saved === 'night' ||
      saved === 'morning' ||
      saved === 'afternoon' ||
      saved === 'sunset' ||
      saved === 'storm'
    ) {
      return saved
    }
  } catch {
    // Ignore storage restriction
  }
  return 'sunset'
}

function getInitialBrightness(preset: StudioPreset): number {
  try {
    const raw = localStorage.getItem('examsched-studio-brightness')
    if (raw) {
      const n = Number(raw)
      if (Number.isFinite(n) && n >= 10 && n <= 100) return n
    }
  } catch {
    // Ignore storage restriction
  }
  return PRESET_DEFAULT_BRIGHTNESS[preset]
}

function formatFriendlyError(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback
  const msg = err.message.trim()
  if (msg.includes('Failed to fetch') || msg.includes('NetworkError')) {
    return 'Không kết nối được với máy chủ xử lý. Vui lòng thử lại sau vài giây.'
  }
  return msg
}

export function App() {
  const [preset, setPreset] = useState<StudioPreset>(getInitialPreset)
  const [brightness, setBrightness] = useState<number>(() =>
    getInitialBrightness(getInitialPreset()),
  )

  // Clean 2-role state: Student (default) vs Verified Teacher
  const [teacherSession, setTeacherSession] = useState<TeacherSessionInfo | null>(null)
  const [teacherAuthOpen, setTeacherAuthOpen] = useState(false)
  const [teacherPreviewStudent, setTeacherPreviewStudent] = useState(false)
  const [teacherTab, setTeacherTab] = useState<TeacherTabKey>('allocate')
  const [pendingProofCount, setPendingProofCount] = useState(0)

  // Focused privacy-masked 3D seat view opened from a Student's own exam card
  const [studentRoomFocus, setStudentRoomFocus] = useState<{
    roomId: string
    studentCode: string
  } | null>(null)

  const [guideOpen, setGuideOpen] = useState(false)
  const [run, setRun] = useState<RunStatusResponse>(MOCK_RUN)
  const [publishedRunId, setPublishedRunId] = useState<string | null>(null)
  const [isMock, setIsMock] = useState(true)
  const [flowData, setFlowData] = useState<FlowDiagramResponse | null>(null)
  const [flowLoading, setFlowLoading] = useState(false)
  const [graphPreview, setGraphPreview] = useState<ConflictGraphPreview | null>(null)
  const [minWeight, setMinWeight] = useState(1)
  const [algorithm, setAlgorithm] = useState<ColoringAlgorithm>('sa_kempe')
  const [maxSlots, setMaxSlots] = useState(20)
  const [preassignedSlots, setPreassignedSlots] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)

  const isTeacherWorkspace = Boolean(teacherSession) && !teacherPreviewStudent

  useEffect(() => {
    document.documentElement.dataset.theme = preset
    try {
      localStorage.setItem('examsched-studio-preset', preset)
    } catch {
      // Ignore storage restriction
    }
  }, [preset])

  useEffect(() => {
    document.documentElement.style.setProperty('--studio-brightness', String(brightness / 100))
    try {
      localStorage.setItem('examsched-studio-brightness', String(brightness))
    } catch {
      // Ignore storage restriction
    }
  }, [brightness])

  // Load minimal public active run metadata on startup (Student-safe)
  useEffect(() => {
    let active = true
    void getPublicActiveRun()
      .then((data) => {
        if (!active) return
        setRun(data)
        setPublishedRunId(data.run_id)
        setIsMock(false)
      })
      .catch(() => {
        // Keep mock placeholder until server responds
      })
    return () => {
      active = false
    }
  }, [])

  const handleSelectPreset = (nextPreset: StudioPreset) => {
    setPreset(nextPreset)
    setBrightness(PRESET_DEFAULT_BRIGHTNESS[nextPreset])
  }

  const refreshFlow = useCallback(async (runId: string) => {
    setFlowLoading(true)
    try {
      const data = await getFlowDiagrams(runId)
      setFlowData(data)
    } catch {
      setFlowData(null)
    } finally {
      setFlowLoading(false)
    }
  }, [])

  const refreshGraph = useCallback(async (runId: string, weight: number) => {
    try {
      const data = await getConflictGraph(runId, weight)
      setGraphPreview(data)
    } catch {
      setGraphPreview(null)
    }
  }, [])

  const refreshPendingProofs = useCallback(async () => {
    try {
      const queue = await fetchProofQueue()
      setPendingProofCount(queue.pending_count)
    } catch {
      // ignore if unauthenticated
    }
  }, [])

  const handleTeacherAuthenticated = async (
    session: TeacherSessionInfo,
    options?: { openSettings?: boolean },
  ) => {
    setTeacherSession(session)
    setTeacherPreviewStudent(false)
    setStudentRoomFocus(null)
    setTeacherTab(options?.openSettings ? 'settings' : 'allocate')
    setErrorBanner(null)
    try {
      const fullRun = await getPublicActiveRun()
      setRun(fullRun)
      setPublishedRunId(fullRun.run_id)
      setIsMock(false)
      await Promise.all([
        refreshFlow(fullRun.run_id),
        refreshGraph(fullRun.run_id, minWeight),
        refreshPendingProofs(),
      ])
    } catch {
      void refreshPendingProofs()
    }
  }

  const handleTeacherLogout = async () => {
    await logoutTeacherSession()
    setTeacherSession(null)
    setTeacherPreviewStudent(false)
    setFlowData(null)
    setGraphPreview(null)
    setStudentRoomFocus(null)
    setPendingProofCount(0)
    try {
      const publicMeta = await getPublicActiveRun()
      setRun(publicMeta)
      setPublishedRunId(publicMeta.run_id)
      setIsMock(false)
    } catch {
      // ignore
    }
  }

  const handleAllocated = (res: AutoAllocateResponse) => {
    setRun(res.run)
    setFlowData(res.flow_diagrams)
    setIsMock(false)
    setPreassignedSlots({})
    void refreshGraph(res.run.run_id, minWeight)
  }

  const handleLoadSampleRun = async (presetName: 'small' | 'vju') => {
    if (!teacherSession) return
    setBusy(true)
    setErrorBanner(null)
    try {
      const created = await createDemoRun(presetName, 42)
      const scheduled = await scheduleRun(created.run_id, {
        algorithm: 'sa_kempe',
        max_slots: presetName === 'vju' ? 30 : 21,
        slots_per_day: 3,
        seed: 42,
        preassigned_slots: {},
      })
      const rooms = await allocateRooms(created.run_id)
      const invs = await assignInvigilators(created.run_id)
      const merged: RunStatusResponse = {
        ...scheduled,
        room_allocation: rooms,
        invigilators: invs,
        status: 'completed',
      }
      setRun(merged)
      setPublishedRunId(created.run_id)
      setIsMock(false)
      setPreassignedSlots({})
      await Promise.all([refreshFlow(created.run_id), refreshGraph(created.run_id, minWeight)])
    } catch (err) {
      setErrorBanner(formatFriendlyError(err, 'Không nạp được bộ dữ liệu mẫu.'))
    } finally {
      setBusy(false)
    }
  }

  const handleSchedule = async () => {
    if (!teacherSession || isMock) return
    setBusy(true)
    setErrorBanner(null)
    try {
      const res = await scheduleRun(run.run_id, {
        algorithm,
        max_slots: maxSlots,
        slots_per_day: run.slots_per_day ?? 3,
        seed: 42,
        preassigned_slots: preassignedSlots,
      })
      setRun(res)
      await Promise.all([refreshFlow(run.run_id), refreshGraph(run.run_id, minWeight)])
    } catch (err) {
      setErrorBanner(formatFriendlyError(err, 'Không thể xếp lại lịch thi lúc này.'))
    } finally {
      setBusy(false)
    }
  }

  const handleReassignExam = async (examId: string, nextSlot: number) => {
    if (!teacherSession || isMock) return
    const nextPre = { ...preassignedSlots, [examId]: nextSlot }
    setPreassignedSlots(nextPre)
    setBusy(true)
    setErrorBanner(null)
    try {
      const res = await scheduleRun(run.run_id, {
        algorithm,
        max_slots: Math.max(maxSlots, nextSlot + 1),
        slots_per_day: run.slots_per_day ?? 3,
        seed: 42,
        preassigned_slots: nextPre,
      })
      setRun(res)
      await Promise.all([refreshFlow(run.run_id), refreshGraph(run.run_id, minWeight)])
    } catch (err) {
      setErrorBanner(formatFriendlyError(err, 'Không chuyển được ca thi cho môn đã chọn.'))
    } finally {
      setBusy(false)
    }
  }

  const handleMppReschedule = async (blockedSlots: number[]): Promise<PerturbationResponse | null> => {
    if (!teacherSession || isMock) return null
    setBusy(true)
    setErrorBanner(null)
    try {
      const res = await rescheduleMpp(run.run_id, {
        disrupted_exam_ids: [],
        unavailable_room_ids: [],
        blocked_slots: blockedSlots,
        seed: 42,
      })
      setRun((prev) => ({ ...prev, coloring: res.new_coloring }))
      await Promise.all([refreshFlow(run.run_id), refreshGraph(run.run_id, minWeight)])
      return res
    } catch (err) {
      setErrorBanner(
        formatFriendlyError(err, 'Chưa dời được lịch cho ca bị hủy. Hãy kiểm tra lại số hiệu ca.'),
      )
      return null
    } finally {
      setBusy(false)
    }
  }

  const handleAllocateRooms = async () => {
    if (!teacherSession || isMock) return
    setBusy(true)
    setErrorBanner(null)
    try {
      const res = await allocateRooms(run.run_id)
      const latest = await getRun(run.run_id)
      setRun({ ...latest, room_allocation: res })
      await refreshFlow(run.run_id)
    } catch (err) {
      setErrorBanner(formatFriendlyError(err, 'Không thể chia phòng tự động lúc này.'))
    } finally {
      setBusy(false)
    }
  }

  const handleAssignInvigilators = async () => {
    if (!teacherSession || isMock) return
    setBusy(true)
    setErrorBanner(null)
    try {
      const res = await assignInvigilators(run.run_id)
      setRun((prev) => ({ ...prev, invigilators: res }))
      await refreshFlow(run.run_id)
    } catch (err) {
      setErrorBanner(formatFriendlyError(err, 'Không thể phân công giám thị lúc này.'))
    } finally {
      setBusy(false)
    }
  }

  const handleOpenStudent3DRoom = (roomId: string, studentCode?: string | null) => {
    if (!studentCode) return
    setStudentRoomFocus({ roomId, studentCode })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="relative min-h-screen bg-canvas text-ink-primary transition-colors duration-300">
      <StudioAtmosphere preset={preset} brightness={brightness} />

      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-hairline/70 bg-canvas/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6 sm:gap-8">
          {/* Zone 1: Brand wordmark (no hidden triggers) */}
          <button
            type="button"
            onClick={() => {
              setStudentRoomFocus(null)
              if (isTeacherWorkspace) setTeacherTab('allocate')
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            aria-label="ExamSched"
            className="whitespace-nowrap shrink-0 select-none bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/70 focus-visible:rounded-lg"
          >
            <BrandLogo variant="full" size={30} />
          </button>

          {/* Zone 2: Navigation strictly scoped to current role */}
          {isTeacherWorkspace ? (
            <nav
              aria-label="Điều hướng Giáo viên"
              className="flex items-center gap-1 overflow-x-auto rounded-full border border-hairline bg-canvas-soft/80 p-1"
            >
              {TEACHER_TABS.map((tab) => {
                const active = teacherTab === tab.key
                const showBadge = tab.key === 'settings' && pendingProofCount > 0
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setTeacherTab(tab.key)
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
                      active
                        ? 'bg-ink-primary text-canvas'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {showBadge && (
                      <span
                        className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold tabular-nums ${
                          active
                            ? 'bg-accent-primary text-accent-on-primary'
                            : 'bg-accent-primary/20 text-accent-primary'
                        }`}
                      >
                        {pendingProofCount}
                      </span>
                    )}
                  </button>
                )
              })}
            </nav>
          ) : (
            <nav
              aria-label="Điều hướng Sinh viên"
              className="hidden items-center gap-6 text-sm font-medium text-ink-secondary sm:flex"
            >
              <button
                type="button"
                onClick={() => setStudentRoomFocus(null)}
                className="transition-colors hover:text-ink-primary whitespace-nowrap shrink-0"
              >
                Tra cứu cá nhân
              </button>
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="transition-colors hover:text-ink-primary whitespace-nowrap shrink-0"
              >
                Hướng dẫn
              </button>
            </nav>
          )}

          {/* Zone 3: Single primary action */}
          <div className="flex shrink-0 items-center gap-2">
            {isTeacherWorkspace ? (
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                aria-expanded={guideOpen}
                className="studio-tile inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-hairline-strong bg-canvas-soft/75 px-4 py-1.5 text-xs sm:text-sm font-medium text-ink-primary hover:border-accent-primary hover:text-accent-primary"
              >
                <HelpCircle className="h-3.5 w-3.5 shrink-0 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
                <span>Hướng dẫn</span>
              </button>
            ) : teacherSession ? (
              <button
                type="button"
                onClick={() => setTeacherPreviewStudent(false)}
                className="studio-tile inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-accent-primary px-4 py-1.5 text-xs sm:text-sm font-semibold text-accent-on-primary hover:opacity-90"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>Về Cổng Giáo viên</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTeacherAuthOpen(true)}
                className="studio-tile inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-hairline-strong bg-canvas-soft/80 px-4 py-1.5 text-xs sm:text-sm font-semibold text-ink-primary hover:border-accent-primary hover:text-accent-primary"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
                <span>Cổng Giáo viên</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="workspace" className="relative z-10 mx-auto max-w-6xl space-y-6 px-6 pb-14 pt-5">
        {/* Verified Teacher session strip */}
        {isTeacherWorkspace && teacherSession && (
          <div className="relative z-30 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-3 rounded-full border border-accent-primary/40 bg-accent-primary/10 px-4 py-1.5 text-xs text-ink-primary">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
                <span>
                  {teacherSession.method === 'demo'
                    ? 'Chế độ Demo — Giáo viên'
                    : `Giáo viên (${teacherSession.emailMasked})`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setStudentRoomFocus(null)
                  setTeacherPreviewStudent(true)
                }}
                className="inline-flex items-center gap-1 font-medium text-ink-secondary hover:text-ink-primary whitespace-nowrap"
              >
                <Eye className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>Xem góc nhìn SV</span>
              </button>
              <button
                type="button"
                onClick={() => void handleTeacherLogout()}
                className="inline-flex items-center gap-1 font-semibold text-accent-focal hover:underline whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>Đăng xuất</span>
              </button>
            </div>

            <StudioLightingPanel
              preset={preset}
              brightness={brightness}
              onSelectPreset={handleSelectPreset}
              onChangeBrightness={setBrightness}
            />
          </div>
        )}

        {errorBanner && (
          <div
            role="alert"
            className="studio-glass flex items-center justify-between gap-4 rounded-2xl border border-accent-focal/40 bg-accent-focal/10 px-4 py-3 text-sm text-accent-focal"
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>{errorBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="inline-flex items-center gap-1 whitespace-nowrap font-medium hover:underline"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              Đóng
            </button>
          </div>
        )}

        {/* STUDENT VIEW (Default) — strictly personal schedule & anonymized own-seat 3D */}
        {!isTeacherWorkspace && (
          <>
            {studentRoomFocus && !isMock ? (
              <div className="space-y-4">
                <div className="relative z-30 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStudentRoomFocus(null)}
                    className="studio-tile inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas-soft/80 px-4 py-2 text-xs font-semibold text-ink-primary hover:border-accent-primary"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                    <span>Quay lại lịch thi của tôi</span>
                  </button>
                  <StudioLightingPanel
                    preset={preset}
                    brightness={brightness}
                    onSelectPreset={handleSelectPreset}
                    onChangeBrightness={setBrightness}
                  />
                </div>
                <Suspense
                  fallback={
                    <div className="studio-glass flex h-72 items-center justify-center rounded-2xl border border-hairline bg-canvas-soft/75 text-sm text-ink-secondary">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" strokeWidth={1.8} aria-hidden="true" />
                      Đang mở vị trí ngồi của bạn...
                    </div>
                  }
                >
                  <Classroom3DView
                    runId={run.run_id}
                    preset={preset}
                    isAdmin={false}
                    initialRoomId={studentRoomFocus.roomId}
                    highlightStudentCode={studentRoomFocus.studentCode}
                    slotsPerDay={run.slots_per_day ?? 3}
                  />
                </Suspense>
              </div>
            ) : (
              <RolePortal
                runId={run.run_id}
                datasetName={run.dataset_name}
                isDemo={Boolean(run.is_demo)}
                isMock={isMock}
                onOpen3DRoom={handleOpenStudent3DRoom}
                lightingControl={
                  <StudioLightingPanel
                    preset={preset}
                    brightness={brightness}
                    onSelectPreset={handleSelectPreset}
                    onChangeBrightness={setBrightness}
                  />
                }
              />
            )}
          </>
        )}

        {/* VERIFIED TEACHER WORKSPACE */}
        {isTeacherWorkspace && (
          <div className="space-y-6">
            {teacherTab === 'allocate' && (
              <TeacherAllocationStudio
                run={run}
                flowData={flowData}
                flowLoading={flowLoading}
                isPublished={publishedRunId === run.run_id}
                onAllocated={handleAllocated}
                onPublished={(id) => setPublishedRunId(id)}
                onLoadSampleRun={(p) => void handleLoadSampleRun(p)}
                onOpen3DRooms={() => setTeacherTab('rooms')}
                busyOuter={busy}
              />
            )}

            {teacherTab === 'conflicts' && (
              <div className="space-y-6">
                <div className="studio-glass relative z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-canvas-soft/75 px-5 py-3.5">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <div className="inline-flex items-center gap-2 text-ink-secondary">
                      <span>Cách xếp ca</span>
                      <AlgorithmPicker value={algorithm} onChange={setAlgorithm} />
                    </div>
                    <label className="inline-flex items-center gap-2 text-ink-secondary">
                      <span>Số ca tối đa</span>
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={maxSlots}
                        onChange={(e) => setMaxSlots(Math.max(1, Math.min(90, Number(e.target.value) || 20)))}
                        className="h-8 w-16 rounded-lg border border-hairline-strong bg-canvas px-2 font-mono text-xs tabular-nums text-ink-primary"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={busy || isMock}
                    onClick={() => void handleSchedule()}
                    className="studio-tile inline-flex h-8 items-center gap-1.5 rounded-full bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50"
                  >
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />}
                    <span>Xếp lại lịch thi</span>
                  </button>
                </div>

                <ScheduleMatrix
                  coloring={run.coloring}
                  slotsPerDay={run.slots_per_day ?? 3}
                  preassignedSlots={preassignedSlots}
                  onToggleLock={(eid, slot) =>
                    setPreassignedSlots((prev) => {
                      const next = { ...prev }
                      if (next[eid] === slot) delete next[eid]
                      else next[eid] = slot
                      return next
                    })
                  }
                  onMoveExam={(eid, slot) => void handleReassignExam(eid, slot)}
                  onRescheduleMpp={(blockedSlots, _disrupted) => handleMppReschedule(blockedSlots)}
                  busy={busy}
                />

                {!isMock && (
                  <FlowDiagramBoard
                    runId={run.run_id}
                    slotsPerDay={run.slots_per_day ?? 3}
                    compact
                    initialData={flowData}
                  />
                )}

                <InvigilatorTable
                  invigilators={run.invigilators}
                  onAssignInvigilators={() => void handleAssignInvigilators()}
                  busy={busy}
                  hasRooms={Boolean(run.room_allocation)}
                />

                {graphPreview && (
                  <ConflictGraphView
                    graph={graphPreview}
                    minWeight={minWeight}
                    onMinWeightChange={(w) => {
                      setMinWeight(w)
                      if (!isMock) void refreshGraph(run.run_id, w)
                    }}
                  />
                )}
              </div>
            )}

            {teacherTab === 'rooms' && (
              <div className="space-y-6">
                {!isMock && (
                  <Suspense
                    fallback={
                      <div className="studio-glass flex h-72 items-center justify-center rounded-2xl border border-hairline bg-canvas-soft/75 text-sm text-ink-secondary">
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" strokeWidth={1.8} aria-hidden="true" />
                        Đang tải mô phỏng phòng thi 3D...
                      </div>
                    }
                  >
                    <Classroom3DView
                      runId={run.run_id}
                      preset={preset}
                      isAdmin={true}
                      slotsPerDay={run.slots_per_day ?? 3}
                    />
                  </Suspense>
                )}

                <MinCutAlertPanel
                  roomAllocation={run.room_allocation}
                  onAllocateRooms={() => void handleAllocateRooms()}
                  busy={busy}
                  hasColoring={Boolean(run.coloring)}
                />

                <LookupPortal
                  runId={run.run_id}
                  datasetName={run.dataset_name}
                  isMock={isMock}
                />
              </div>
            )}

            {teacherTab === 'settings' && (
              <OwnerSettingsPanel
                onPendingCountChange={setPendingProofCount}
                onOpenProofSubmit={() => setTeacherAuthOpen(true)}
              />
            )}
          </div>
        )}
      </main>

      <Suspense fallback={null}>
        <TeacherAuthModal
          open={teacherAuthOpen}
          onClose={() => setTeacherAuthOpen(false)}
          onAuthenticated={(session, options) => void handleTeacherAuthenticated(session, options)}
        />
      </Suspense>

      <GuideDrawer
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        isTeacher={Boolean(teacherSession)}
        onOpenTeacherAuth={() => setTeacherAuthOpen(true)}
        onNavigateTab={(tab) => {
          setTeacherPreviewStudent(false)
          setTeacherTab(tab)
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
      />
    </div>
  )
}
export default App
