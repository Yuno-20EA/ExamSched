import { useCallback, useEffect, useState } from 'react'
import {
  allocateRooms,
  assignInvigilators,
  createDemoRun,
  getConflictGraph,
  rescheduleMpp,
  scheduleRun,
  uploadDatasetFiles,
} from './api/client'
import { ConflictGraphView } from './components/ConflictGraphView'
import { GuideDrawer } from './components/GuideDrawer'
import { InvigilatorTable } from './components/InvigilatorTable'
import { MinCutAlertPanel } from './components/MinCutAlertPanel'
import { RolePortal, type UserRoleMode } from './components/RolePortal'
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

type TabKey = 'dashboard' | 'schedule' | 'rooms' | 'lookup'

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'dashboard', label: '1. Dữ liệu' },
  { key: 'schedule', label: '2. Lịch thi' },
  { key: 'rooms', label: '3. Phòng & Coi thi' },
  { key: 'lookup', label: '4. Tra cứu & Xuất' },
]

const ROLE_OPTIONS: Array<{ id: UserRoleMode; label: string; hint: string }> = [
  { id: 'admin', label: 'Quản trị viên', hint: 'Lập lịch, chia phòng & điều phối toàn bộ' },
  { id: 'lecturer', label: 'Giáo viên coi thi', hint: 'Xem ca gác & giờ trực theo ngày thi' },
  { id: 'student', label: 'Học sinh / Sinh viên', hint: 'Xem môn thi, giờ thi, SBD & phòng thi' },
]

const OVERVIEW_STEPS: Array<{
  num: string
  tab: TabKey
  title: string
  summary: string
}> = [
  {
    num: '01',
    tab: 'dashboard',
    title: 'Nạp dữ liệu & Xem trùng lịch',
    summary: 'Đọc tệp Excel/CSV, tự động che tên cá nhân và hiện bản đồ các môn chung sinh viên.',
  },
  {
    num: '02',
    tab: 'schedule',
    title: 'Xếp lịch thi & Xử lý sự cố',
    summary: 'Tự xếp ca tránh đụng giờ, khóa ca cố định, kéo-thả hoặc dời ca khẩn cấp.',
  },
  {
    num: '03',
    tab: 'rooms',
    title: 'Chia phòng & Phân giám thị',
    summary: 'Ghép phòng vừa sức chứa, cảnh báo thiếu ghế và chia đều số ca coi thi.',
  },
  {
    num: '04',
    tab: 'lookup',
    title: 'Tra cứu & Xuất Excel / PDF',
    summary: 'Tìm lịch theo mã sinh viên hoặc giảng viên và tải bảng tổng hợp để in.',
  },
]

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
  const [userRole, setUserRole] = useState<UserRoleMode>('admin')
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard')
  const [guideOpen, setGuideOpen] = useState(false)
  const [run, setRun] = useState<RunStatusResponse>(MOCK_RUN)
  const [isMock, setIsMock] = useState(true)
  const [graphPreview, setGraphPreview] = useState<ConflictGraphPreview | null>(null)
  const [minWeight, setMinWeight] = useState(1)
  const [algorithm, setAlgorithm] = useState<ColoringAlgorithm>('sa_kempe')
  const [maxSlots, setMaxSlots] = useState(28)
  const [preassignedSlots, setPreassignedSlots] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)

  // File upload form state (F1, R5, R6)
  const [uploadFormat, setUploadFormat] = useState<'toronto' | 'itc2007' | 'csv' | 'xlsx'>('xlsx')
  const [anonymizeUpload, setAnonymizeUpload] = useState(true)
  const [primaryFile, setPrimaryFile] = useState<File | null>(null)
  const [secondaryFile, setSecondaryFile] = useState<File | null>(null)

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

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const refreshGraph = useCallback(async (runId: string, weight: number) => {
    try {
      const preview = await getConflictGraph(runId, weight, 48)
      setGraphPreview(preview)
    } catch {
      // Keep existing preview if graph fetch fails transiently.
    }
  }, [])

  useEffect(() => {
    if (!isMock) {
      void refreshGraph(run.run_id, minWeight)
    }
  }, [isMock, run.run_id, minWeight, refreshGraph])

  const handleSelectPreset = (nextPreset: StudioPreset, defaultBrightness: number) => {
    setPreset(nextPreset)
    setBrightness(defaultBrightness)
  }

  const handleLoadDemo = async (presetName: 'small' | 'vju', shouldScroll = false) => {
    setBusy(true)
    setErrorBanner(null)
    try {
      const created = await createDemoRun(presetName, 42)
      setIsMock(false)
      setPreassignedSlots({})
      const targetMaxSlots = presetName === 'vju' ? 28 : 12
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
      if (shouldScroll) {
        scrollToSection('workspace')
      }
    } catch (err) {
      setErrorBanner(formatFriendlyError(err, 'Không tải được dữ liệu dùng thử. Vui lòng thử lại.'))
    } finally {
      setBusy(false)
    }
  }

  const handleUpload = async () => {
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
    if (isMock) return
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
      if (next[examId] !== undefined) {
        delete next[examId]
      } else {
        next[examId] = slotId
      }
      return next
    })
  }

  const handleMoveExam = (examId: string, targetSlotId: number) => {
    const nextLocks = { ...preassignedSlots, [examId]: targetSlotId }
    setPreassignedSlots(nextLocks)
    if (!isMock) {
      void handleRunSchedule(nextLocks)
    }
  }

  const handleRescheduleMpp = async (
    blockedSlots: number[],
    disruptedExams: string[],
  ): Promise<PerturbationResponse | null> => {
    if (isMock) return null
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
    if (isMock) return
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
    if (isMock) return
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

  const jumpToStep = (tab: TabKey) => {
    setUserRole('admin')
    setActiveTab(tab)
    scrollToSection('workspace')
  }

  return (
    <div className="relative min-h-screen bg-canvas text-ink-primary transition-colors duration-300">
      {/* Studio Glass Atmospheric Window Light & Motes */}
      <StudioAtmosphere preset={preset} brightness={brightness} />

      {/* Strict 3-Zone Single-Row Top Bar */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-ink-primary whitespace-nowrap shrink-0"
          >
            ExamSched
          </a>

          <nav
            aria-label="Các bước lập lịch"
            className="flex h-full items-center gap-1 overflow-x-auto"
          >
            {TABS.map((tab) => {
              const active = userRole === 'admin' && activeTab === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => jumpToStep(tab.key)}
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

      {/* Studio Glass Hero Section */}
      <section id="top" className="relative z-20 border-b border-hairline">
        <div className="mx-auto max-w-6xl space-y-6 px-6 pb-10 pt-3 lg:pb-12">
          {/* Top-right compact Studio Lighting control right beneath Hướng dẫn sử dụng */}
          <div className="flex justify-end">
            <StudioLightingPanel
              preset={preset}
              brightness={brightness}
              onSelectPreset={handleSelectPreset}
              onChangeBrightness={setBrightness}
            />
          </div>

          {/* Centered Hero Headline, Role Switcher & Quick-Start */}
          <div className="mx-auto max-w-3xl space-y-5 text-center">
            <p className="font-mono text-xs text-ink-muted">ExamSched</p>

            <h1
              className="font-display font-bold tracking-tight text-ink-primary leading-[1.08]"
              style={{ fontSize: 'clamp(2.25rem, 4.1vw, 3.35rem)' }}
            >
              Lập lịch thi thông minh.{' '}
              <span className="italic font-normal text-accent-primary">Không còn trùng ca.</span>
            </h1>

            <p className="mx-auto max-w-2xl text-base leading-relaxed text-ink-secondary">
              Trải nghiệm xếp lịch thi, chia phòng và tra cứu cá nhân trong không gian kính mờ êm
              mắt — chọn vai trò sử dụng phù hợp bên dưới để bắt đầu ngay.
            </p>

            {/* 3-Role Selector */}
            <div className="mx-auto max-w-2xl space-y-2.5 pt-1">
              <span className="block text-xs font-medium text-ink-muted">
                Bạn đang sử dụng với vai trò nào?
              </span>
              <div
                role="group"
                aria-label="Chọn chế độ người dùng"
                className="grid gap-2.5 sm:grid-cols-3 text-left"
              >
                {ROLE_OPTIONS.map((opt) => {
                  const selected = userRole === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setUserRole(opt.id)
                        scrollToSection('workspace')
                      }}
                      className={`studio-tile rounded-xl border p-3.5 text-left ${
                        selected
                          ? 'border-accent-primary bg-accent-primary/15 text-ink-primary'
                          : 'border-hairline bg-canvas-soft/65 text-ink-secondary hover:border-hairline-strong hover:text-ink-primary'
                      }`}
                    >
                      <div className="text-sm font-semibold text-ink-primary">{opt.label}</div>
                      <div className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                        {opt.hint}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLoadDemo('small', true)}
                className="studio-tile whitespace-nowrap rounded-lg bg-accent-primary px-5 py-2.5 text-sm font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50"
              >
                {busy ? 'Đang tạo dữ liệu...' : 'Dùng thử ngay (24 môn mẫu)'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLoadDemo('vju', true)}
                className="studio-tile whitespace-nowrap rounded-lg border border-hairline-strong bg-canvas-soft/75 px-4 py-2.5 text-sm font-medium text-ink-primary hover:border-accent-primary hover:text-accent-primary disabled:opacity-50"
              >
                Thử bộ lớn (450 môn · 12k SV)
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserRole('admin')
                  scrollToSection('upload-panel')
                }}
                className="whitespace-nowrap px-2 py-2 text-sm font-medium text-accent-primary hover:underline"
              >
                Hoặc tải tệp từ máy ↓
              </button>
            </div>
          </div>

          {/* 4-Step Quick Jump Strip (Admin workflow summary) */}
          {userRole === 'admin' && (
            <div className="studio-glass grid gap-px overflow-hidden rounded-2xl border border-hairline bg-hairline/60 sm:grid-cols-2 lg:grid-cols-4">
              {OVERVIEW_STEPS.map((st) => {
                const isCurrent = activeTab === st.tab
                return (
                  <button
                    key={st.num}
                    type="button"
                    onClick={() => jumpToStep(st.tab)}
                    className="flex flex-col justify-between bg-canvas-soft/80 p-4 text-left transition-colors hover:bg-canvas-elevated/85"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          isCurrent ? 'text-accent-primary' : 'text-ink-muted'
                        }`}
                      >
                        {st.num}
                      </span>
                      <span className="text-xs text-accent-primary">Mở →</span>
                    </div>
                    <div className="mt-2">
                      <div className="text-sm font-semibold text-ink-primary">{st.title}</div>
                      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{st.summary}</p>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* Interactive Workspace */}
      <main id="workspace" className="relative z-10 mx-auto max-w-6xl space-y-6 px-6 py-8">
        {/* Role Switcher & Active Dataset Strip */}
        <div className="studio-glass flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-hairline bg-canvas-soft/75 px-5 py-3.5">
          <div className="text-sm text-ink-secondary">
            Đang mở: <span className="font-medium text-ink-primary">{run.dataset_name}</span>
            {' · '}
            <span>{isMock ? 'Dữ liệu mẫu minh họa' : 'Phiên làm việc thực tế'}</span>
            {userRole === 'admin' && (
              <>
                {' · '}
                <span className="text-xs text-ink-muted">
                  Chế độ Quản trị (bản tới sẽ bổ sung xác thực mật khẩu / Gmail)
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {ROLE_OPTIONS.map((opt) => {
              const selected = userRole === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setUserRole(opt.id)}
                  className={`studio-tile whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    selected
                      ? 'border-accent-primary bg-accent-primary text-accent-on-primary'
                      : 'border-hairline bg-canvas/60 text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>

        {errorBanner && (
          <div
            role="alert"
            className="studio-glass flex items-center justify-between gap-4 rounded-2xl border border-accent-focal/40 bg-accent-focal/10 px-4 py-3 text-sm text-accent-focal"
          >
            <span>
              <strong>Lưu ý kiểm tra dữ liệu:</strong> {errorBanner}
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

        {/* Dedicated Lecturer or Student Portal */}
        {(userRole === 'lecturer' || userRole === 'student') && (
          <RolePortal
            role={userRole}
            runId={run.run_id}
            datasetName={run.dataset_name}
            isMock={isMock}
            onLoadQuickDemo={() => void handleLoadDemo('small', false)}
            busy={busy}
          />
        )}

        {/* Full 4-Step Admin Workspace */}
        {userRole === 'admin' && (
          <>
            <section
              id="upload-panel"
              className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-ink-primary">
                    Bảng điều khiển dữ liệu &amp; chế độ xếp lịch
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {TABS.map((tab) => {
                    const active = activeTab === tab.key
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setActiveTab(tab.key)}
                        className={`studio-tile whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium ${
                          active
                            ? 'border-accent-primary bg-accent-primary/15 text-accent-primary'
                            : 'border-hairline bg-canvas/60 text-ink-secondary hover:border-hairline-strong hover:text-ink-primary'
                        }`}
                      >
                        {tab.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid gap-4 border-t border-hairline pt-4 lg:grid-cols-[1.35fr_1fr] lg:items-end">
                {/* Upload own files */}
                <div className="space-y-2.5">
                  <p className="text-xs font-medium text-ink-secondary">
                    Tải tệp danh sách thi từ máy tính của bạn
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
                    <span>
                      Tự động che tên &amp; mã cá nhân (khuyên dùng để bảo mật thông tin sinh viên)
                    </span>
                  </label>
                </div>

                {/* Schedule controls */}
                <div className="space-y-2.5 lg:border-l lg:border-hairline lg:pl-5">
                  <p className="text-xs font-medium text-ink-secondary">
                    Tùy chỉnh cách xếp lịch thi
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      aria-label="Cách xếp lịch thi"
                      value={algorithm}
                      onChange={(e) => setAlgorithm(e.target.value as ColoringAlgorithm)}
                      className="h-10 min-w-[200px] flex-1 rounded-lg border border-hairline-strong bg-canvas/80 px-3 text-sm leading-normal text-ink-primary"
                    >
                      <option value="sa_kempe">Tối ưu nhất (Khuyên dùng — giảm thi sát giờ)</option>
                      <option value="dsatur">Xếp nhanh tức thì (Ưu tiên môn trùng nhiều)</option>
                      <option value="welsh_powell">Xếp cơ bản theo thứ tự</option>
                      <option value="exact_bnb">Tìm lời giải chuẩn tuyệt đối (Bộ nhỏ)</option>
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
                      title={
                        isMock
                          ? 'Hãy bấm "Dùng thử ngay" hoặc tải tệp lên trước khi xếp lịch'
                          : 'Chạy lại bước xếp lịch với các tùy chọn hiện tại'
                      }
                      onClick={() => void handleRunSchedule()}
                      className="studio-tile h-10 whitespace-nowrap rounded-lg bg-accent-primary px-4 text-sm font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50"
                    >
                      {busy ? 'Đang xếp lịch...' : 'Bắt đầu xếp lịch thi'}
                    </button>
                  </div>
                  {isMock && (
                    <p className="text-xs text-ink-muted">
                      Mẹo: Bạn đang xem số liệu mẫu. Hãy bấm nút &ldquo;Dùng thử ngay (24 môn
                      mẫu)&rdquo; ở phần mở đầu để bật đầy đủ tính năng xếp lịch tương tác.
                    </p>
                  )}
                </div>
              </div>
            </section>

            {activeTab === 'dashboard' && (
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
                    label="Cặp môn trùng sinh viên"
                    value={run.graph_stats.num_edges.toLocaleString()}
                    hint="Không thể thi cùng ca"
                  />
                  <MetricCard
                    label="Môn trùng nhiều nhất"
                    value={`${run.graph_stats.max_degree} môn`}
                    hint="Số môn đụng độ tối đa"
                  />
                  <MetricCard
                    label="Tỷ lệ trùng lịch"
                    value={`${(run.graph_stats.density * 100).toFixed(1)}%`}
                    hint="Mức độ dày đặc"
                  />
                </div>

                <ConflictGraphView
                  graph={graphPreview}
                  minWeight={minWeight}
                  onMinWeightChange={setMinWeight}
                  onLoadQuickDemo={() => void handleLoadDemo('small')}
                  busy={busy}
                />
              </section>
            )}

            {activeTab === 'schedule' && (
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

            {activeTab === 'rooms' && (
              <div className="space-y-6">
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

            {activeTab === 'lookup' && (
              <LookupPortal runId={run.run_id} datasetName={run.dataset_name} isMock={isMock} />
            )}
          </>
        )}
      </main>

      <GuideDrawer
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onNavigateTab={(tab) => jumpToStep(tab)}
      />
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
