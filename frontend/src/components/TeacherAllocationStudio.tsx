import { useRef, useState } from 'react'
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileSpreadsheet,
  Globe,
  Loader2,
  Upload,
  X,
} from 'lucide-react'
import {
  autoAllocateFromFile,
  downloadProtectedExport,
  publishRunToStudents,
} from '../api/client'
import type { AutoAllocateResponse, FlowDiagramResponse, RunStatusResponse } from '../types/api'
import { RoomFlowDiagramPanel } from './RoomFlowDiagramPanel'

interface Props {
  run: RunStatusResponse
  flowData: FlowDiagramResponse | null
  flowLoading: boolean
  isPublished: boolean
  onAllocated: (result: AutoAllocateResponse) => void
  onPublished: (runId: string) => void
  onLoadSampleRun: (preset: 'small' | 'vju') => void
  onOpen3DRooms: () => void
  busyOuter: boolean
}

function downloadSampleCsv(): void {
  const csv = [
    'ma_mon,ten_mon,so_sinh_vien,thoi_luong,ngay,ca',
    'CS101,Nhập môn lập trình,85,90,1,1',
    'CS102,Cấu trúc dữ liệu,72,90,1,1',
    'CS103,Cơ sở dữ liệu,60,90,1,2',
    'MATH201,Giải tích 1,95,90,1,2',
    'ENG101,Tiếng Anh học thuật,110,60,2,1',
    'PHY101,Vật lý đại cương,48,90,2,2',
  ].join('\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'mau_lich_thi_don_gian.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function TeacherAllocationStudio({
  run,
  flowData,
  flowLoading,
  isPublished,
  onAllocated,
  onPublished,
  onLoadSampleRun,
  onOpen3DRooms,
  busyOuter,
}: Props) {
  const [format, setFormat] = useState<'simple' | 'toronto' | 'itc2007' | 'json'>('simple')
  const [formatOverride, setFormatOverride] = useState(false)
  const [primaryFile, setPrimaryFile] = useState<File | null>(null)
  const [secondaryFile, setSecondaryFile] = useState<File | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [roomCount, setRoomCount] = useState(5)
  const [roomCapacity, setRoomCapacity] = useState(40)
  const [slotsPerDay, setSlotsPerDay] = useState(3)
  const [maxDays, setMaxDays] = useState(7)
  const [anonymize, setAnonymize] = useState(true)
  const [publishNow, setPublishNow] = useState(true)
  const [augmentRooms, setAugmentRooms] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)

  const [step, setStep] = useState<0 | 1 | 2 | 3 | 4>(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const resultRef = useRef<HTMLDivElement | null>(null)

  const isRunning = busy || busyOuter

  const applyIncomingFiles = (incomingList: FileList | File[] | null) => {
    const files = incomingList ? Array.from(incomingList) : []
    if (files.length === 0) return
    setError(null)
    setNotice(null)

    const lower = (f: File) => f.name.toLowerCase()
    const crsFile = files.find((f) => lower(f).endsWith('.crs'))
    const stuFile = files.find((f) => lower(f).endsWith('.stu'))
    const examFile = files.find((f) => lower(f).endsWith('.exam'))
    const jsonFile = files.find((f) => lower(f).endsWith('.json'))

    // Auto-pair Toronto files even when selected together in reverse order or one after another
    if (crsFile || stuFile || (format === 'toronto' && files.length === 1 && lower(files[0]).endsWith('.txt'))) {
      setFormat('toronto')
      setFormatOverride(false)
      if (crsFile && stuFile) {
        setPrimaryFile(crsFile)
        setSecondaryFile(stuFile)
        return
      }
      if (crsFile) {
        setPrimaryFile(crsFile)
        if (format !== 'toronto') setSecondaryFile(null)
        return
      }
      if (stuFile) {
        setSecondaryFile(stuFile)
        if (format !== 'toronto') setPrimaryFile(null)
        return
      }
      // Single .txt while already in Toronto mode fills whichever slot is empty
      if (!primaryFile) setPrimaryFile(files[0])
      else setSecondaryFile(files[0])
      return
    }

    if (examFile) {
      setFormat('itc2007')
      setFormatOverride(false)
      setPrimaryFile(examFile)
      setSecondaryFile(null)
      return
    }

    if (jsonFile) {
      setFormat('json')
      setFormatOverride(false)
      setPrimaryFile(jsonFile)
      setSecondaryFile(null)
      return
    }

    if (!formatOverride) {
      setFormat('simple')
    }
    setPrimaryFile(files[0])
    setSecondaryFile(null)
  }

  const handleManualFormatChange = (next: 'simple' | 'toronto' | 'itc2007' | 'json') => {
    if (next === format) return
    setFormat(next)
    setFormatOverride(true)
    setError(null)
    setNotice(null)
    // Clear incompatible files when switching formats manually
    if (next !== 'toronto') {
      setSecondaryFile(null)
    }
    if (primaryFile) {
      const name = primaryFile.name.toLowerCase()
      const matches =
        (next === 'toronto' && (name.endsWith('.crs') || name.endsWith('.txt'))) ||
        (next === 'itc2007' && (name.endsWith('.exam') || name.endsWith('.txt'))) ||
        (next === 'json' && name.endsWith('.json')) ||
        (next === 'simple' && (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv')))
      if (!matches) setPrimaryFile(null)
    }
  }

  const torontoMissingStu = format === 'toronto' && Boolean(primaryFile) && !secondaryFile
  const torontoMissingCrs = format === 'toronto' && !primaryFile && Boolean(secondaryFile)
  const canSubmit = Boolean(primaryFile) && (format !== 'toronto' || Boolean(secondaryFile))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!primaryFile) {
      setError(
        format === 'toronto'
          ? 'Vui lòng chọn cả 2 tệp Toronto (.crs và .stu) trước khi chạy.'
          : 'Vui lòng chọn tệp lịch thi (.xlsx, .csv, .crs/.stu, .exam hoặc .json) trước khi chạy.',
      )
      return
    }
    if (format === 'toronto' && !secondaryFile) {
      setError('Bộ dữ liệu Toronto cần đủ cả 2 tệp .crs và .stu. Vui lòng chọn thêm tệp .stu đi kèm.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    setStep(1)

    const t1 = window.setTimeout(() => setStep(2), 250)
    const t2 = window.setTimeout(() => setStep(3), 650)

    try {
      const res = await autoAllocateFromFile({
        format: formatOverride ? format : 'auto',
        name: primaryFile.name.replace(/\.[^.]+$/, ''),
        roomCount,
        roomCapacity,
        slotsPerDay,
        maxDays,
        anonymize,
        publish: publishNow,
        augmentRooms: (format === 'itc2007' || format === 'json') ? augmentRooms : false,
        primaryFile,
        secondaryFile,
      })
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      setStep(4)
      onAllocated(res)
      if (res.published) {
        onPublished(res.run.run_id)
      }
      const extraNotes = (res.notes ?? []).length > 0 ? ` ${res.notes!.join(' ')}` : ''
      const deficits = res.run.room_allocation?.min_cut_diagnostics.length ?? 0
      const deficitHint =
        deficits > 0
          ? ` Còn ${deficits} ca thiếu ghế — tăng số phòng/sức chứa hoặc bật bổ sung phòng dự phòng rồi chạy lại.`
          : ''
      setNotice(
        `Đã xử lý xong ${res.run.graph_stats.num_exams} môn (${res.room_count} phòng · tổng ${res.total_capacity} chỗ).` +
          (res.published ? ' Lịch đã được công bố cho sinh viên.' : ' Đang lưu dạng bản nháp.') +
          extraNotes +
          deficitHint,
      )
      window.setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 120)
    } catch (err) {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      setStep(0)
      setError(err instanceof Error ? err.message : 'Không xử lý được tệp lịch thi.')
    } finally {
      setBusy(false)
    }
  }

  const handlePublishCurrent = async () => {
    setBusy(true)
    setError(null)
    try {
      await publishRunToStudents(run.run_id)
      onPublished(run.run_id)
      setNotice('Đã công bố lịch thi này lên màn hình tra cứu của Sinh viên.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể công bố lịch thi lúc này.')
    } finally {
      setBusy(false)
    }
  }

  const handleExport = async (fmt: 'xlsx' | 'pdf') => {
    setBusy(true)
    setError(null)
    try {
      await downloadProtectedExport(run.run_id, fmt)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được tệp xuất.')
    } finally {
      setBusy(false)
    }
  }

  const totalAssigned = run.room_allocation
    ? run.room_allocation.allocations.reduce((s, a) => s + a.assigned_students, 0)
    : 0
  const usedRooms = run.room_allocation
    ? new Set(run.room_allocation.allocations.map((a) => a.room_id)).size
    : 0
  const deficitCount = run.room_allocation?.min_cut_diagnostics.length ?? 0

  return (
    <div className="space-y-8">
      {/* Left-aligned Hero Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-medium text-accent-primary">
            Tự phân phòng một bước
          </p>
          <h1
            className="font-display font-bold tracking-tight text-ink-primary leading-[1.08]"
            style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)' }}
          >
            Tải file lịch thi, tự chia phòng ngay.
          </h1>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Chọn hoặc kéo-thả tệp <strong>Excel / CSV</strong> (Mã môn, Số sinh viên hoặc đăng ký theo MSSV), cặp tệp{' '}
            <strong>Toronto (.crs + .stu)</strong>, tệp <strong>ITC 2007 (.exam)</strong> hoặc <strong>JSON</strong>. Hệ thống tự nhận diện, xếp ca và chia phòng ngay.
          </p>
        </div>

        <button
          type="button"
          onClick={downloadSampleCsv}
          className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas-soft/80 px-4 text-xs font-medium text-ink-primary hover:border-accent-primary hover:text-accent-primary whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
          <span>Tải file mẫu (.csv)</span>
        </button>
      </div>

      {/* Upload & Quick Config Card */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="studio-glass rounded-2xl border border-hairline-strong bg-canvas-soft/80 p-6 space-y-5"
      >
        <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          {/* Dropzone (multi-file & auto-detect) */}
          <div className="space-y-2.5">
            <label
              htmlFor="auto-allocate-file"
              onDragOver={(e) => {
                e.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setIsDragging(false)
                applyIncomingFiles(e.dataTransfer.files)
              }}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-6 py-7 text-center transition-colors ${
                isDragging
                  ? 'border-accent-primary bg-accent-primary/10'
                  : 'border-hairline-strong bg-canvas/70 hover:border-accent-primary'
              }`}
            >
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-accent-primary/35 bg-accent-primary/15 text-accent-primary">
                <Upload className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-ink-primary">
                {format === 'toronto'
                  ? 'Chọn hoặc thả cặp tệp Toronto (.crs + .stu)'
                  : format === 'itc2007'
                    ? 'Chọn hoặc thả tệp ITC 2007 (.exam)'
                    : format === 'json'
                      ? 'Chọn hoặc thả tệp dữ liệu (.json)'
                      : 'Chọn hoặc thả tệp lịch thi'}
              </p>
              <p className="max-w-sm text-xs text-ink-secondary">
                Hỗ trợ <strong>.xlsx, .csv, .crs + .stu, .exam, .json</strong>. Với bộ Toronto, bạn có thể chọn cùng lúc cả 2 tệp (không cần đúng thứ tự).
              </p>
              <input
                id="auto-allocate-file"
                type="file"
                multiple
                accept=".xlsx,.xls,.csv,.crs,.stu,.exam,.json,.txt"
                className="sr-only"
                onChange={(e) => {
                  applyIncomingFiles(e.target.files)
                  e.target.value = ''
                }}
              />
            </label>

            {(primaryFile || secondaryFile) && (
              <div className="space-y-1.5 rounded-xl border border-hairline bg-canvas/60 px-3.5 py-2.5 text-xs">
                <p className="font-medium text-accent-primary">
                  {format === 'toronto'
                    ? 'Đã nhận diện: Toronto (.crs + .stu) — sẽ dùng danh sách phòng mặc định bên phải.'
                    : format === 'itc2007'
                      ? 'Đã nhận diện: ITC 2007 (.exam) — ưu tiên danh sách [Rooms] gốc trong tệp.'
                      : format === 'json'
                        ? 'Đã nhận diện: JSON theo chuẩn ExamSched.'
                        : 'Đã nhận diện: Bảng tính Excel / CSV.'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {primaryFile && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-hairline-strong bg-canvas px-2.5 py-1 text-ink-primary">
                      <span className="font-mono">{primaryFile.name}</span>
                      <span className="text-ink-muted">({Math.max(1, Math.ceil(primaryFile.size / 1024))} KB)</span>
                      <button
                        type="button"
                        aria-label={`Bỏ tệp ${primaryFile.name}`}
                        onClick={() => setPrimaryFile(null)}
                        className="text-ink-muted hover:text-accent-focal"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                      </button>
                    </span>
                  )}
                  {secondaryFile && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-hairline-strong bg-canvas px-2.5 py-1 text-ink-primary">
                      <span className="font-mono">{secondaryFile.name}</span>
                      <span className="text-ink-muted">({Math.max(1, Math.ceil(secondaryFile.size / 1024))} KB)</span>
                      <button
                        type="button"
                        aria-label={`Bỏ tệp ${secondaryFile.name}`}
                        onClick={() => setSecondaryFile(null)}
                        className="text-ink-muted hover:text-accent-focal"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </div>
                {torontoMissingStu && (
                  <p className="text-accent-focal">
                    Cần chọn thêm tệp <strong>.stu</strong> đi kèm để ghép đủ cặp dữ liệu Toronto.
                  </p>
                )}
                {torontoMissingCrs && (
                  <p className="text-accent-focal">
                    Cần chọn thêm tệp <strong>.crs</strong> đi kèm để ghép đủ cặp dữ liệu Toronto.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Default Room Config */}
          <div className="flex flex-col justify-between gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="cfg-room-count" className="block text-xs font-medium text-ink-secondary">
                  Số phòng mặc định
                </label>
                <input
                  id="cfg-room-count"
                  type="number"
                  min={1}
                  max={50}
                  value={roomCount}
                  onChange={(e) => setRoomCount(Math.max(1, Math.min(50, Number(e.target.value) || 5)))}
                  className="h-10 w-full rounded-lg border border-hairline-strong bg-canvas px-3 font-mono text-sm tabular-nums text-ink-primary focus:border-accent-primary focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="cfg-room-cap" className="block text-xs font-medium text-ink-secondary">
                  Số chỗ / phòng
                </label>
                <input
                  id="cfg-room-cap"
                  type="number"
                  min={10}
                  max={500}
                  value={roomCapacity}
                  onChange={(e) => setRoomCapacity(Math.max(10, Math.min(500, Number(e.target.value) || 40)))}
                  className="h-10 w-full rounded-lg border border-hairline-strong bg-canvas px-3 font-mono text-sm tabular-nums text-ink-primary focus:border-accent-primary focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="cfg-slots-day" className="block text-xs font-medium text-ink-secondary">
                  Số ca / ngày
                </label>
                <input
                  id="cfg-slots-day"
                  type="number"
                  min={1}
                  max={6}
                  value={slotsPerDay}
                  onChange={(e) => setSlotsPerDay(Math.max(1, Math.min(6, Number(e.target.value) || 3)))}
                  className="h-10 w-full rounded-lg border border-hairline-strong bg-canvas px-3 font-mono text-sm tabular-nums text-ink-primary focus:border-accent-primary focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="cfg-max-days" className="block text-xs font-medium text-ink-secondary">
                  Số ngày tối đa
                </label>
                <input
                  id="cfg-max-days"
                  type="number"
                  min={1}
                  max={30}
                  value={maxDays}
                  onChange={(e) => setMaxDays(Math.max(1, Math.min(30, Number(e.target.value) || 7)))}
                  className="h-10 w-full rounded-lg border border-hairline-strong bg-canvas px-3 font-mono text-sm tabular-nums text-ink-primary focus:border-accent-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-2">
              {(format === 'itc2007' || format === 'json') && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={augmentRooms}
                    onChange={(e) => setAugmentRooms(e.target.checked)}
                    className="h-4 w-4 rounded accent-accent-primary"
                  />
                  <span>Cho phép bổ sung thêm phòng dự phòng từ cấu hình trên khi thiếu ghế</span>
                </label>
              )}
              <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={publishNow}
                  onChange={(e) => setPublishNow(e.target.checked)}
                  className="h-4 w-4 rounded accent-accent-primary"
                />
                <span>Công bố ngay lên màn hình tra cứu của Sinh viên sau khi chia xong</span>
              </label>
            </div>
          </div>
        </div>

        {/* Collapsible Advanced Formats */}
        <div className="border-t border-hairline pt-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary"
          >
            {showAdvanced ? (
              <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
            )}
            <span>Tùy chọn nâng cao (ghi đè định dạng, ẩn danh MSSV)</span>
          </button>

          {showAdvanced && (
            <div className="mt-3 grid gap-3 rounded-xl border border-hairline bg-canvas/60 p-4 sm:grid-cols-3">
              <div className="space-y-1">
                <label htmlFor="adv-format" className="block text-xs text-ink-muted">
                  Loại tệp
                </label>
                <select
                  id="adv-format"
                  value={format}
                  onChange={(e) =>
                    handleManualFormatChange(e.target.value as 'simple' | 'toronto' | 'itc2007' | 'json')
                  }
                  className="h-9 w-full rounded-lg border border-hairline-strong bg-canvas px-2.5 text-xs text-ink-primary"
                >
                  <option value="simple">Excel / CSV (mặc định)</option>
                  <option value="toronto">Toronto (.crs + .stu)</option>
                  <option value="itc2007">ITC2007 (.exam)</option>
                  <option value="json">JSON chuẩn ExamSched</option>
                </select>
              </div>
              {format === 'toronto' && (
                <div className="space-y-1">
                  <label htmlFor="adv-sec-file" className="block text-xs text-ink-muted">
                    Tệp .stu kèm theo
                  </label>
                  <input
                    id="adv-sec-file"
                    type="file"
                    accept=".stu,.txt"
                    onChange={(e) => setSecondaryFile(e.target.files?.[0] ?? null)}
                    className="block w-full text-xs text-ink-secondary file:mr-2 file:rounded-md file:border-0 file:bg-accent-primary/15 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-accent-primary"
                  />
                </div>
              )}
              <label className="flex cursor-pointer items-center gap-2 self-end pb-1.5 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={anonymize}
                  onChange={(e) => setAnonymize(e.target.checked)}
                  className="h-4 w-4 rounded accent-accent-primary"
                />
                <span>Ẩn danh mã sinh viên khi nhập</span>
              </label>
            </div>
          )}
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => onLoadSampleRun('small')}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas/70 px-3.5 text-xs font-medium text-ink-secondary hover:text-ink-primary disabled:opacity-50"
            >
              <Database className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>Dùng mẫu nhỏ (24 môn)</span>
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => onLoadSampleRun('vju')}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas/70 px-3.5 text-xs font-medium text-ink-secondary hover:text-ink-primary disabled:opacity-50"
            >
              <Database className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>Dùng mẫu lớn (450 môn)</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={isRunning || !canSubmit}
            className="studio-tile inline-flex h-11 items-center justify-center gap-2 rounded-full bg-accent-primary px-6 text-sm font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" strokeWidth={2} aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            )}
            <span>{busy ? 'Đang tự động chia phòng...' : 'Tự động xếp lịch & chia phòng'}</span>
          </button>
        </div>

        {/* 4-step Progress Strip */}
        {step > 0 && (
          <div className="grid grid-cols-2 gap-2 border-t border-hairline pt-4 sm:grid-cols-4">
            {[
              { idx: 1, label: 'Đọc danh sách' },
              { idx: 2, label: 'Xếp ca tránh trùng' },
              { idx: 3, label: 'Chia phòng tự động' },
              { idx: 4, label: 'Hoàn tất sơ đồ' },
            ].map((item) => {
              const done = step >= item.idx
              return (
                <div
                  key={item.idx}
                  className={`flex items-center gap-2 text-xs font-medium ${
                    done ? 'text-accent-primary' : 'text-ink-muted'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={done ? 2.2 : 1.5} aria-hidden="true" />
                  <span>{item.label}</span>
                </div>
              )
            })}
          </div>
        )}
      </form>

      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-accent-ok/40 bg-accent-ok/10 px-4 py-3 text-xs font-medium text-accent-ok">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-accent-focal/40 bg-accent-focal/10 px-4 py-3 text-xs font-medium text-accent-focal"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Results Summary Strip + Action Bar */}
      <div ref={resultRef} className="space-y-6 pt-2">
        <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-ink-muted">Số môn thi</p>
                <p className="font-mono text-xl font-bold tabular-nums text-ink-primary">
                  {run.graph_stats.num_exams}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-ink-muted">Lượt thí sinh đã xếp</p>
                <p className="font-mono text-xl font-bold tabular-nums text-ink-primary">
                  {totalAssigned > 0 ? totalAssigned.toLocaleString() : run.graph_stats.num_students.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-ink-muted">Phòng đã dùng</p>
                <p className="font-mono text-xl font-bold tabular-nums text-ink-primary">
                  {usedRooms}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-ink-muted">Tình trạng chỗ ngồi</p>
                <p
                  className={`font-mono text-xl font-bold tabular-nums ${
                    deficitCount > 0 ? 'text-accent-focal' : 'text-accent-ok'
                  }`}
                >
                  {deficitCount > 0 ? `Thiếu ${deficitCount} ca` : 'Đủ 100%'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isPublished && (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => void handlePublishCurrent()}
                  className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                >
                  <Globe className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span>Công bố cho sinh viên</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpen3DRooms}
                className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas/70 px-3.5 text-xs font-medium text-ink-primary hover:border-accent-primary whitespace-nowrap"
              >
                <Boxes className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>Xem phòng 3D</span>
              </button>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => void handleExport('xlsx')}
                className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas/70 px-3.5 text-xs font-medium text-ink-primary hover:border-accent-primary disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>Xuất Excel</span>
              </button>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => void handleExport('pdf')}
                className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas/70 px-3.5 text-xs font-medium text-ink-primary hover:border-accent-primary disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>Xuất PDF</span>
              </button>
            </div>
          </div>
        </div>

        {/* Relocated & Redesigned Room Flow Diagram inside Auto Room Allocation */}
        <RoomFlowDiagramPanel data={flowData} loading={flowLoading} />
      </div>
    </div>
  )
}
