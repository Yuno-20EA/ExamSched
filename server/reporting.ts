import PDFDocument from 'pdfkit'
import * as XLSX from 'xlsx'
import type { RunRecord } from './runStore.js'

export function exportScheduleXlsx(record: RunRecord): Buffer {
  const wb = XLSX.utils.book_new()
  const assignment = record.coloring?.assignment ?? {}
  const slotsPerDay = record.instance.slots_per_day

  const schedRows: Array<Array<string | number>> = [
    ['Exam ID', 'Course Code', 'Course Name', 'Students', 'Duration (min)', 'Slot', 'Day'],
  ]
  for (const exam of record.instance.exams) {
    const slot = assignment[exam.exam_id]
    const day = slot !== undefined ? Math.floor(slot / slotsPerDay) + 1 : null
    schedRows.push([
      exam.exam_id,
      exam.course_code,
      exam.course_name,
      exam.student_ids.length,
      exam.duration_minutes,
      slot !== undefined ? slot + 1 : 'Unassigned',
      day !== null ? day : '-',
    ])
  }
  const wsSched = XLSX.utils.aoa_to_sheet(schedRows)
  XLSX.utils.book_append_sheet(wb, wsSched, 'Master_Schedule')

  const roomRows: Array<Array<string | number>> = [
    ['Slot', 'Exam ID', 'Room ID', 'Assigned Students'],
  ]
  if (record.roomAllocation) {
    for (const item of record.roomAllocation.allocations) {
      roomRows.push([item.slot_id + 1, item.exam_id, item.room_id, item.assigned_students])
    }
  }
  const wsRooms = XLSX.utils.aoa_to_sheet(roomRows)
  XLSX.utils.book_append_sheet(wb, wsRooms, 'Room_Allocations')

  const invRows: Array<Array<string | number>> = [
    ['Slot', 'Room ID', 'Exam ID', 'Invigilator ID'],
  ]
  if (record.invigilators) {
    for (const duty of record.invigilators.assignments) {
      invRows.push([duty.slot_id + 1, duty.room_id, duty.exam_id, duty.invigilator_id])
    }
  }
  const wsInv = XLSX.utils.aoa_to_sheet(invRows)
  XLSX.utils.book_append_sheet(wb, wsInv, 'Invigilators')

  const arrBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer
  return Buffer.from(arrBuf)
}

export function exportSchedulePdf(record: RunRecord, studentId?: string | null): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 })
    const chunks: Buffer[] = []
    doc.on('data', (chunk: Buffer) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const title = studentId
      ? `ExamSched Personal Exam Card — ${studentId}`
      : `ExamSched Master Schedule — ${record.instance.name}`

    doc.fontSize(16).font('Helvetica-Bold').text(title, { align: 'left' })
    doc.moveDown(0.4)
    doc
      .fontSize(9)
      .font('Helvetica')
      .fillColor('#555555')
      .text(
        `Run ID: ${record.runId} | Exams: ${record.graph.numVertices} | Students: ${record.graph.totalStudents}`,
      )
    doc.moveDown(1)

    const assignment = record.coloring?.assignment ?? {}
    const roomsByExamSlot = new Map<string, string[]>()
    if (record.roomAllocation) {
      for (const alloc of record.roomAllocation.allocations) {
        const key = `${alloc.exam_id}\0${alloc.slot_id}`
        let list = roomsByExamSlot.get(key)
        if (!list) {
          list = []
          roomsByExamSlot.set(key, list)
        }
        list.push(`${alloc.room_id} (${alloc.assigned_students})`)
      }
    }

    const colX = [40, 120, 210, 270, 330]
    const drawRow = (cols: string[], header = false) => {
      const y = doc.y
      if (y > 760) {
        doc.addPage()
      }
      const rowY = doc.y
      if (header) {
        doc.rect(40, rowY - 3, 515, 18).fill('#171717')
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8)
      } else {
        doc.fillColor('#171717').font('Helvetica').fontSize(8)
      }
      cols.forEach((text, i) => {
        doc.text(text, colX[i] + 4, rowY + 1, { width: (colX[i + 1] ?? 555) - colX[i] - 8, ellipsis: true })
      })
      doc.y = rowY + 18
      if (!header) {
        doc
          .moveTo(40, doc.y - 2)
          .lineTo(555, doc.y - 2)
          .strokeColor('#e5e5e5')
          .lineWidth(0.5)
          .stroke()
      }
    }

    drawRow(['Exam ID', 'Course', 'Slot', 'Day', 'Rooms'], true)

    const slotsPerDay = record.instance.slots_per_day
    let count = 0
    for (const exam of record.instance.exams) {
      if (studentId && !exam.student_ids.includes(studentId)) continue
      const slot = assignment[exam.exam_id]
      const slotStr = slot !== undefined ? `Ca ${slot + 1}` : 'N/A'
      const dayStr = slot !== undefined ? `Day ${Math.floor(slot / slotsPerDay) + 1}` : '-'
      const roomList =
        slot !== undefined ? (roomsByExamSlot.get(`${exam.exam_id}\0${slot}`) ?? []).join(', ') : ''
      drawRow([exam.exam_id, exam.course_code, slotStr, dayStr, roomList || 'Pending'])
      count++
      if (count >= 120) {
        drawRow(['...', 'Truncated (>120 rows)', '', '', ''])
        break
      }
    }

    doc.end()
  })
}
