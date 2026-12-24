export interface CalendarEventInput {
  uid: string
  title: string
  description: string
  location: string
  dayOffset: number // 1-based exam day (Day 1 = anchor Monday)
  slotInDay: number // 1..3
  timeWindow?: string | null
  durationMinutes?: number
}

const DEFAULT_SLOT_STARTS: Record<number, { hour: number; minute: number }> = {
  1: { hour: 8, minute: 0 },
  2: { hour: 10, minute: 0 },
  3: { hour: 13, minute: 30 },
}

function getNextMondayAnchor(): Date {
  const now = new Date()
  const day = now.getDay() // 0 Sun .. 6 Sat
  const diff = day === 0 ? 1 : 8 - day
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff, 0, 0, 0, 0)
}

function parseTimeRange(
  timeWindow: string | null | undefined,
  slotInDay: number,
  durationMinutes: number,
): { startHour: number; startMinute: number; endHour: number; endMinute: number } {
  const fallback = DEFAULT_SLOT_STARTS[slotInDay] ?? DEFAULT_SLOT_STARTS[1]
  if (timeWindow) {
    const match = timeWindow.match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/)
    if (match) {
      return {
        startHour: Number(match[1]),
        startMinute: Number(match[2]),
        endHour: Number(match[3]),
        endMinute: Number(match[4]),
      }
    }
  }
  const totalStart = fallback.hour * 60 + fallback.minute
  const totalEnd = totalStart + Math.max(30, durationMinutes)
  return {
    startHour: Math.floor(totalStart / 60),
    startMinute: totalStart % 60,
    endHour: Math.floor(totalEnd / 60) % 24,
    endMinute: totalEnd % 60,
  }
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function formatIcsLocalDate(date: Date, hour: number, minute: number): string {
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `T${pad(hour)}${pad(minute)}00`
  )
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

/**
 * Generates and downloads an RFC 5545 .ics calendar file for an exam or invigilation duty.
 * Since backend schedules store relative exam day numbers (Day 1, Day 2...), events anchor
 * cleanly to the upcoming Monday while stating the exact exam day in the description.
 */
export function downloadExamIcs(event: CalendarEventInput): void {
  const anchor = getNextMondayAnchor()
  const targetDate = new Date(anchor)
  targetDate.setDate(anchor.getDate() + Math.max(0, event.dayOffset - 1))

  const { startHour, startMinute, endHour, endMinute } = parseTimeRange(
    event.timeWindow,
    event.slotInDay,
    event.durationMinutes ?? 90,
  )

  const dtStart = formatIcsLocalDate(targetDate, startHour, startMinute)
  const dtEnd = formatIcsLocalDate(targetDate, endHour, endMinute)
  const now = new Date()
  const dtStamp =
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ExamSched//Exam Schedule Export//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(event.uid)}@examsched.local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `DESCRIPTION:${escapeIcsText(event.description)}`,
    `LOCATION:${escapeIcsText(event.location)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const safeName = event.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48)
  link.href = url
  link.download = `${safeName || 'exam_schedule'}.ics`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
