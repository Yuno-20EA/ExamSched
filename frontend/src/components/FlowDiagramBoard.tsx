import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { getFlowDiagrams } from '../api/client'
import type { FlowDiagramResponse } from '../types/api'

type DiagramMode = 'students' | 'invigilators' | 'rooms'

interface Props {
  runId: string
  slotsPerDay?: number
  compact?: boolean
  initialData?: FlowDiagramResponse | null
}

const DEFAULT_VISIBLE_PAIRS = 6

export function FlowDiagramBoard({ runId, compact = false, initialData = null }: Props) {
  const [mode, setMode] = useState<DiagramMode>('students')
  const [fetchedData, setFetchedData] = useState<FlowDiagramResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  const matchingExternal = initialData && initialData.run_id === runId ? initialData : null
  const data = reloadTick > 0 ? (fetchedData ?? matchingExternal) : (matchingExternal ?? fetchedData)

  useEffect(() => {
    if (reloadTick === 0 && matchingExternal) {
      setLoading(false)
      setError(null)
      return
    }
    let active = true
    setLoading(true)
    setError(null)
    void getFlowDiagrams(runId)
      .then((res) => {
        if (active) setFetchedData(res)
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Không tải được dữ liệu kiểm tra lịch thi.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [runId, reloadTick, matchingExternal])

  const stats = useMemo(() => {
    const studentFlows = data?.student_flows ?? []
    const invFlows = data?.invigilator_flows ?? []
    const roomBottlenecks = data?.room_bottlenecks ?? []

    return {
      studentTotal: data?.student_flows_total ?? studentFlows.length,
      studentShown: studentFlows.length,
      studentConflicts: data?.student_conflicts_total ?? studentFlows.filter((f) => !f.resolved).length,
      invTotal: invFlows.length,
      invConflicts: invFlows.filter((f) => f.has_conflict).length,
      roomDeficits: roomBottlenecks.filter((r) => r.status === 'deficit').length,
      roomTight: roomBottlenecks.filter((r) => r.status === 'tight').length,
    }
  }, [data])

  const summaryCards: Array<{
    key: DiagramMode
    kicker: string
    headline: string
    subtext: string
    hasIssue: boolean
  }> = [
    {
      key: 'students',
      kicker: 'SINH VIÊN',
      headline: stats.studentConflicts > 0 ? `${stats.studentConflicts} cần xử lý` : 'An toàn',
      subtext:
        stats.studentTotal > stats.studentShown
          ? `${stats.studentShown}/${stats.studentTotal} cặp hiển thị · ${stats.studentConflicts} trùng ca`
          : `${stats.studentTotal} cặp môn chung SV · ${stats.studentConflicts} trùng ca`,
      hasIssue: stats.studentConflicts > 0,
    },
    {
      key: 'invigilators',
      kicker: 'GIÁM THỊ',
      headline: stats.invConflicts > 0 ? `${stats.invConflicts} cần xử lý` : 'An toàn',
      subtext:
        stats.invConflicts > 0
          ? `${stats.invConflicts} giám thị bị xếp trùng ca`
          : `${stats.invTotal} giám thị · 0 trùng ca`,
      hasIssue: stats.invConflicts > 0,
    },
    {
      key: 'rooms',
      kicker: 'PHÒNG THI',
      headline: stats.roomDeficits > 0 ? `${stats.roomDeficits} thiếu chỗ` : 'Đủ chỗ',
      subtext:
        stats.roomDeficits > 0
          ? `${stats.roomDeficits} ca bị thiếu chỗ ngồi`
          : stats.roomTight > 0
            ? `0 ca thiếu · ${stats.roomTight} ca gần đầy`
            : '0 ca bị thiếu chỗ ngồi',
      hasIssue: stats.roomDeficits > 0,
    },
  ]

  return (
    <section className={compact ? 'space-y-5' : 'space-y-6 pt-2'}>
      {/* Left-aligned Header */}
      <div className={compact ? 'space-y-1.5' : 'max-w-2xl space-y-2.5'}>
        <p className="text-xs font-medium text-accent-primary">
          Kiểm tra lịch thi
        </p>
        {compact ? (
          <h2 className="font-display text-2xl font-bold tracking-tight text-ink-primary">
            Lịch thi đã được kiểm tra tự động.
          </h2>
        ) : (
          <h1
            className="font-display font-bold tracking-tight text-ink-primary leading-[1.08]"
            style={{ fontSize: 'clamp(2rem, 4vw, 3rem)' }}
          >
            Lịch thi đã được kiểm tra tự động.
          </h1>
        )}
        <p className="max-w-xl text-sm leading-relaxed text-ink-secondary">
          Hệ thống rà ba thứ: sinh viên có bị thi trùng ca không, giám thị có bị xếp hai nơi cùng lúc
          không, và phòng có đủ chỗ không.
        </p>
      </div>

      {/* 3 Interactive Summary Status Cards */}
      <div className="grid gap-3.5 md:grid-cols-3">
        {summaryCards.map((card) => {
          const active = mode === card.key
          const borderClass = active
            ? card.hasIssue
              ? 'border-accent-warn/80 bg-canvas-soft/95'
              : 'border-accent-primary/70 bg-canvas-soft/95'
            : card.hasIssue
              ? 'border-accent-warn/45 bg-canvas-soft/80 hover:border-accent-warn/75'
              : 'border-hairline bg-canvas-soft/75 hover:border-hairline-strong'

          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setMode(card.key)}
              aria-pressed={active}
              className={`studio-glass group flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition-colors ${borderClass}`}
            >
              <span
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  card.hasIssue
                    ? 'bg-accent-warn/15 text-accent-warn'
                    : 'bg-accent-ok/15 text-accent-ok'
                }`}
              >
                {card.hasIssue ? (
                  <AlertTriangle className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                ) : (
                  <Check className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
                )}
              </span>

              <div className="min-w-0 space-y-0.5">
                <p className="font-mono text-[11px] font-semibold tracking-wider text-ink-muted">
                  {card.kicker}
                </p>
                <p className="font-display text-lg font-bold tracking-tight text-ink-primary">
                  {card.headline}
                </p>
                <p className="truncate text-xs text-ink-secondary tabular-nums">{card.subtext}</p>
              </div>
            </button>
          )
        })}
      </div>

      {/* Compact Pill Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Chọn mục kiểm tra lịch thi"
          className="inline-flex flex-wrap items-center gap-1 rounded-full border border-hairline bg-canvas-soft/80 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'students'}
            onClick={() => setMode('students')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'students'
                ? 'bg-ink-primary text-canvas'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <span>Sinh viên</span>
            {stats.studentConflicts > 0 && (
              <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-accent-warn px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-canvas tabular-nums">
                {stats.studentConflicts}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'invigilators'}
            onClick={() => setMode('invigilators')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'invigilators'
                ? 'bg-ink-primary text-canvas'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <span>Giám thị</span>
            {stats.invConflicts > 0 && (
              <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-accent-warn px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-canvas tabular-nums">
                {stats.invConflicts}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'rooms'}
            onClick={() => setMode('rooms')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'rooms'
                ? 'bg-ink-primary text-canvas'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <span>Phòng thi</span>
            {stats.roomDeficits > 0 && (
              <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-accent-focal px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-canvas tabular-nums">
                {stats.roomDeficits}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Loading / Error States */}
      {loading && (
        <div className="studio-glass flex items-center justify-center gap-2.5 rounded-2xl border border-hairline bg-canvas-soft/75 p-10 text-sm text-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin text-accent-primary" strokeWidth={2} aria-hidden="true" />
          <span>Đang kiểm tra dữ liệu lịch thi...</span>
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-focal/40 bg-accent-focal/10 p-4 text-xs text-accent-focal"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={() => setReloadTick((v) => v + 1)}
            className="inline-flex items-center gap-1.5 rounded-full border border-accent-focal/40 px-3 py-1 font-semibold hover:bg-accent-focal/15 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
            <span>Thử lại</span>
          </button>
        </div>
      )}

      {/* Active View Body */}
      {!loading && !error && data && mode === 'students' && (
        <StudentsView
          flows={data.student_flows}
          totalPairs={data.student_flows_total ?? data.student_flows.length}
          slotsPerDay={data.slots_per_day}
        />
      )}

      {!loading && !error && data && mode === 'invigilators' && (
        <InvigilatorsView flows={data.invigilator_flows} />
      )}

      {!loading && !error && data && mode === 'rooms' && (
        <RoomsView
          bottlenecks={data.room_bottlenecks}
          totalCapacity={data.total_capacity}
        />
      )}
    </section>
  )
}

function StudentsView({
  flows,
  totalPairs,
  slotsPerDay,
}: {
  flows: FlowDiagramResponse['student_flows']
  totalPairs: number
  slotsPerDay: number
}) {
  const [onlyConflicts, setOnlyConflicts] = useState(false)
  const [showAll, setShowAll] = useState(false)

  const sortedFlows = useMemo(() => {
    const withMeta = flows.map((f) => {
      const sDay = f.source_slot !== null ? Math.floor(f.source_slot / slotsPerDay) + 1 : null
      const sSlotInDay = f.source_slot !== null ? (f.source_slot % slotsPerDay) + 1 : null
      const tDay = f.target_slot !== null ? Math.floor(f.target_slot / slotsPerDay) + 1 : null
      const tSlotInDay = f.target_slot !== null ? (f.target_slot % slotsPerDay) + 1 : null
      const isConflict = !f.resolved
      const dayDiff = sDay !== null && tDay !== null ? Math.abs(sDay - tDay) : 999
      const slotDiff =
        f.source_slot !== null && f.target_slot !== null
          ? Math.abs(f.source_slot - f.target_slot)
          : 999
      return { f, sDay, sSlotInDay, tDay, tSlotInDay, isConflict, dayDiff, slotDiff }
    })

    return withMeta.sort((a, b) => {
      if (a.isConflict !== b.isConflict) return a.isConflict ? -1 : 1
      if (a.dayDiff !== b.dayDiff) return a.dayDiff - b.dayDiff
      if (a.slotDiff !== b.slotDiff) return a.slotDiff - b.slotDiff
      return b.f.shared_students - a.f.shared_students
    })
  }, [flows, slotsPerDay])

  if (flows.length === 0) {
    return (
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 text-sm text-ink-secondary">
        Hiện chưa có cặp môn nào trùng sinh viên trong dữ liệu đang mở.
      </div>
    )
  }

  const conflictCount = sortedFlows.filter((item) => item.isConflict).length
  const filtered = onlyConflicts ? sortedFlows.filter((item) => item.isConflict) : sortedFlows
  const visible = showAll ? filtered : filtered.slice(0, DEFAULT_VISIBLE_PAIRS)
  const hasMore = filtered.length > DEFAULT_VISIBLE_PAIRS

  return (
    <div className="space-y-4">
      {/* Status Banner */}
      <div
        className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
          conflictCount > 0
            ? 'border-accent-focal/40 bg-accent-focal/10 text-accent-focal'
            : 'border-accent-ok/35 bg-accent-ok/10 text-accent-ok'
        }`}
      >
        {conflictCount > 0 ? (
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
        )}
        <span className="font-medium">
          {conflictCount > 0
            ? `Phát hiện ${conflictCount} cặp môn có chung sinh viên đang thi trùng ca.`
            : 'Không có cặp môn nào bị trùng ca. Các cặp có chung sinh viên đều đã được tách ra.'}
        </span>
      </div>

      {/* Caption + Conflict Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-secondary">
          {totalPairs > flows.length
            ? `Đang hiển thị ${flows.length} / ${totalPairs} cặp môn chung SV nhiều nhất (cặp thi sát nhau hiện trước).`
            : 'Sắp xếp theo mức sát nhau: cặp thi gần nhau nhất hiện trước.'}
        </p>

        <div
          role="group"
          aria-label="Lọc cặp môn trùng ca"
          className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas-soft/80 p-1"
        >
          <button
            type="button"
            aria-pressed={!onlyConflicts}
            onClick={() => setOnlyConflicts(false)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              !onlyConflicts
                ? 'bg-ink-primary text-canvas'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Tất cả ({sortedFlows.length})
          </button>
          <button
            type="button"
            aria-pressed={onlyConflicts}
            onClick={() => setOnlyConflicts(true)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              onlyConflicts
                ? 'bg-accent-focal/20 text-accent-focal'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Chỉ hiện cặp bị trùng ({conflictCount})
          </button>
        </div>
      </div>

      {/* Unified Single-Card List */}
      {visible.length === 0 ? (
        <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 text-center text-sm text-ink-secondary">
          Không có cặp môn nào đang trùng ca. Toàn bộ{' '}
          <strong className="font-mono text-ink-primary">{sortedFlows.length}</strong> cặp môn đều đã
          được tách khác ca thi.
        </div>
      ) : (
        <div className="studio-glass overflow-hidden rounded-2xl border border-hairline-strong bg-canvas-soft/85">
          <div className="divide-y divide-hairline">
            {visible.map(({ f, sDay, sSlotInDay, tDay, tSlotInDay, isConflict, dayDiff }) => {
              const gapLabel = isConflict
                ? 'Trùng ca'
                : dayDiff === 999
                  ? 'Chưa xếp'
                  : dayDiff === 0
                    ? 'cùng ngày'
                    : `cách ${dayDiff} ngày`

              const badgeTone = isConflict
                ? 'border-accent-focal/50 bg-accent-focal/15 text-accent-focal'
                : dayDiff <= 1
                  ? 'border-accent-warn/50 bg-accent-warn/15 text-accent-warn'
                  : 'border-accent-ok/40 bg-accent-ok/12 text-accent-ok'

              return (
                <div
                  key={`${f.source_exam_id}-${f.target_exam_id}`}
                  className={`grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-4 sm:grid-cols-[minmax(120px,1fr)_minmax(140px,1.1fr)_minmax(120px,1fr)_auto] sm:gap-5 ${
                    isConflict ? 'bg-accent-focal/5' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-sm font-bold text-ink-primary">
                      {f.source_code}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-secondary tabular-nums whitespace-nowrap">
                      {sDay !== null ? `Ngày ${sDay} · Ca ${sSlotInDay}` : 'Chưa xếp'}
                    </div>
                  </div>

                  {/* Connector Line + Gap Pill */}
                  <div className="flex items-center gap-2">
                    <span className="hidden h-px flex-1 bg-hairline-strong sm:block" aria-hidden="true" />
                    <span
                      className={`inline-flex shrink-0 items-center justify-center rounded-full border px-3 py-1 font-mono text-[11px] font-semibold whitespace-nowrap ${badgeTone}`}
                    >
                      {gapLabel}
                    </span>
                    <span className="hidden h-px flex-1 bg-hairline-strong sm:block" aria-hidden="true" />
                  </div>

                  <div className="min-w-0 text-right sm:text-left">
                    <div className="truncate font-mono text-sm font-bold text-ink-primary">
                      {f.target_code}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-secondary tabular-nums whitespace-nowrap">
                      {tDay !== null ? `Ngày ${tDay} · Ca ${tSlotInDay}` : 'Chưa xếp'}
                    </div>
                  </div>

                  <div className="col-span-3 flex items-center justify-end text-xs text-ink-secondary tabular-nums sm:col-span-1 whitespace-nowrap">
                    <strong className="mr-1 font-mono font-bold text-ink-primary">
                      {f.shared_students}
                    </strong>
                    SV chung
                  </div>
                </div>
              )
            })}
          </div>

          {hasMore && (
            <div className="flex justify-center border-t border-hairline px-5 py-3.5">
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="studio-tile inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas/70 px-4 py-1.5 text-xs font-medium text-ink-primary hover:border-accent-primary hover:text-accent-primary whitespace-nowrap"
              >
                {showAll ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    <span>Thu gọn bớt</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    <span>Xem tất cả các cặp ({filtered.length})</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function InvigilatorsView({
  flows,
}: {
  flows: FlowDiagramResponse['invigilator_flows']
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [showAllSafe, setShowAllSafe] = useState(false)

  if (flows.length === 0) {
    return (
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 text-sm text-ink-secondary">
        Chưa có dữ liệu phân công giám thị để kiểm tra trùng lịch.
      </div>
    )
  }

  const conflicts = flows.filter((inv) => inv.has_conflict)
  const safeList = flows.filter((inv) => !inv.has_conflict)
  const displayedSafe = conflicts.length > 0 && !showAllSafe ? [] : safeList

  return (
    <div className="space-y-4">
      <p className="text-xs text-ink-secondary">
        Mỗi giám thị chỉ được coi một phòng trong một ca.
      </p>

      {conflicts.length === 0 && (
        <div className="flex items-center gap-2.5 rounded-xl border border-accent-ok/35 bg-accent-ok/10 px-4 py-3 text-xs sm:text-sm text-accent-ok">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className="font-medium">
            Tất cả {flows.length} giám thị đều được phân công hợp lệ, không trùng ca hay phòng thi.
          </span>
        </div>
      )}

      {/* Conflict Rows (Clean Stacked Cards) */}
      {conflicts.length > 0 && (
        <div className="space-y-3">
          {conflicts.map((inv) => {
            const isExpanded = expandedId === inv.invigilator_id
            const slotCounts = new Map<number, number>()
            for (const dp of inv.day_pairs) {
              slotCounts.set(dp.slot_id, (slotCounts.get(dp.slot_id) ?? 0) + 1)
            }
            const summaryLine = inv.day_pairs
              .slice(0, 3)
              .map((dp) => `Ngày ${dp.day} · Ca ${dp.slot_in_day} · ${dp.course_code} (${dp.room_id})`)
              .join('  /  ')

            return (
              <div
                key={inv.invigilator_id}
                className="studio-glass overflow-hidden rounded-2xl border border-accent-warn/55 bg-canvas-soft/85"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-bold text-ink-primary">
                      <span className="font-mono">{inv.invigilator_id}</span>
                      {inv.name && inv.name !== inv.invigilator_id && (
                        <span className="ml-2 font-medium text-ink-secondary">{inv.name}</span>
                      )}
                      <span className="ml-2 text-accent-warn font-semibold">
                        · {inv.conflict_note}
                      </span>
                    </p>
                    <p className="truncate font-mono text-xs text-ink-secondary tabular-nums">
                      {summaryLine}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : inv.invigilator_id)}
                    aria-expanded={isExpanded}
                    className="studio-tile inline-flex shrink-0 items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas/70 px-4 py-1.5 text-xs font-medium text-ink-primary hover:border-accent-primary hover:text-accent-primary whitespace-nowrap"
                  >
                    <span>{isExpanded ? 'Ẩn chi tiết' : 'Xem chi tiết ca'}</span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    )}
                  </button>
                </div>

                {isExpanded && (
                  <div className="border-t border-hairline bg-canvas/55 px-5 py-3.5 space-y-2">
                    <p className="text-[11px] font-semibold text-ink-muted">
                      Đối chiếu toàn bộ {inv.shift_count} ca được giao (ca trùng giờ được tô màu cảnh báo)
                    </p>
                    <div className="divide-y divide-hairline rounded-xl border border-hairline bg-canvas-soft/75 overflow-hidden">
                      {inv.day_pairs.map((dp, i) => {
                        const isOverlap = (slotCounts.get(dp.slot_id) ?? 0) > 1
                        return (
                          <div
                            key={`${dp.slot_id}-${dp.room_id}-${i}`}
                            className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs ${
                              isOverlap ? 'bg-accent-warn/10' : ''
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                              <span
                                className={`font-semibold ${
                                  isOverlap ? 'text-accent-warn' : 'text-accent-primary'
                                }`}
                              >
                                Ngày {dp.day} · Ca {dp.slot_in_day}
                              </span>
                              <span className="text-ink-primary">{dp.room_id}</span>
                              <span className="text-ink-secondary">({dp.course_code})</span>
                            </div>
                            <span
                              className={`text-[11px] font-semibold whitespace-nowrap ${
                                isOverlap ? 'text-accent-warn' : 'text-accent-ok'
                              }`}
                            >
                              {isOverlap ? 'Trùng khung giờ' : 'Bình thường'}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Safe Invigilators Toggle when conflicts exist */}
      {conflicts.length > 0 && safeList.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowAllSafe((v) => !v)}
            className="text-xs font-medium text-accent-primary hover:underline"
          >
            {showAllSafe
              ? 'Ẩn danh sách giám thị hợp lệ'
              : `Xem thêm ${safeList.length} giám thị không bị trùng lịch`}
          </button>
        </div>
      )}

      {/* Unified Clean List for Non-Conflicting Invigilators */}
      {displayedSafe.length > 0 && (
        <div className="studio-glass overflow-hidden rounded-2xl border border-hairline-strong bg-canvas-soft/85 divide-y divide-hairline">
          {displayedSafe.map((inv) => {
            const isExpanded = expandedId === inv.invigilator_id
            return (
              <div key={inv.invigilator_id}>
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold text-ink-primary">
                      <span className="font-mono">{inv.invigilator_id}</span>
                      {inv.name && inv.name !== inv.invigilator_id && (
                        <span className="ml-2 font-normal text-ink-secondary">{inv.name}</span>
                      )}
                    </p>
                    <p className="truncate font-mono text-xs text-ink-muted tabular-nums">
                      {inv.day_pairs
                        .slice(0, 4)
                        .map((dp) => `N${dp.day} C${dp.slot_in_day} · ${dp.room_id}`)
                        .join(' / ')}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : inv.invigilator_id)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-hairline bg-canvas/70 px-3 py-1 font-mono text-xs text-ink-secondary hover:border-accent-primary hover:text-ink-primary whitespace-nowrap"
                  >
                    <span>{inv.shift_count} ca</span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    )}
                  </button>
                </div>

                {isExpanded && (
                  <div className="border-t border-hairline bg-canvas/50 px-5 py-3">
                    <div className="flex flex-wrap gap-2">
                      {inv.day_pairs.map((dp, i) => (
                        <div
                          key={`${dp.slot_id}-${dp.room_id}-${i}`}
                          className="rounded-lg border border-hairline bg-canvas-soft px-3 py-1.5 font-mono text-xs tabular-nums text-ink-primary"
                        >
                          <span className="font-semibold text-accent-primary">
                            N{dp.day} C{dp.slot_in_day}
                          </span>{' '}
                          {dp.room_id}{' '}
                          <span className="text-ink-muted">({dp.course_code})</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function RoomsView({
  bottlenecks,
  totalCapacity,
}: {
  bottlenecks: FlowDiagramResponse['room_bottlenecks']
  totalCapacity?: number
}) {
  const [expandedSlotId, setExpandedSlotId] = useState<number | null>(null)

  if (bottlenecks.length === 0) {
    return (
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 text-sm text-ink-secondary">
        Chưa có kết quả chia phòng thi để theo dõi sức chứa từng ca.
      </div>
    )
  }

  const deficitCount = bottlenecks.filter((b) => b.status === 'deficit').length

  return (
    <div className="space-y-4">
      <div
        className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
          deficitCount > 0
            ? 'border-accent-focal/40 bg-accent-focal/10 text-accent-focal'
            : 'border-accent-ok/35 bg-accent-ok/10 text-accent-ok'
        }`}
      >
        {deficitCount > 0 ? (
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
        )}
        <span className="font-medium">
          {deficitCount > 0
            ? `Phát hiện ${deficitCount} ca thi đang thiếu chỗ ngồi. Bấm vào từng dòng để xem phòng liên quan.`
            : 'Mọi ca đều đủ chỗ ngồi. Những ca từ 85% trở lên được đánh dấu để theo dõi.'}
        </span>
      </div>

      <div className="studio-glass overflow-hidden rounded-2xl border border-hairline-strong bg-canvas-soft/85 divide-y divide-hairline">
        {bottlenecks.map((b) => {
          const capacityDenom =
            totalCapacity && totalCapacity > 0
              ? totalCapacity
              : Math.max(b.total_demand, b.max_flow_value, 1)
          const rawPct = Math.round((b.total_demand / capacityDenom) * 100)
          const barScale = Math.min(1, Math.max(0.02, b.total_demand / capacityDenom))
          const isHigh = b.status === 'tight' || rawPct >= 85
          const barColor =
            b.status === 'deficit'
              ? 'bg-accent-focal'
              : isHigh
                ? 'bg-accent-warn'
                : 'bg-accent-ok'
          const isExpanded = expandedSlotId === b.slot_id

          return (
            <div key={b.slot_id}>
              <button
                type="button"
                onClick={() => setExpandedSlotId(isExpanded ? null : b.slot_id)}
                aria-expanded={isExpanded}
                className="grid w-full grid-cols-1 items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-canvas-elevated/45 sm:grid-cols-[120px_1fr_auto] sm:gap-5"
              >
                <span className="font-mono text-sm font-bold text-ink-primary whitespace-nowrap tabular-nums">
                  Ngày {b.day} · Ca {b.slot_in_day}
                </span>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-hairline/70">
                  <div
                    className={`h-full w-full origin-left rounded-full transition-transform duration-300 ${barColor}`}
                    style={{ transform: `scaleX(${barScale})` }}
                  />
                </div>

                <div className="flex items-center justify-end gap-2 font-mono text-xs tabular-nums text-ink-secondary whitespace-nowrap">
                  <span>
                    <strong className="text-ink-primary">{b.total_demand}</strong>/{capacityDenom}{' '}
                    chỗ
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-semibold ${
                      b.status === 'deficit'
                        ? 'text-accent-focal'
                        : isHigh
                          ? 'text-accent-warn'
                          : 'text-ink-primary'
                    }`}
                  >
                    {rawPct}%
                  </span>
                </div>
              </button>

              {isExpanded && (
                <div className="border-t border-hairline bg-canvas/55 px-5 py-3 text-xs text-ink-secondary space-y-1">
                  <div>
                    <strong className="text-ink-primary">Môn thi ({b.contending_exams.length}):</strong>{' '}
                    <span className="font-mono">{b.contending_exams.join(', ') || '—'}</span>
                  </div>
                  <div>
                    <strong className="text-ink-primary">Phòng sử dụng:</strong>{' '}
                    <span className="font-mono">{b.saturated_rooms.join(', ') || '—'}</span>
                  </div>
                  {b.seat_deficit > 0 && (
                    <div className="font-semibold text-accent-focal">
                      Cần bổ sung tối thiểu {b.seat_deficit} chỗ ngồi cho ca này.
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
