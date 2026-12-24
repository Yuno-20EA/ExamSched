import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitMerge,
  LayoutList,
  RotateCcw,
} from 'lucide-react'
import type { FlowDiagramResponse, RoomFlowLink } from '../types/api'

interface Props {
  data: FlowDiagramResponse | null
  loading?: boolean
}

type ViewMode = 'cards' | 'diagram'

interface ShiftGroup {
  slotId: number
  day: number
  slotInDay: number
  totalStudents: number
  totalRoomCapacity: number
  rooms: RoomFlowLink[]
}

const DEFAULT_VISIBLE_SHIFTS = 6

export function RoomFlowDiagramPanel({ data, loading = false }: Props) {
  const [viewMode, setViewMode] = useState<ViewMode>('cards')
  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(null)
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null)
  const [expandedSlotId, setExpandedSlotId] = useState<number | null>(null)
  const [hoveredLinkKey, setHoveredLinkKey] = useState<string | null>(null)
  const [showAllShifts, setShowAllShifts] = useState(false)

  const links = useMemo(() => data?.room_flow_links ?? [], [data])
  const bottlenecks = useMemo(() => data?.room_bottlenecks ?? [], [data])
  const totalCapacity = data?.total_capacity ?? 0

  // Group links by shift for the super-readable default card view
  const shiftGroups = useMemo<ShiftGroup[]>(() => {
    const map = new Map<number, ShiftGroup>()
    for (const lnk of links) {
      const existing = map.get(lnk.slot_id)
      if (existing) {
        existing.totalStudents += lnk.assigned_students
        existing.totalRoomCapacity += lnk.room_capacity
        existing.rooms.push(lnk)
      } else {
        map.set(lnk.slot_id, {
          slotId: lnk.slot_id,
          day: lnk.day,
          slotInDay: lnk.slot_in_day,
          totalStudents: lnk.assigned_students,
          totalRoomCapacity: lnk.room_capacity,
          rooms: [lnk],
        })
      }
    }
    return Array.from(map.values())
      .sort((a, b) => a.slotId - b.slotId)
      .map((g) => ({
        ...g,
        rooms: [...g.rooms].sort((a, b) => b.assigned_students - a.assigned_students),
      }))
  }, [links])

  // Build crisp SVG flow layout (all colors wrapped in rgb(var(--...)) so every theme works!)
  const diagram = useMemo(() => {
    if (links.length === 0) return null

    const shiftTotals = new Map<
      number,
      { slotId: number; day: number; slotInDay: number; students: number; roomCount: number }
    >()
    const roomTotals = new Map<
      string,
      {
        roomId: string
        roomName: string
        capacity: number
        maxAssigned: number
        totalAssigned: number
        shiftCount: number
      }
    >()

    for (const lnk of links) {
      const st = shiftTotals.get(lnk.slot_id)
      if (st) {
        st.students += lnk.assigned_students
        st.roomCount += 1
      } else {
        shiftTotals.set(lnk.slot_id, {
          slotId: lnk.slot_id,
          day: lnk.day,
          slotInDay: lnk.slot_in_day,
          students: lnk.assigned_students,
          roomCount: 1,
        })
      }
      const rt = roomTotals.get(lnk.room_id)
      if (rt) {
        rt.totalAssigned += lnk.assigned_students
        rt.maxAssigned = Math.max(rt.maxAssigned, lnk.assigned_students)
        rt.shiftCount += 1
      } else {
        roomTotals.set(lnk.room_id, {
          roomId: lnk.room_id,
          roomName: lnk.room_name || lnk.room_id,
          capacity: lnk.room_capacity,
          maxAssigned: lnk.assigned_students,
          totalAssigned: lnk.assigned_students,
          shiftCount: 1,
        })
      }
    }

    const shiftList = Array.from(shiftTotals.values())
      .sort((a, b) => a.slotId - b.slotId)
      .slice(0, 7)
    const roomList = Array.from(roomTotals.values())
      .sort((a, b) => b.totalAssigned - a.totalAssigned)
      .slice(0, 7)

    const shiftIds = new Set(shiftList.map((s) => s.slotId))
    const roomIds = new Set(roomList.map((r) => r.roomId))
    const visibleLinks = links.filter((l) => shiftIds.has(l.slot_id) && roomIds.has(l.room_id))

    const rowCount = Math.max(shiftList.length, roomList.length, 2)
    const nodeH = 54
    const rowGap = 14
    const topPad = 18
    const height = topPad * 2 + rowCount * nodeH + (rowCount - 1) * rowGap
    const width = 820
    const leftX = 12
    const nodeW = 200
    const rightX = width - nodeW - 12

    const shiftCoords = new Map<number, { y: number; cy: number }>()
    const shiftSpan = shiftList.length * nodeH + Math.max(0, shiftList.length - 1) * rowGap
    const shiftStartY = (height - shiftSpan) / 2
    shiftList.forEach((s, idx) => {
      const y = shiftStartY + idx * (nodeH + rowGap)
      shiftCoords.set(s.slotId, { y, cy: y + nodeH / 2 })
    })

    const roomCoords = new Map<string, { y: number; cy: number }>()
    const roomSpan = roomList.length * nodeH + Math.max(0, roomList.length - 1) * rowGap
    const roomStartY = (height - roomSpan) / 2
    roomList.forEach((r, idx) => {
      const y = roomStartY + idx * (nodeH + rowGap)
      roomCoords.set(r.roomId, { y, cy: y + nodeH / 2 })
    })

    const maxFlowStudents = Math.max(1, ...visibleLinks.map((l) => l.assigned_students))

    return {
      width,
      height,
      leftX,
      rightX,
      nodeW,
      nodeH,
      shiftList,
      roomList,
      visibleLinks,
      shiftCoords,
      roomCoords,
      maxFlowStudents,
    }
  }, [links])

  const activeDetails = useMemo(() => {
    if (selectedShiftId === null && selectedRoomId === null) return null
    return links.filter((l) => {
      if (selectedShiftId !== null && l.slot_id !== selectedShiftId) return false
      if (selectedRoomId !== null && l.room_id !== selectedRoomId) return false
      return true
    })
  }, [links, selectedShiftId, selectedRoomId])

  if (loading) {
    return (
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/75 p-6 text-sm text-ink-secondary">
        Đang sắp xếp sơ đồ phòng thi và số chỗ ngồi...
      </div>
    )
  }

  if (!data || (links.length === 0 && bottlenecks.length === 0)) {
    return (
      <div className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/70 p-6 text-sm leading-relaxed text-ink-secondary">
        Sau khi tải danh sách môn thi và bấm <strong>Tự động xếp lịch &amp; chia phòng</strong>,
        bạn sẽ thấy ngay mỗi ca thi xếp vào những phòng nào và còn trống bao nhiêu ghế tại đây.
      </div>
    )
  }

  const deficitCount = bottlenecks.filter((b) => b.status === 'deficit').length
  const tightCount = bottlenecks.filter((b) => b.status === 'tight').length
  const visibleShiftGroups = showAllShifts
    ? shiftGroups
    : shiftGroups.slice(0, DEFAULT_VISIBLE_SHIFTS)

  const hasSelection = selectedShiftId !== null || selectedRoomId !== null

  return (
    <div className="space-y-5">
      {/* Header + Friendly View Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink-primary">
            <GitMerge
              className="h-5 w-5 shrink-0 text-accent-primary"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <span>Phân bổ phòng thi &amp; số chỗ ngồi</span>
          </h3>
          <p className="text-xs leading-relaxed text-ink-secondary sm:text-sm">
            {viewMode === 'cards'
              ? 'Xem nhanh từng ca thi đang dùng những phòng nào, mỗi phòng có bao nhiêu sinh viên và còn trống mấy ghế.'
              : 'Bấm vào một Ca thi bên trái hoặc Phòng thi bên phải để làm nổi bật đường nối tương ứng.'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Chọn cách xem phân bổ phòng thi"
          className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas/85 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'cards'}
            onClick={() => setViewMode('cards')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'cards'
                ? 'bg-ink-primary text-canvas'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <LayoutList className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>Theo từng ca</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'diagram'}
            onClick={() => setViewMode('diagram')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'diagram'
                ? 'bg-ink-primary text-canvas'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <GitMerge className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>Sơ đồ kết nối</span>
          </button>
        </div>
      </div>

      {/* Plain-language Status Banner + Simple 3-color Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas-soft/75 px-4 py-3">
        <div
          className={`flex items-center gap-2 text-xs font-semibold sm:text-sm ${
            deficitCount > 0
              ? 'text-accent-focal'
              : tightCount > 0
                ? 'text-accent-primary'
                : 'text-accent-ok'
          }`}
        >
          {deficitCount > 0 || tightCount > 0 ? (
            <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          )}
          <span>
            {deficitCount > 0
              ? `Có ${deficitCount} ca thi đang thiếu chỗ ngồi — hãy thêm phòng hoặc tăng sức chứa.`
              : tightCount > 0
                ? `Đủ chỗ toàn bộ, có ${tightCount} ca gần đầy (từ 85% số ghế trở lên).`
                : 'Tất cả ca thi đều đủ chỗ ngồi và còn khoảng trống thoáng.'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-accent-ok" aria-hidden="true" />
            <span>Còn rộng (&lt;85%)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-accent-primary" aria-hidden="true" />
            <span>Sắp đầy (≥85%)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-accent-focal" aria-hidden="true" />
            <span>Thiếu ghế</span>
          </span>
        </div>
      </div>

      {/* VIEW 1 (Default): Easy-to-read Shift -> Room Cards */}
      {viewMode === 'cards' && shiftGroups.length > 0 && (
        <div className="space-y-3">
          {visibleShiftGroups.map((group) => {
            const isOverShift = group.rooms.some((r) => r.assigned_students > r.room_capacity)
            const isTightShift =
              !isOverShift &&
              group.rooms.some(
                (r) => r.room_capacity > 0 && r.assigned_students / r.room_capacity >= 0.85,
              )

            return (
              <article
                key={group.slotId}
                className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/80 p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-display text-sm font-bold text-ink-primary sm:text-base">
                      Ngày {group.day} — Ca {group.slotInDay}
                    </span>
                    <span className="text-xs font-medium text-ink-secondary">
                      {group.totalStudents} thí sinh · {group.rooms.length} phòng
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      isOverShift
                        ? 'border-accent-focal/40 bg-accent-focal/10 text-accent-focal'
                        : isTightShift
                          ? 'border-accent-primary/40 bg-accent-primary/10 text-accent-primary'
                          : 'border-accent-ok/40 bg-accent-ok/10 text-accent-ok'
                    }`}
                  >
                    {isOverShift ? 'Thiếu chỗ' : isTightShift ? 'Gần đầy' : 'Đủ chỗ'}
                  </span>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {group.rooms.map((rm) => {
                    const cap = Math.max(1, rm.room_capacity)
                    const pct = Math.round((rm.assigned_students / cap) * 100)
                    const ratio = Math.min(1, Math.max(0, rm.assigned_students / cap))
                    const remain = rm.room_capacity - rm.assigned_students
                    const barColor =
                      remain < 0
                        ? 'bg-accent-focal'
                        : pct >= 85
                          ? 'bg-accent-primary'
                          : 'bg-accent-ok'

                    return (
                      <div
                        key={`${group.slotId}-${rm.room_id}`}
                        className="rounded-xl border border-hairline bg-canvas/75 p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-ink-primary truncate">
                            {rm.room_name}
                          </span>
                          <span
                            className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                              remain < 0
                                ? 'text-accent-focal'
                                : pct >= 85
                                  ? 'text-accent-primary'
                                  : 'text-ink-primary'
                            }`}
                          >
                            {rm.assigned_students}/{rm.room_capacity} chỗ
                          </span>
                        </div>

                        <div className="h-2 w-full overflow-hidden rounded-full bg-hairline">
                          <div
                            className={`h-full origin-left rounded-full transition-transform duration-300 ${barColor}`}
                            style={{ transform: `scaleX(${ratio})` }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] text-ink-secondary">
                          <span className="truncate font-mono" title={rm.exam_codes.join(', ')}>
                            Môn: {rm.exam_codes.join(', ')}
                          </span>
                          <span
                            className={`shrink-0 font-semibold whitespace-nowrap ${
                              remain < 0 ? 'text-accent-focal' : 'text-ink-muted'
                            }`}
                          >
                            {remain < 0 ? `Thiếu ${Math.abs(remain)}` : `Còn ${remain} ghế`}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </article>
            )
          })}

          {shiftGroups.length > DEFAULT_VISIBLE_SHIFTS && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setShowAllShifts((prev) => !prev)}
                className="studio-tile inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas-soft/80 px-4 py-2 text-xs font-semibold text-ink-primary hover:border-accent-primary"
              >
                {showAllShifts ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                    <span>Thu gọn còn {DEFAULT_VISIBLE_SHIFTS} ca đầu</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                    <span>Xem tất cả {shiftGroups.length} ca thi</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: Fixed Interactive SVG Connection Diagram (Theme-safe rgb(var(--...)) colors!) */}
      {viewMode === 'diagram' && diagram && (
        <div className="studio-glass space-y-4 rounded-2xl border border-hairline-strong bg-canvas-soft/80 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
            <div className="flex flex-wrap items-center gap-2 font-semibold text-ink-primary">
              <span>Cột trái: Ca thi</span>
              <ArrowRight className="h-3.5 w-3.5 text-accent-primary" strokeWidth={2} aria-hidden="true" />
              <span>Cột phải: Phòng thi</span>
            </div>

            {hasSelection ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedShiftId(null)
                  setSelectedRoomId(null)
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas px-3 py-1 text-xs font-semibold text-ink-primary hover:border-accent-primary"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                <span>Hiện lại tất cả đường nối</span>
              </button>
            ) : (
              <span className="text-[11px] text-ink-muted">
                Di chuột lên đường nối hoặc bấm vào ô bất kỳ để xem số sinh viên
              </span>
            )}
          </div>

          <div className="overflow-x-auto pb-1">
            <svg
              viewBox={`0 0 ${diagram.width} ${diagram.height}`}
              className="h-auto w-full min-w-[660px]"
              role="img"
              aria-label="Sơ đồ nối từ từng ca thi sang các phòng thi"
            >
              {/* Connection Ribbons */}
              {diagram.visibleLinks.map((lnk, idx) => {
                const sPos = diagram.shiftCoords.get(lnk.slot_id)
                const rPos = diagram.roomCoords.get(lnk.room_id)
                if (!sPos || !rPos) return null

                const linkKey = `${lnk.slot_id}-${lnk.room_id}-${idx}`
                const x1 = diagram.leftX + diagram.nodeW
                const x2 = diagram.rightX
                const midX = (x1 + x2) / 2
                const d = `M ${x1} ${sPos.cy} C ${midX} ${sPos.cy}, ${midX} ${rPos.cy}, ${x2} ${rPos.cy}`

                const isHovered = hoveredLinkKey === linkKey
                const isMatched =
                  (selectedShiftId === null || lnk.slot_id === selectedShiftId) &&
                  (selectedRoomId === null || lnk.room_id === selectedRoomId)
                const isFocused = isHovered || (hasSelection && isMatched)
                const isDimmed = (hasSelection && !isMatched) || (hoveredLinkKey !== null && !isHovered)

                const isOver = lnk.assigned_students > lnk.room_capacity
                const isTight =
                  !isOver &&
                  lnk.room_capacity > 0 &&
                  lnk.assigned_students / lnk.room_capacity >= 0.85

                const strokeColor = isOver
                  ? 'rgb(var(--accent-focal))'
                  : isTight
                    ? 'rgb(var(--accent-primary))'
                    : 'rgb(var(--accent-ok))'
                const strokeWidth = 2.5 + (lnk.assigned_students / diagram.maxFlowStudents) * 7

                return (
                  <g key={linkKey}>
                    <path
                      d={d}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isFocused ? strokeWidth + 1.5 : strokeWidth}
                      strokeLinecap="round"
                      opacity={isFocused ? 0.92 : isDimmed ? 0.1 : 0.45}
                      className="cursor-pointer transition-opacity duration-200"
                      onMouseEnter={() => setHoveredLinkKey(linkKey)}
                      onMouseLeave={() => setHoveredLinkKey(null)}
                      onClick={() => {
                        setSelectedShiftId(lnk.slot_id)
                        setSelectedRoomId(lnk.room_id)
                      }}
                    >
                      <title>{`Ngày ${lnk.day} · Ca ${lnk.slot_in_day} → ${lnk.room_name}: ${lnk.assigned_students}/${lnk.room_capacity} chỗ (Môn: ${lnk.exam_codes.join(', ')})`}</title>
                    </path>

                    {/* Show crisp student count badge directly on focused/hovered ribbon */}
                    {isFocused && (
                      <g
                        transform={`translate(${midX}, ${(sPos.cy + rPos.cy) / 2})`}
                        style={{ pointerEvents: 'none' }}
                      >
                        <rect
                          x={-34}
                          y={-11}
                          width={68}
                          height={22}
                          rx={11}
                          fill="rgb(var(--canvas-elevated))"
                          stroke={strokeColor}
                          strokeWidth={1.5}
                        />
                        <text
                          x={0}
                          y={4}
                          textAnchor="middle"
                          fill="rgb(var(--ink-primary))"
                          fontSize="11"
                          fontWeight="600"
                          fontFamily="var(--font-sans)"
                        >
                          {`${lnk.assigned_students} SV`}
                        </text>
                      </g>
                    )}
                  </g>
                )
              })}

              {/* Left Nodes: Shifts */}
              {diagram.shiftList.map((s) => {
                const pos = diagram.shiftCoords.get(s.slotId)
                if (!pos) return null
                const active = selectedShiftId === s.slotId
                return (
                  <g
                    key={`shift-${s.slotId}`}
                    transform={`translate(${diagram.leftX}, ${pos.y})`}
                    className="cursor-pointer"
                    onClick={() => {
                      setSelectedShiftId((prev) => (prev === s.slotId ? null : s.slotId))
                      setSelectedRoomId(null)
                    }}
                  >
                    <rect
                      width={diagram.nodeW}
                      height={diagram.nodeH}
                      rx={12}
                      fill={active ? 'rgb(var(--canvas-elevated))' : 'rgb(var(--canvas))'}
                      stroke={
                        active ? 'rgb(var(--accent-primary))' : 'rgb(var(--hairline-strong))'
                      }
                      strokeWidth={active ? 2.2 : 1.25}
                    />
                    <text
                      x={14}
                      y={23}
                      fill="rgb(var(--ink-primary))"
                      fontSize="13"
                      fontWeight="700"
                      fontFamily="var(--font-sans)"
                    >
                      {`Ngày ${s.day} · Ca ${s.slotInDay}`}
                    </text>
                    <text
                      x={14}
                      y={41}
                      fill="rgb(var(--ink-secondary))"
                      fontSize="11.5"
                      fontWeight="500"
                      fontFamily="var(--font-sans)"
                    >
                      {`${s.students} thí sinh · ${s.roomCount} phòng`}
                    </text>
                  </g>
                )
              })}

              {/* Right Nodes: Rooms */}
              {diagram.roomList.map((r) => {
                const pos = diagram.roomCoords.get(r.roomId)
                if (!pos) return null
                const active = selectedRoomId === r.roomId
                const isOver = r.maxAssigned > r.capacity
                const isTight = !isOver && r.capacity > 0 && r.maxAssigned / r.capacity >= 0.85
                const remain = r.capacity - r.maxAssigned
                const accentFill = isOver
                  ? 'rgb(var(--accent-focal))'
                  : isTight
                    ? 'rgb(var(--accent-primary))'
                    : 'rgb(var(--accent-ok))'
                const barW = diagram.nodeW - 28
                const fillRatio = Math.min(1, Math.max(0.04, r.maxAssigned / Math.max(1, r.capacity)))

                return (
                  <g
                    key={`room-${r.roomId}`}
                    transform={`translate(${diagram.rightX}, ${pos.y})`}
                    className="cursor-pointer"
                    onClick={() => {
                      setSelectedRoomId((prev) => (prev === r.roomId ? null : r.roomId))
                      setSelectedShiftId(null)
                    }}
                  >
                    <rect
                      width={diagram.nodeW}
                      height={diagram.nodeH}
                      rx={12}
                      fill={active ? 'rgb(var(--canvas-elevated))' : 'rgb(var(--canvas))'}
                      stroke={
                        active
                          ? 'rgb(var(--accent-primary))'
                          : isOver
                            ? 'rgb(var(--accent-focal))'
                            : 'rgb(var(--hairline-strong))'
                      }
                      strokeWidth={active || isOver ? 2.2 : 1.25}
                    />
                    <text
                      x={14}
                      y={21}
                      fill="rgb(var(--ink-primary))"
                      fontSize="13"
                      fontWeight="700"
                      fontFamily="var(--font-sans)"
                    >
                      {r.roomName}
                    </text>
                    <text
                      x={diagram.nodeW - 14}
                      y={21}
                      textAnchor="end"
                      fill={isOver ? 'rgb(var(--accent-focal))' : 'rgb(var(--ink-secondary))'}
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="var(--font-sans)"
                    >
                      {`${r.maxAssigned}/${r.capacity}`}
                    </text>
                    {/* Mini fill track inside room box */}
                    <rect
                      x={14}
                      y={31}
                      width={barW}
                      height={5}
                      rx={2.5}
                      fill="rgb(var(--hairline))"
                    />
                    <rect
                      x={14}
                      y={31}
                      width={barW * fillRatio}
                      height={5}
                      rx={2.5}
                      fill={accentFill}
                    />
                    <text
                      x={14}
                      y={48}
                      fill={isOver ? 'rgb(var(--accent-focal))' : 'rgb(var(--ink-muted))'}
                      fontSize="10.5"
                      fontWeight="500"
                      fontFamily="var(--font-sans)"
                    >
                      {remain < 0
                        ? `Thiếu ${Math.abs(remain)} ghế`
                        : `Còn ${remain} ghế trống cao điểm`}
                    </text>
                  </g>
                )
              })}
            </svg>
          </div>

          {/* Detail list when a Shift or Room is selected */}
          {activeDetails && activeDetails.length > 0 && (
            <div className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline bg-canvas/80">
              {activeDetails.map((d, idx) => {
                const remain = d.room_capacity - d.assigned_students
                return (
                  <div
                    key={`${d.slot_id}-${d.room_id}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-ink-primary">
                        Ngày {d.day} · Ca {d.slot_in_day}{' '}
                        <span className="text-ink-muted">→</span> {d.room_name}
                      </p>
                      <p className="text-[11px] text-ink-secondary">
                        Các môn thi: <span className="font-mono">{d.exam_codes.join(', ')}</span>
                      </p>
                    </div>
                    <p
                      className={`font-semibold tabular-nums ${
                        remain < 0 ? 'text-accent-focal' : 'text-ink-primary'
                      }`}
                    >
                      {d.assigned_students}/{d.room_capacity} chỗ ·{' '}
                      {remain >= 0 ? `Còn ${remain} ghế` : `Thiếu ${Math.abs(remain)} ghế`}
                    </p>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Clean Expandable Capacity Summary per Shift */}
      {bottlenecks.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold text-ink-secondary">
            Tóm tắt mức độ đầy ghế theo từng ca thi (bấm để xem môn thi)
          </h4>
          <div className="studio-glass divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-canvas-soft/75">
            {bottlenecks.map((item) => {
              const cap = totalCapacity > 0 ? totalCapacity : Math.max(1, item.max_flow_value)
              const ratio = Math.min(1, Math.max(0, item.total_demand / cap))
              const pct = Math.round((item.total_demand / cap) * 100)
              const expanded = expandedSlotId === item.slot_id
              const barColor =
                item.status === 'deficit'
                  ? 'bg-accent-focal'
                  : item.status === 'tight'
                    ? 'bg-accent-primary'
                    : 'bg-accent-ok'

              return (
                <div key={item.slot_id}>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedSlotId((prev) => (prev === item.slot_id ? null : item.slot_id))
                    }
                    className="flex w-full flex-wrap items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-canvas-elevated/40"
                  >
                    <span className="w-32 shrink-0 text-xs font-semibold text-ink-primary">
                      Ngày {item.day} · Ca {item.slot_in_day}
                    </span>
                    <div className="h-2.5 min-w-[140px] flex-1 overflow-hidden rounded-full bg-hairline">
                      <div
                        className={`h-full origin-left rounded-full transition-transform duration-300 ${barColor}`}
                        style={{ transform: `scaleX(${ratio})` }}
                      />
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-xs font-medium tabular-nums text-ink-secondary">
                      <span>
                        {item.total_demand}/{cap} ghế ({pct}%)
                      </span>
                      {expanded ? (
                        <ChevronUp
                          className="h-3.5 w-3.5 text-ink-muted"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronDown
                          className="h-3.5 w-3.5 text-ink-muted"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </button>

                  {expanded && (
                    <div className="grid gap-3 border-t border-hairline bg-canvas/60 px-5 py-3.5 text-xs sm:grid-cols-3">
                      <div>
                        <p className="text-ink-muted">Các môn thi trong ca</p>
                        <p className="mt-1 font-mono text-ink-primary">
                          {item.contending_exams.length > 0 ? item.contending_exams.join(', ') : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-ink-muted">Phòng đang dùng hết chỗ</p>
                        <p className="mt-1 font-mono text-ink-primary">
                          {item.saturated_rooms.length > 0
                            ? item.saturated_rooms.join(', ')
                            : 'Chưa có phòng nào đầy'}
                        </p>
                      </div>
                      <div>
                        <p className="text-ink-muted">Kết luận chỗ ngồi</p>
                        <p
                          className={`mt-1 font-semibold ${
                            item.seat_deficit > 0 ? 'text-accent-focal' : 'text-accent-ok'
                          }`}
                        >
                          {item.seat_deficit > 0
                            ? `Đang thiếu ${item.seat_deficit} ghế`
                            : 'Đủ chỗ cho toàn bộ thí sinh'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
