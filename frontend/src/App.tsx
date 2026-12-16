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
import { InvigilatorTable } from './components/InvigilatorTable'
import { MinCutAlertPanel } from './components/MinCutAlertPanel'
import { ScheduleMatrix } from './components/ScheduleMatrix'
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
  { key: 'dashboard', label: '1. Tổng quan & Đồ thị (F1)' },
  { key: 'schedule', label: '2. Lịch thi & Cận dưới (F2/F6/MPP)' },
  { key: 'rooms', label: '3. Phân phòng Min-Cut & Coi thi (F3/F4)' },
  { key: 'lookup', label: '4. Tra cứu & Xuất Excel/PDF (F5)' },
]

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard')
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
  const [uploadFormat, setUploadFormat] = useState<'toronto' | 'itc2007' | 'csv' | 'xlsx'>('csv')
  const [anonymizeUpload, setAnonymizeUpload] = useState(true)
  const [primaryFile, setPrimaryFile] = useState<File | null>(null)
  const [secondaryFile, setSecondaryFile] = useState<File | null>(null)

  const refreshGraph = useCallback(
    async (runId: string, weight: number) => {
      try {
        const preview = await getConflictGraph(runId, weight, 48)
        setGraphPreview(preview)
      } catch {
        // Keep existing preview if graph fetch fails transiently.
      }
    },
    [],
  )

  useEffect(() => {
    if (!isMock) {
      void refreshGraph(run.run_id, minWeight)
    }
  }, [isMock, run.run_id, minWeight, refreshGraph])

  const handleLoadDemo = async (preset: 'small' | 'vju') => {
    setBusy(true)
    setErrorBanner(null)
    try {
      const created = await createDemoRun(preset, 42)
      setIsMock(false)
      setPreassignedSlots({})
      setMaxSlots(preset === 'vju' ? 28 : 12)
      const scheduled = await scheduleRun(created.run_id, {
        algorithm,
        max_slots: preset === 'vju' ? 28 : 12,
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
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Không thể kết nối Backend API')
    } finally {
      setBusy(false)
    }
  }

  const handleUpload = async () => {
    if (!primaryFile) {
      setErrorBanner('Vui lòng chọn tệp dữ liệu chính trước khi tải lên.')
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
      setErrorBanner(err instanceof Error ? err.message : 'Lỗi định dạng tệp đầu vào')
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
      setErrorBanner(err instanceof Error ? err.message : 'Xung đột khi xếp lịch')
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
      setErrorBanner(err instanceof Error ? err.message : 'Không thể lập lịch lại MPP')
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
      setErrorBanner(err instanceof Error ? err.message : 'Lỗi phân phòng Edmonds-Karp')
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
      setErrorBanner(err instanceof Error ? err.message : 'Lỗi phân công giám thị')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <header className="border-b border-hairline bg-canvas-soft">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-ink-muted">
              ExamSched · Đề tài 20 · VJU-VNU
            </p>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">
              Hệ thống Lập lịch thi, Phân phòng &amp; Coi thi
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-hairline bg-canvas px-3 py-1 font-mono text-ink-secondary">
              {run.dataset_name}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLoadDemo('small')}
              className="rounded bg-accent-primary px-3 py-1.5 font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              Demo 24 môn
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLoadDemo('vju')}
              className="rounded bg-ink-primary px-3 py-1.5 font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              Demo VJU 12k SV / 450 môn
            </button>
          </div>
        </div>

        {/* Control & Upload Ribbon */}
        <div className="mx-auto max-w-6xl border-t border-hairline px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={uploadFormat}
              onChange={(e) =>
                setUploadFormat(e.target.value as 'toronto' | 'itc2007' | 'csv' | 'xlsx')
              }
              className="rounded border border-hairline bg-canvas px-2 py-1 font-mono"
            >
              <option value="csv">CSV (enrollments + rooms)</option>
              <option value="xlsx">Excel (.xlsx)</option>
              <option value="toronto">Toronto (.crs + .stu)</option>
              <option value="itc2007">ITC 2007 (.exam)</option>
            </select>
            <input
              type="file"
              onChange={(e) => setPrimaryFile(e.target.files?.[0] ?? null)}
              className="max-w-[180px] text-[11px]"
            />
            {(uploadFormat === 'toronto' || uploadFormat === 'csv') && (
              <input
                type="file"
                onChange={(e) => setSecondaryFile(e.target.files?.[0] ?? null)}
                className="max-w-[180px] text-[11px]"
              />
            )}
            <label className="flex items-center gap-1 text-ink-secondary">
              <input
                type="checkbox"
                checked={anonymizeUpload}
                onChange={(e) => setAnonymizeUpload(e.target.checked)}
              />
              Ẩn danh PII (R5)
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleUpload()}
              className="rounded border border-hairline bg-canvas px-3 py-1 font-medium hover:border-accent-primary disabled:opacity-50"
            >
              Tải tệp lên
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value as ColoringAlgorithm)}
              className="rounded border border-hairline bg-canvas px-2 py-1 font-mono"
            >
              <option value="sa_kempe">SA + Chuỗi Kempe (CSR Numba)</option>
              <option value="dsatur">DSATUR (Tham lam bão hòa)</option>
              <option value="welsh_powell">Welsh–Powell</option>
              <option value="exact_bnb">Nhánh cận Chính xác (B&amp;B)</option>
            </select>
            <label className="flex items-center gap-1 font-mono text-ink-secondary">
              Ca max:
              <input
                type="number"
                min={1}
                max={80}
                value={maxSlots}
                onChange={(e) => setMaxSlots(Number(e.target.value))}
                className="w-14 rounded border border-hairline bg-canvas px-2 py-1 text-right"
              />
            </label>
            <button
              type="button"
              disabled={busy || isMock}
              onClick={() => void handleRunSchedule()}
              className="rounded bg-accent-primary px-3 py-1 font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {busy ? 'Đang xử lý...' : 'Xếp lịch (F2/F6)'}
            </button>
          </div>
        </div>

        <nav className="mx-auto flex max-w-6xl gap-1 px-6 overflow-x-auto">
          {TABS.map((tab) => {
            const active = activeTab === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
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
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {errorBanner && (
          <div className="flex items-center justify-between rounded-lg border border-accent-focal/40 bg-red-50/50 px-4 py-3 text-xs text-accent-focal">
            <span>
              <strong>Lỗi kiểm tra dữ liệu (R6):</strong> {errorBanner}
            </span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="font-mono underline"
            >
              Đóng
            </button>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <section className="space-y-6">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
              <MetricCard label="Số môn thi |M|" value={String(run.graph_stats.num_exams)} />
              <MetricCard label="Tổng SV N_S" value={run.graph_stats.num_students.toLocaleString()} />
              <MetricCard label="Cạnh xung đột |E|" value={run.graph_stats.num_edges.toLocaleString()} />
              <MetricCard label="Bậc max Δ(G)" value={String(run.graph_stats.max_degree)} />
              <MetricCard label="Mật độ D" value={run.graph_stats.density.toFixed(4)} />
            </div>
            <ConflictGraphView
              graph={graphPreview}
              minWeight={minWeight}
              onMinWeightChange={setMinWeight}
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

        {activeTab === 'lookup' && <LookupPortal runId={run.run_id} isMock={isMock} />}
      </main>
    </div>
  )
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-hairline bg-canvas-soft p-4">
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-ink-primary">{value}</p>
    </div>
  )
}

export default App
