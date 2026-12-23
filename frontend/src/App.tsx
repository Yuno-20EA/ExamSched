import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import {
  allocateRooms,
  assignInvigilators,
  createDemoRun,
  getConflictGraph,
  getPublicActiveRun,
  logoutAdminSession,
  rescheduleMpp,
  scheduleRun,
  uploadDatasetFiles,
} from './api/client'
import { ConflictGraphView } from './components/ConflictGraphView'

const AdminOtpModal = lazy(() =>
  import('./components/AdminOtpModal').then((m) => ({ default: m.AdminOtpModal })),
)
const Classroom3DView = lazy(() =>
  import('./components/Classroom3DView').then((m) => ({ default: m.Classroom3DView })),
)
import { FlowDiagramBoard } from './components/FlowDiagramBoard'
import { GuideDrawer } from './components/GuideDrawer'
import { InvigilatorTable } from './components/InvigilatorTable'
import { MinCutAlertPanel } from './components/MinCutAlertPanel'
import { RolePortal } from './components/RolePortal'
import { ScheduleMatrix } from './components/ScheduleMatrix'
import { StudioAtmosphere, type StudioPreset } from './components/StudioAtmosphere'
import { StudioLightingPanel } from './components/StudioLightingPanel'
import { MOCK_RUN } from './mocks/sampleRun'
import { LookupPortal } from './pages/LookupPortal'
import type {
  ColoringAlgorithm,
  ConflictGraphPreview,
  PerturbationResponse,
  RunStatusResponse,
} from './types/api'

type AdminTabKey = 'dashboard' | 'schedule' | 'rooms' | 'lookup'
type PublicTabKey = 'lookup' | 'classroom3d' | 'diagrams'
type PublicRoleMode = 'student' | 'lecturer'

const ADMIN_TABS: Array<{ key: AdminTabKey; label: string }> = [
  { key: 'dashboard', label: '1. Dữ liệu' },
  { key: 'schedule', label: '2. Lịch thi' },
  { key: 'rooms', label: '3. Phòng 3D & Coi thi' },
  { key: 'lookup', label: '4. Tra cứu & Xuất' },
]

const PUBLIC_TABS: Array<{ key: PublicTabKey; label: string }> = [
  { key: 'lookup', label: 'Tra cứu lịch' },
  { key: 'classroom3d', label: 'Phòng thi 3D' },
  { key: 'diagrams', label: 'Luồng trùng lịch' },
]

const SECRET_UNLOCK_PHRASE = 'examadmin'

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
  return 'night'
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

  // Public view vs hidden OTP-authenticated Admin mode
  const [publicRole, setPublicRole] = useState<PublicRoleMode>('student')
  const [publicTab, setPublicTab] = useState<PublicTabKey>('lookup')
  const [adminAuthenticated, setAdminAuthenticated] = useState(false)
  const [adminMaskedEmail, setAdminMaskedEmail] = useState<string | null>(null)
  const [adminModalOpen, setAdminModalOpen] = useState(false)
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTabKey>('dashboard')

  // Focused 3D classroom jump target from Student/Lecturer lookup
  const [focusRoomId, setFocusRoomId] = useState<string | null>(null)
  const [focusStudentCode, setFocusStudentCode] = useState<string | null>(null)

  const [guideOpen, setGuideOpen] = useState(false)
  const [run, setRun] = useState<RunStatusResponse>(MOCK_RUN)
  const [isMock, setIsMock] = useState(true)
  const [graphPreview, setGraphPreview] = useState<ConflictGraphPreview | null>(null)
  const [minWeight, setMinWeight] = useState(1)
  const [algorithm, setAlgorithm] = useState<ColoringAlgorithm>('sa_kempe')
  const [maxSlots, setMaxSlots] = useState(20)
  const [preassignedSlots, setPreassignedSlots] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)

  // File upload form state (Admin only)
  const [uploadFormat, setUploadFormat] = useState<'toronto' | 'itc2007' | 'csv' | 'xlsx'>('xlsx')
  const [anonymizeUpload, setAnonymizeUpload] = useState(true)
  const [primaryFile, setPrimaryFile] = useState<File | null>(null)
  const [secondaryFile, setSecondaryFile] = useState<File | null>(null)

  // Hidden Admin unlock refs (5x logo click OR typing secret phrase outside inputs)
  const logoClicksRef = useRef<number[]>([])
  const keyBufferRef = useRef('')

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

  // Load startup read-only public run immediately so students & teachers can look up right away
  useEffect(() => {
    let active = true
    void getPublicActiveRun()
      .then((data) => {
        if (!active) return
        setRun(data)
        setIsMock(false)
        if (data.coloring?.num_slots_used) {
          setMaxSlots(Math.max(12, data.coloring.num_slots_used))
        }
      })
      .catch(() => {
        // Keep fallback mock display if server is still warming up
      })
    return () => {
      active = false
    }
  }, [])

  // Hidden keyboard sequence unlock: type "examadmin" outside inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const next = (keyBufferRef.current + e.key.toLowerCase()).slice(-SECRET_UNLOCK_PHRASE.length)
        keyBufferRef.current = next
        if (next === SECRET_UNLOCK_PHRASE) {
          keyBufferRef.current = ''
          setAdminModalOpen(true)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const handleLogoClick = () => {
    const now = Date.now()
    const recent = logoClicksRef.current.filter((t) => now - t < 2500)
    recent.push(now)
    logoClicksRef.current = recent
    if (recent.length >= 5) {
      logoClicksRef.current = []
      setAdminModalOpen(true)
    }
  }

  const refreshGraph = useCallback(async (runId: string, weight: number) => {
    try {
      const preview = await getConflictGraph(runId, weight, 48)
      setGraphPreview(preview)
    } catch {
      // Keep existing preview if graph fetch fails transiently
    }
  }, [])

  useEffect(() => {
    if (!isMock && adminAuthenticated) {
      void refreshGraph(run.run_id, minWeight)
    } else if (!adminAuthenticated) {
      setGraphPreview(null)
    }
  }, [isMock, adminAuthenticated, run.run_id, minWeight, refreshGraph])

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const handleSelectPreset = (nextPreset: StudioPreset, defaultBrightness: number) => {
    setPreset(nextPreset)
    setBrightness(defaultBrightness)
  }

  const handleOpen3DRoom = (roomId: string, studentCode?: string | null) => {
    setFocusRoomId(roomId)
    setFocusStudentCode(studentCode ?? null)
    if (adminAuthenticated) {
      setActiveAdminTab('rooms')
    } else {
      setPublicTab('classroom3d')
    }
    scrollToSection('workspace')
  }

  const handleLoadPublicRun = async () => {
    setBusy(true)
    setErrorBanner(null)
    try {
      const data = await getPublicActiveRun()
      setRun(data)
      setIsMock(false)
      if (adminAuthenticated) {
        await refreshGraph(data.run_id, minWeight)
      }
    } catch (err) {
      setErrorBanner(formatFriendlyError(err, 'Không tải được dữ liệu lịch thi công khai.'))
    } finally {
      setBusy(false)
    }
  }

  const handleAdminLogout = async () => {
    await logoutAdminSession()
    setAdminAuthenticated(false)
    setAdminMaskedEmail(null)
    setGraphPreview(null)
    setPublicTab('lookup')
    setErrorBanner(null)
  }

  // Admin-only handlers (server enforces Bearer OTP session token)
  const handleLoadDemo = async (presetName: 'small' | 'vju', shouldScroll = false) => {
    if (!adminAuthenticated) return
    setBusy(true)
    setErrorBanner(null)
    try {
      const created = await createDemoRun(presetName, 42)
      setIsMock(false)
      setPreassignedSlots({})
      const targetMaxSlots = presetName === 'vju' ? 28 : 18
      setMaxSlots(targetMaxSlots)
      const scheduled = await scheduleRun(created.run_id, {
        algorithm,
        max_slots: targetMaxSlots,
        slots_per_day: 3,
        seed: 42,
        preassigned_slots: {},
      })
      const roomRes = await allocateRooms(created.run_id)
      const invRes = await assignInvigilators(created.run_id)
      setRun({
        ...scheduled,
        room_allocation: roomRes,
        invigilators: invRes,
      })
      await refreshGraph(created.run_id, minWeight)
      if (shouldScroll) scrollToSection('workspace')
    } catch (err) {
      setErrorBanner(formatFriendlyError(err, 'Không tải được dữ liệu dùng thử. Vui lòng thử lại.'))
    } finally {
      setBusy(false)
    }
  }

  const handleUpload = async () => {
    if (!adminAuthenticated) return
    if (!primaryFile) {
      setErrorBanner('Bạn chưa chọn tệp danh sách thi. Hãy chọn tệp từ máy tính rồi bấm "Tải tệp lên".')
      return
    }
    setBusy(true)
    setErrorBanner(null)
    try {
      const created = await uploadDatasetFiles({
        format: uploadFormat,
        name: primaryFile.name.replace(/\.[^.]+$/, ''),
        numSlots: maxSlots,
        slotsPerDay: 3,
        anonymize: anonymizeUpload,
        primaryFile,
        secondaryFile,
      })
      setIsMock(false)
      setPreassignedSlots({})
      setRun(created)
      await refreshGraph(created.run_id, minWeight)
    } catch (err) {
      setErrorBanner(
        formatFriendlyError(
          err,
          'Tệp tải lên chưa đúng định dạng. Vui lòng kiểm tra lại cột môn thi / mã sinh viên.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const handleRunSchedule = async (overrideLocks?: Record<string, number>) => {
    if (!adminAuthenticated || isMock) return
    const locksToUse = overrideLocks ?? preassignedSlots
    setBusy(true)
    setErrorBanner(null)
    try {
      const updated = await scheduleRun(run.run_id, {
        algorithm,
        max_slots: maxSlots,
        slots_per_day: 3,
        seed: 42,
        preassigned_slots: locksToUse,
      })
      setRun(updated)
      await refreshGraph(run.run_id, minWeight)
    } catch (err) {
      setErrorBanner(
        formatFriendlyError(
          err,
          'Không xếp vừa số ca hiện tại. Hãy thử tăng "Số ca tối đa" hoặc mở khóa bớt môn thi.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const handleToggleLock = (examId: string, slotId: number) => {
    setPreassignedSlots((prev) => {
      const next = { ...prev }
      if (next[examId] !== undefined) delete next[examId]
      else next[examId] = slotId
      return next
    })
  }

  const handleMoveExam = (examId: string, targetSlotId: number) => {
    const nextLocks = { ...preassignedSlots, [examId]: targetSlotId }
    setPreassignedSlots(nextLocks)
    if (adminAuthenticated && !isMock) {
      void handleRunSchedule(nextLocks)
    }
  }

  const handleRescheduleMpp = async (
    blockedSlots: number[],
    disruptedExams: string[],
  ): Promise<PerturbationResponse | null> => {
    if (!adminAuthenticated || isMock) return null
    setBusy(true)
    setErrorBanner(null)
    try {
      const res = await rescheduleMpp(run.run_id, {
        blocked_slots: blockedSlots,
        disrupted_exam_ids: disruptedExams,
        unavailable_room_ids: [],
        seed: 42,
      })
      setRun((prev) => ({ ...prev, coloring: res.new_coloring }))
      await refreshGraph(run.run_id, minWeight)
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
    if (!adminAuthenticated || isMock) return
    setBusy(true)
    setErrorBanner(null)
    try {
      const res = await allocateRooms(run.run_id)
      setRun((prev) => ({ ...prev, room_allocation: res }))
    } catch (err) {
      setErrorBanner(
        formatFriendlyError(err, 'Không thể chia phòng tự động. Hãy kiểm tra lại lịch thi trước.'),
      )
    } finally {
      setBusy(false)
    }
  }

  const handleAssignInvigilators = async () => {
    if (!adminAuthenticated || isMock) return
    setBusy(true)
    setErrorBanner(null)
    try {
      const res = await assignInvigilators(run.run_id)
      setRun((prev) => ({ ...prev, invigilators: res }))
    } catch (err) {
      setErrorBanner(
        formatFriendlyError(err, 'Không thể phân công giám thị lúc này. Hãy chia phòng thi trước.'),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative min-h-screen bg-canvas text-ink-primary transition-colors duration-300">
      <StudioAtmosphere preset={preset} brightness={brightness} />

      {/* Strict 3-Zone Top Bar — Logo doubles as silent 5-click Admin trigger */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <button
            type="button"
            onClick={handleLogoClick}
            className="font-display text-lg font-bold tracking-tight text-ink-primary whitespace-nowrap shrink-0 select-none bg-transparent border-0 p-0 cursor-pointer"
          >
            ExamSched
          </button>

          <nav
            aria-label="Điều hướng chính"
            className="flex h-full items-center gap-1 overflow-x-auto"
          >
            {adminAuthenticated
              ? ADMIN_TABS.map((tab) => {
                  const active = activeAdminTab === tab.key
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setActiveAdminTab(tab.key)
                        scrollToSection('workspace')
                      }}
                      className={`inline-flex h-full shrink-0 items-center whitespace-nowrap border-b-2 px-3.5 text-sm font-medium transition-colors ${
                        active
                          ? 'border-accent-primary text-accent-primary'
                          : 'border-transparent text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {tab.label}
                    </button>
                  )
                })
              : PUBLIC_TABS.map((tab) => {
                  const active = publicTab === tab.key
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setPublicTab(tab.key)
                        scrollToSection('workspace')
                      }}
                      className={`inline-flex h-full shrink-0 items-center whitespace-nowrap border-b-2 px-3.5 text-sm font-medium transition-colors ${
                        active
                          ? 'border-accent-primary text-accent-primary'
                          : 'border-transparent text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {tab.label}
                    </button>
                  )
                })}
          </nav>

          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              aria-expanded={guideOpen}
              className="studio-tile inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-hairline-strong bg-canvas-soft/75 px-3.5 py-2 text-sm font-medium text-ink-primary hover:border-accent-primary hover:text-accent-primary"
            >
              <svg
                className="h-4 w-4 text-accent-primary"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              Hướng dẫn sử dụng
            </button>
          </div>
        </div>
      </header>

      {/* Studio Glass Hero Section (Compact for 1366x768, SINGLE Role Switcher) */}
      <section id="top" className="relative z-20 border-b border-hairline">
        <div className="mx-auto max-w-6xl space-y-5 px-6 pb-8 pt-3 lg:pb-10">
          <div className="flex justify-end">
            <StudioLightingPanel
              preset={preset}
              brightness={brightness}
              onSelectPreset={handleSelectPreset}
              onChangeBrightness={setBrightness}
            />
          </div>

          <div className="mx-auto max-w-3xl space-y-4 text-center">
            <h1
              className="font-display font-bold tracking-tight text-ink-primary leading-[1.08]"
              style={{ fontSize: 'clamp(2.1rem, 3.9vw, 3.15rem)' }}
            >
              Lập lịch thi thông minh. Không còn trùng ca.
            </h1>

            <p className="mx-auto max-w-2xl text-sm sm:text-base leading-relaxed text-ink-secondary">
              Tra cứu lịch thi, xem sơ đồ chỗ ngồi lớp học 3D trực quan và theo dõi luồng tránh
              trùng lịch dễ hiểu cho cả học sinh lẫn giáo viên coi thi.
            </p>

            {/* Single Public Role Switcher (NO visible Admin card!) */}
            {!adminAuthenticated ? (
              <div
                role="group"
                aria-label="Chọn đối tượng tra cứu"
                className="mx-auto inline-flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-hairline bg-canvas-soft/75 p-1.5"
              >
                <button
                  type="button"
                  aria-pressed={publicRole === 'student'}
                  onClick={() => {
                    setPublicRole('student')
                    setPublicTab('lookup')
                    scrollToSection('workspace')
                  }}
                  className={`studio-tile rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap ${
                    publicRole === 'student'
                      ? 'bg-accent-primary text-accent-on-primary'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  Học sinh / Sinh viên
                </button>
                <button
                  type="button"
                  aria-pressed={publicRole === 'lecturer'}
                  onClick={() => {
                    setPublicRole('lecturer')
                    setPublicTab('lookup')
                    scrollToSection('workspace')
                  }}
                  className={`studio-tile rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap ${
                    publicRole === 'lecturer'
                      ? 'bg-accent-primary text-accent-on-primary'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  Giáo viên coi thi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPublicTab('classroom3d')
                    scrollToSection('workspace')
                  }}
                  className={`studio-tile rounded-lg px-4 py-2 text-xs sm:text-sm font-medium whitespace-nowrap ${
                    publicTab === 'classroom3d'
                      ? 'border border-accent-primary/60 bg-accent-primary/15 text-accent-primary'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  Mở sơ đồ lớp 3D
                </button>
              </div>
            ) : (
              <div className="mx-auto inline-flex flex-wrap items-center justify-center gap-3 rounded-xl border border-accent-primary/40 bg-accent-primary/10 px-4 py-2 text-xs text-ink-primary">
                <span>
                  Phiên Quản trị đã xác thực ({adminMaskedEmail ?? 'Admin'})
                </span>
                <button
                  type="button"
                  onClick={() => void handleAdminLogout()}
                  className="font-semibold text-accent-focal hover:underline whitespace-nowrap"
                >
                  Đăng xuất &amp; Ẩn Quản trị
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Interactive Workspace */}
      <main id="workspace" className="relative z-10 mx-auto max-w-6xl space-y-6 px-6 py-8">
        {errorBanner && (
          <div
            role="alert"
            className="studio-glass flex items-center justify-between gap-4 rounded-2xl border border-accent-focal/40 bg-accent-focal/10 px-4 py-3 text-sm text-accent-focal"
          >
            <span>
              <strong>Lưu ý:</strong> {errorBanner}
            </span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="whitespace-nowrap font-medium underline"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Public Mode: Lookup, 3D Classroom, or Design-Diagram Conflict Flows */}
        {!adminAuthenticated && (
          <div className="space-y-6">
            {publicTab === 'lookup' && (
              <RolePortal
                role={publicRole}
                runId={run.run_id}
                datasetName={run.dataset_name}
                isMock={isMock}
                onLoadQuickDemo={() => void handleLoadPublicRun()}
                onOpen3DRoom={handleOpen3DRoom}
                busy={busy}
              />
            )}

            {publicTab === 'classroom3d' && (
              <Suspense
                fallback={
                  <div className="rounded-2xl border border-hairline bg-canvas-soft/75 p-6 text-xs text-ink-secondary">
                    Đang tải sơ đồ phòng thi 3D...
                  </div>
                }
              >
                <Classroom3DView
                  runId={run.run_id}
                  preset={preset}
                  isAdmin={false}
                  initialRoomId={focusRoomId}
                  highlightStudentCode={focusStudentCode}
                  slotsPerDay={3}
                />
              </Suspense>
            )}

            {publicTab === 'diagrams' && (
              <FlowDiagramBoard runId={run.run_id} slotsPerDay={3} />
            )}
          </div>
        )}

        {/* Hidden Admin Mode (Unlocked ONLY after OTP verification) */}
        {adminAuthenticated && (
          <>
            <section
              id="upload-panel"
              className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="text-sm text-ink-secondary">
                  Đang quản trị bộ dữ liệu:{' '}
                  <strong className="font-mono text-ink-primary">{run.dataset_name}</strong>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLoadDemo('small')}
                    className="studio-tile h-9 rounded-lg border border-hairline-strong bg-canvas/80 px-3 text-xs font-medium text-ink-primary hover:border-accent-primary whitespace-nowrap"
                  >
                    Tạo mẫu 24 môn
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLoadDemo('vju')}
                    className="studio-tile h-9 rounded-lg border border-hairline-strong bg-canvas/80 px-3 text-xs font-medium text-ink-primary hover:border-accent-primary whitespace-nowrap"
                  >
                    Tạo mẫu lớn 450 môn
                  </button>
                </div>
              </div>

              <div className="grid gap-4 border-t border-hairline pt-4 lg:grid-cols-[1.35fr_1fr] lg:items-end">
                <div className="space-y-2.5">
                  <p className="text-xs font-medium text-ink-secondary">
                    Tải tệp danh sách thi từ máy tính
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      aria-label="Định dạng tệp tải lên"
                      value={uploadFormat}
                      onChange={(e) =>
                        setUploadFormat(e.target.value as 'toronto' | 'itc2007' | 'csv' | 'xlsx')
                      }
                      className="h-10 rounded-lg border border-hairline-strong bg-canvas/80 px-3 text-sm leading-normal text-ink-primary"
                    >
                      <option value="xlsx">Bảng Excel (.xlsx)</option>
                      <option value="csv">Tệp CSV (danh sách thi + phòng)</option>
                      <option value="toronto">Định dạng trường học (.crs + .stu)</option>
                      <option value="itc2007">Định dạng chuẩn (.exam)</option>
                    </select>

                    <label className="studio-tile inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-hairline-strong bg-canvas/80 px-3 text-xs text-ink-secondary hover:border-accent-primary hover:text-ink-primary">
                      <span className="max-w-[160px] truncate font-medium text-ink-primary">
                        {primaryFile ? primaryFile.name : 'Chọn tệp chính...'}
                      </span>
                      <input
                        type="file"
                        className="sr-only"
                        onChange={(e) => setPrimaryFile(e.target.files?.[0] ?? null)}
                      />
                    </label>

                    {(uploadFormat === 'toronto' || uploadFormat === 'csv') && (
                      <label className="studio-tile inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-hairline-strong bg-canvas/80 px-3 text-xs text-ink-secondary hover:border-accent-primary hover:text-ink-primary">
                        <span className="max-w-[160px] truncate font-medium text-ink-primary">
                          {secondaryFile ? secondaryFile.name : 'Tệp phòng / .stu...'}
                        </span>
                        <input
                          type="file"
                          className="sr-only"
                          onChange={(e) => setSecondaryFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                    )}

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUpload()}
                      className="studio-tile h-10 whitespace-nowrap rounded-lg border border-hairline-strong bg-canvas/80 px-3.5 text-sm font-medium text-ink-primary hover:border-accent-primary hover:text-accent-primary disabled:opacity-50"
                    >
                      Tải tệp lên
                    </button>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                    <input
                      type="checkbox"
                      checked={anonymizeUpload}
                      onChange={(e) => setAnonymizeUpload(e.target.checked)}
                      className="rounded border-hairline-strong text-accent-primary accent-accent-primary"
                    />
                    <span>Tự động che tên &amp; mã cá nhân (khuyên dùng để bảo mật)</span>
                  </label>
                </div>

                <div className="space-y-2.5 lg:border-l lg:border-hairline lg:pl-5">
                  <p className="text-xs font-medium text-ink-secondary">
                    Tùy chỉnh cách xếp lịch thi
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      aria-label="Cách xếp lịch thi"
                      value={algorithm}
                      onChange={(e) => setAlgorithm(e.target.value as ColoringAlgorithm)}
                      className="h-10 min-w-[190px] flex-1 rounded-lg border border-hairline-strong bg-canvas/80 px-3 text-sm leading-normal text-ink-primary"
                    >
                      <option value="sa_kempe">Tối ưu nhất (giảm thi sát giờ)</option>
                      <option value="dsatur">Xếp nhanh tức thì</option>
                      <option value="welsh_powell">Xếp cơ bản theo thứ tự</option>
                      <option value="exact_bnb">Tìm lời giải chuẩn tuyệt đối (bộ nhỏ)</option>
                    </select>

                    <label className="flex items-center gap-1.5 whitespace-nowrap text-sm text-ink-secondary">
                      <span>Số ca tối đa:</span>
                      <input
                        type="number"
                        min={1}
                        max={80}
                        value={maxSlots}
                        onChange={(e) => setMaxSlots(Number(e.target.value))}
                        className="h-10 w-16 rounded-lg border border-hairline-strong bg-canvas/80 px-2.5 text-right font-mono text-sm leading-normal tabular-nums text-ink-primary"
                      />
                    </label>

                    <button
                      type="button"
                      disabled={busy || isMock}
                      onClick={() => void handleRunSchedule()}
                      className="studio-tile h-10 whitespace-nowrap rounded-lg bg-accent-primary px-4 text-sm font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50"
                    >
                      {busy ? 'Đang xếp lịch...' : 'Bắt đầu xếp lịch thi'}
                    </button>
                  </div>
                </div>
              </div>

              {run.coloring?.exceeded_max_slots && run.coloring.warning_message && (
                <div
                  role="alert"
                  className="rounded-xl border border-accent-focal/50 bg-accent-focal/10 px-4 py-2.5 text-xs text-accent-focal"
                >
                  <strong>Cảnh báo giới hạn số ca:</strong> {run.coloring.warning_message}
                </div>
              )}
            </section>

            {activeAdminTab === 'dashboard' && (
              <section className="space-y-6">
                <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
                  <MetricCard
                    label="Tổng số môn thi"
                    value={String(run.graph_stats.num_exams)}
                    hint="Môn cần xếp lịch"
                  />
                  <MetricCard
                    label="Tổng số sinh viên"
                    value={run.graph_stats.num_students.toLocaleString()}
                    hint="Thí sinh tham gia"
                  />
                  <MetricCard
                    label="Cặp môn trùng SV"
                    value={run.graph_stats.num_edges.toLocaleString()}
                    hint="Không thi cùng ca"
                  />
                  <MetricCard
                    label="Môn trùng nhiều nhất"
                    value={`${run.graph_stats.max_degree} môn`}
                    hint="Số môn đụng độ"
                  />
                  <MetricCard
                    label="Tỷ lệ trùng lịch"
                    value={`${(run.graph_stats.density * 100).toFixed(1)}%`}
                    hint="Mức độ dày đặc"
                  />
                </div>

                <FlowDiagramBoard runId={run.run_id} slotsPerDay={3} />

                <ConflictGraphView
                  graph={graphPreview}
                  minWeight={minWeight}
                  onMinWeightChange={setMinWeight}
                  busy={busy}
                />
              </section>
            )}

            {activeAdminTab === 'schedule' && (
              <ScheduleMatrix
                coloring={run.coloring}
                slotsPerDay={3}
                preassignedSlots={preassignedSlots}
                onToggleLock={handleToggleLock}
                onMoveExam={handleMoveExam}
                onRescheduleMpp={handleRescheduleMpp}
                busy={busy}
              />
            )}

            {activeAdminTab === 'rooms' && (
              <div className="space-y-6">
                <Suspense
                  fallback={
                    <div className="rounded-2xl border border-hairline bg-canvas-soft/75 p-6 text-xs text-ink-secondary">
                      Đang tải sơ đồ phòng thi 3D...
                    </div>
                  }
                >
                  <Classroom3DView
                    runId={run.run_id}
                    preset={preset}
                    isAdmin
                    initialRoomId={focusRoomId}
                    highlightStudentCode={focusStudentCode}
                    slotsPerDay={3}
                  />
                </Suspense>
                <MinCutAlertPanel
                  roomAllocation={run.room_allocation}
                  onAllocateRooms={() => void handleAllocateRooms()}
                  busy={busy}
                  hasColoring={run.coloring !== null && !isMock}
                />
                <InvigilatorTable
                  invigilators={run.invigilators}
                  onAssignInvigilators={() => void handleAssignInvigilators()}
                  busy={busy}
                  hasRooms={run.room_allocation !== null && !isMock}
                />
              </div>
            )}

            {activeAdminTab === 'lookup' && (
              <LookupPortal runId={run.run_id} datasetName={run.dataset_name} isMock={isMock} />
            )}
          </>
        )}
      </main>

      <GuideDrawer
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onNavigateTab={(tab) => {
          if (adminAuthenticated) {
            setActiveAdminTab(tab)
          } else {
            setPublicTab(tab === 'rooms' ? 'classroom3d' : tab === 'dashboard' ? 'diagrams' : 'lookup')
          }
          scrollToSection('workspace')
        }}
      />

      {adminModalOpen && (
        <Suspense fallback={null}>
          <AdminOtpModal
            open={adminModalOpen}
            onClose={() => setAdminModalOpen(false)}
            onAuthenticated={(maskedEmail) => {
              setAdminAuthenticated(true)
              setAdminMaskedEmail(maskedEmail)
              setActiveAdminTab('dashboard')
            }}
          />
        </Suspense>
      )}
    </div>
  )
}

function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-4">
      <p className="text-xs font-medium text-ink-secondary">{label}</p>
      <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-ink-primary">{value}</p>
      <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>
    </div>
  )
}

export default App
