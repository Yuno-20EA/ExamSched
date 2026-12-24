import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Boxes,
  CalendarPlus,
  CheckCircle2,
  Download,
  ShieldCheck,
} from 'lucide-react'
import { getExportUrl } from '../api/client'
import { downloadExamIcs } from '../lib/calendarIcs'
import type { PersonalDutyItem, PersonalExamItem, PersonalLookupResponse } from '../types/api'

interface NormalizedEntry {
  key: string
  role: 'student' | 'lecturer'
  courseCode: string
  courseName: string
  day: number | null
  slotId: number | null
  slotInDay: number
  timeWindow: string
  durationMinutes: number
  roomLabel: string
  primaryRoomId: string | null
  seatNumber: string | null
}

interface Props {
  role: 'student' | 'lecturer'
  result: PersonalLookupResponse
  runId: string | null
  isMock: boolean
  onOpen3DRoom?: (roomId: string, studentCode?: string | null) => void
}

function normalizeStudentExam(ex: PersonalExamItem): NormalizedEntry {
  const slotInDay = ex.slot_in_day ?? (ex.slot_id !== null ? (ex.slot_id % 3) + 1 : 1)
  const roomLabel =
    ex.assigned_room ??
    (ex.rooms.length > 0 ? ex.rooms.map((r) => r.room_id).join(', ') : 'Chưa chia phòng')
  return {
    key: `stu-${ex.exam_id}`,
    role: 'student',
    courseCode: ex.course_code,
    courseName: ex.course_name || ex.exam_id,
    day: ex.day,
    slotId: ex.slot_id,
    slotInDay,
    timeWindow: ex.time_window ?? `${ex.duration_minutes} phút`,
    durationMinutes: ex.duration_minutes,
    roomLabel,
    primaryRoomId: ex.assigned_room ?? ex.rooms[0]?.room_id ?? null,
    seatNumber: ex.seat_number ?? null,
  }
}

function normalizeDuty(duty: PersonalDutyItem, idx: number): NormalizedEntry {
  const slotInDay = duty.slot_in_day ?? (duty.slot_id % 3) + 1
  return {
    key: `lec-${duty.slot_id}-${duty.room_id}-${idx}`,
    role: 'lecturer',
    courseCode: duty.course_code ?? duty.exam_id,
    courseName: duty.course_name || 'Nhiệm vụ coi thi',
    day: duty.day,
    slotId: duty.slot_id,
    slotInDay,
    timeWindow: duty.time_window ?? `${duty.duration_minutes ?? 90} phút`,
    durationMinutes: duty.duration_minutes ?? 90,
    roomLabel: duty.room_id,
    primaryRoomId: duty.room_id,
    seatNumber: null,
  }
}

export function ExamScheduleShowcase({
  role,
  result,
  runId,
  isMock,
  onOpen3DRoom,
}: Props) {
  const [selectedDay, setSelectedDay] = useState<number | 'all'>('all')
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [icsNotice, setIcsNotice] = useState<string | null>(null)

  const allEntries = useMemo<NormalizedEntry[]>(() => {
    const raw =
      role === 'student'
        ? result.student_exams.map(normalizeStudentExam)
        : result.invigilator_duties.map(normalizeDuty)

    return raw.sort((a, b) => {
      const dayA = a.day ?? 999
      const dayB = b.day ?? 999
      if (dayA !== dayB) return dayA - dayB
      const slotA = a.slotId ?? 999
      const slotB = b.slotId ?? 999
      return slotA - slotB
    })
  }, [role, result])

  // Real client-side conflict check based on overlapping slot_id
  const conflictStats = useMemo(() => {
    const slotCounts = new Map<number, number>()
    for (const entry of allEntries) {
      if (entry.slotId === null) continue
      slotCounts.set(entry.slotId, (slotCounts.get(entry.slotId) ?? 0) + 1)
    }
    let conflictingSlots = 0
    for (const count of slotCounts.values()) {
      if (count > 1) conflictingSlots += 1
    }
    return {
      hasConflict: conflictingSlots > 0,
      conflictingSlots,
      distinctRooms: new Set(allEntries.map((e) => e.primaryRoomId).filter(Boolean)).size,
      distinctDays: new Set(allEntries.map((e) => e.day).filter((d): d is number => d !== null)).size,
    }
  }, [allEntries])

  const availableDays = useMemo(() => {
    const days = new Set<number>()
    for (const entry of allEntries) {
      if (entry.day !== null) days.add(entry.day)
    }
    return Array.from(days).sort((a, b) => a - b)
  }, [allEntries])

  const visibleEntries = useMemo(() => {
    if (role !== 'lecturer' || selectedDay === 'all') return allEntries
    return allEntries.filter((e) => e.day === selectedDay)
  }, [allEntries, role, selectedDay])

  const featuredEntry = useMemo(() => {
    if (visibleEntries.length === 0) return null
    if (selectedKey) {
      const found = visibleEntries.find((e) => e.key === selectedKey)
      if (found) return found
    }
    return visibleEntries[0]
  }, [visibleEntries, selectedKey])

  const agendaEntries = useMemo(() => {
    if (!featuredEntry) return []
    const others = visibleEntries.filter((e) => e.key !== featuredEntry.key)
    return others.length > 0 ? others : visibleEntries
  }, [visibleEntries, featuredEntry])

  if (allEntries.length === 0) {
    return (
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 text-sm text-ink-secondary">
        Không tìm thấy {role === 'student' ? 'môn thi' : 'ca coi thi'} nào cho mã{' '}
        <span className="font-mono font-semibold text-ink-primary">{result.query}</span>. Bạn hãy
        kiểm tra lại mã số hoặc bấm thử mã mẫu ngay phía trên.
      </div>
    )
  }

  const firstSeatNumber = allEntries.find((e) => e.seatNumber)?.seatNumber ?? null
  const primaryRoomFirst = featuredEntry?.primaryRoomId ?? null

  const handleAddToCalendar = (entry: NormalizedEntry) => {
    downloadExamIcs({
      uid: `${result.run_id}-${result.query}-${entry.courseCode}-${entry.slotId ?? 0}`,
      title:
        role === 'student'
          ? `Thi ${entry.courseCode} - ${entry.courseName}`
          : `Coi thi ${entry.courseCode} (${entry.roomLabel})`,
      description: [
        `Mã tra cứu: ${result.query}`,
        entry.day !== null ? `Ngày thi thứ ${entry.day}, Ca ${entry.slotInDay}` : 'Chưa xếp ca',
        entry.seatNumber ? `Số báo danh: ${entry.seatNumber}` : null,
        `Phòng thi: ${entry.roomLabel}`,
        'Ghi chú: Ngày lịch được neo tạm theo thứ Hai sắp tới từ dữ liệu tương đối của hệ thống.',
      ]
        .filter(Boolean)
        .join('\n'),
      location: entry.roomLabel,
      dayOffset: entry.day ?? 1,
      slotInDay: entry.slotInDay,
      timeWindow: entry.timeWindow,
      durationMinutes: entry.durationMinutes,
    })
    setIcsNotice(`Đã tải lịch ${entry.courseCode}.ics`)
    window.setTimeout(() => setIcsNotice(null), 3200)
  }

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <span className="font-mono text-base font-bold text-ink-primary">{result.query}</span>
        {firstSeatNumber && (
          <span className="font-mono text-ink-secondary tabular-nums">
            SBD <strong className="text-ink-primary">{firstSeatNumber}</strong>
          </span>
        )}
        <span className="text-ink-secondary tabular-nums">
          {allEntries.length} {role === 'student' ? 'môn thi' : 'ca gác thi'}
        </span>

        {conflictStats.hasConflict ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-focal/40 bg-accent-focal/15 px-3 py-0.5 text-xs font-semibold text-accent-focal whitespace-nowrap">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>Trùng {conflictStats.conflictingSlots} ca thi</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-ok/40 bg-accent-ok/15 px-3 py-0.5 text-xs font-semibold text-accent-ok whitespace-nowrap">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>Không trùng lịch</span>
          </span>
        )}

        {icsNotice && (
          <span className="text-xs font-medium text-accent-primary whitespace-nowrap">
            {icsNotice}
          </span>
        )}
      </div>

      {/* 2-Column Asymmetric Layout */}
      <div className="grid gap-4 lg:grid-cols-[1.12fr_1fr] lg:items-start">
        {/* Left Spotlight Card */}
        {featuredEntry && (
          <article className="studio-glass flex flex-col justify-between rounded-2xl border border-hairline-strong bg-canvas-soft/85 p-6 space-y-6">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <span className="text-xs font-semibold tracking-wider text-ink-secondary">
                  {role === 'student' ? 'Môn thi kế tiếp' : 'Ca coi thi kế tiếp'}
                </span>
                {featuredEntry.day !== null && (
                  <div className="text-right leading-none">
                    <span className="font-mono text-2xl font-bold tabular-nums text-accent-primary">
                      N{String(featuredEntry.day).padStart(2, '0')}
                    </span>
                    <span className="ml-1.5 text-xs text-ink-secondary">
                      Ca {featuredEntry.slotInDay}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <h3 className="font-display text-2xl font-bold tracking-tight text-ink-primary sm:text-[26px]">
                  <span className="font-mono">{featuredEntry.courseCode}</span>
                  {featuredEntry.courseName && featuredEntry.courseName !== featuredEntry.courseCode && (
                    <span> · {featuredEntry.courseName}</span>
                  )}
                </h3>
                <p className="text-sm text-ink-secondary">
                  {featuredEntry.day !== null
                    ? `Ngày thi thứ ${featuredEntry.day}, Ca ${featuredEntry.slotInDay} (${featuredEntry.durationMinutes} phút)`
                    : 'Chưa xếp ca thi'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 border-t border-dashed border-hairline-strong pt-5 sm:grid-cols-3">
              <div className="min-w-0 space-y-1">
                <p className="text-xs text-ink-muted">Giờ thi</p>
                <p className="font-mono text-base font-bold tabular-nums text-ink-primary whitespace-nowrap">
                  {featuredEntry.timeWindow}
                </p>
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-xs text-ink-muted">Phòng thi</p>
                <p className="truncate font-mono text-base font-bold text-ink-primary">
                  {featuredEntry.roomLabel}
                </p>
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-xs text-ink-muted">
                  {role === 'student' ? 'Số báo danh' : 'Loại ca'}
                </p>
                <p className="font-mono text-base font-bold tabular-nums text-ink-primary whitespace-nowrap">
                  {role === 'student'
                    ? featuredEntry.seatNumber ?? '—'
                    : `Ca ${featuredEntry.slotInDay}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleAddToCalendar(featuredEntry)}
                className="studio-tile inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-accent-primary px-5 text-xs font-semibold text-accent-on-primary hover:opacity-90 whitespace-nowrap shrink-0"
              >
                <CalendarPlus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>Thêm vào lịch (.ics)</span>
              </button>

              {onOpen3DRoom && primaryRoomFirst && (
                <button
                  type="button"
                  onClick={() =>
                    onOpen3DRoom(
                      primaryRoomFirst,
                      role === 'student' ? result.query : null,
                    )
                  }
                  className="studio-tile inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-hairline-strong bg-canvas/70 px-4 text-xs font-medium text-ink-primary hover:border-accent-primary hover:text-accent-primary whitespace-nowrap shrink-0"
                >
                  <Boxes className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span>Xem phòng 3D</span>
                </button>
              )}

              {role === 'student' && runId && !isMock && (
                <a
                  href={getExportUrl(runId, 'pdf', result.query)}
                  className="studio-tile inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-hairline-strong bg-canvas/70 px-4 text-xs font-medium text-ink-primary hover:border-accent-primary hover:text-accent-primary whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span>Tải phiếu (.pdf)</span>
                </a>
              )}
            </div>
          </article>
        )}

        {/* Right Column: Real Summary Card + Stacked Agenda Card */}
        <div className="space-y-4">
          {/* Real Summary Card (zero mock notifications) */}
          <div className="studio-glass rounded-2xl border border-hairline-strong bg-canvas-soft/85 p-4">
            <div className="flex items-start gap-3">
              <div
                className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                  conflictStats.hasConflict
                    ? 'border-accent-focal/40 bg-accent-focal/15 text-accent-focal'
                    : 'border-accent-primary/40 bg-accent-primary/15 text-accent-primary'
                }`}
              >
                {conflictStats.hasConflict ? (
                  <AlertTriangle className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-semibold text-ink-primary">
                  {conflictStats.hasConflict
                    ? `Phát hiện ${conflictStats.conflictingSlots} ca có lịch trùng giờ`
                    : role === 'student'
                      ? `Đủ ${allEntries.length} môn · Không có ca thi trùng giờ`
                      : `Tổng ${allEntries.length} ca gác · Phân bổ không trùng giờ`}
                </p>
                <p className="text-xs text-ink-secondary tabular-nums">
                  {conflictStats.distinctDays} ngày thi · {conflictStats.distinctRooms} phòng thi
                  {featuredEntry && featuredEntry.day !== null
                    ? ` · Gần nhất: Ngày ${featuredEntry.day}, Ca ${featuredEntry.slotInDay}`
                    : ''}
                </p>
              </div>
            </div>
          </div>

          {/* Upcoming Agenda List */}
          <div className="studio-glass overflow-hidden rounded-2xl border border-hairline-strong bg-canvas-soft/85">
            {role === 'lecturer' && availableDays.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-hairline px-4 py-3">
                <button
                  type="button"
                  onClick={() => setSelectedDay('all')}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedDay === 'all'
                      ? 'bg-accent-primary text-accent-on-primary'
                      : 'text-ink-secondary hover:bg-canvas-elevated hover:text-ink-primary'
                  }`}
                >
                  Tất cả ({allEntries.length})
                </button>
                {availableDays.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => {
                      setSelectedDay(day)
                      setSelectedKey(null)
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-medium tabular-nums transition-colors whitespace-nowrap ${
                      selectedDay === day
                        ? 'bg-accent-primary text-accent-on-primary'
                        : 'text-ink-secondary hover:bg-canvas-elevated hover:text-ink-primary'
                    }`}
                  >
                    Ngày {day}
                  </button>
                ))}
              </div>
            )}

            <div className="divide-y divide-hairline">
              {agendaEntries.map((item) => {
                const isActive = featuredEntry?.key === item.key
                return (
                  <div
                    key={item.key}
                    className={`flex items-center gap-3.5 px-4 py-3.5 transition-colors ${
                      isActive ? 'bg-accent-primary/10' : 'hover:bg-canvas-elevated/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedKey(item.key)}
                      className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                    >
                      <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border border-hairline-strong bg-canvas/80 font-mono leading-tight">
                        <span className="text-base font-bold tabular-nums text-ink-primary">
                          {item.day !== null ? String(item.day).padStart(2, '0') : '—'}
                        </span>
                        <span className="text-[10px] font-medium text-ink-muted">
                          Ngày
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="truncate text-sm font-semibold text-ink-primary">
                          <span className="font-mono">{item.courseCode}</span>
                          {item.courseName && item.courseName !== item.courseCode && (
                            <span className="font-normal text-ink-secondary">
                              {' '}
                              · {item.courseName}
                            </span>
                          )}
                        </p>
                        <p className="truncate font-mono text-xs tabular-nums text-ink-secondary">
                          <span className="whitespace-nowrap">{item.timeWindow}</span>
                          <span className="mx-1.5 text-ink-muted" aria-hidden="true">
                            ·
                          </span>
                          <span>{item.roomLabel}</span>
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded-full border border-hairline-strong bg-canvas/70 px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-ink-secondary whitespace-nowrap">
                        Ca {item.slotInDay}
                      </span>
                      {onOpen3DRoom && item.primaryRoomId && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpen3DRoom(
                              item.primaryRoomId!,
                              role === 'student' ? result.query : null,
                            )
                          }
                          aria-label={`Xem phòng 3D ${item.primaryRoomId}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-hairline text-ink-secondary transition-colors hover:border-accent-primary hover:text-accent-primary"
                        >
                          <Boxes className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
