import type { Exam, Invigilator, ProblemInstance, Room, StudentSpecialNeed } from './models.js'

function makeRng(seed: number): () => number {
  let a = (seed >>> 0) || 42
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function sampleRange(rand: () => number, pool: number[], count: number): number[] {
  const arr = [...pool]
  const k = Math.min(count, arr.length)
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rand() * (arr.length - i))
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr.slice(0, k)
}

export function generateRandomInstance(options: {
  numExams: number
  numStudents: number
  examsPerStudent?: number
  numRooms?: number
  roomCapacity?: number
  numSlots?: number
  seed?: number
}): ProblemInstance {
  const numExams = options.numExams
  const numStudents = options.numStudents
  const examsPerStudent = options.examsPerStudent ?? 4
  const numRooms = options.numRooms ?? 10
  const roomCapacity = options.roomCapacity ?? 60
  const numSlots = options.numSlots ?? 24
  const seed = options.seed ?? 42

  const rand = makeRng(seed)
  const examStudents: string[][] = Array.from({ length: numExams }, () => [])
  const pool = Array.from({ length: numExams }, (_, i) => i)
  const k = Math.min(examsPerStudent, numExams)

  for (let sIdx = 0; sIdx < numStudents; sIdx++) {
    const sid = `S${String(sIdx).padStart(6, '0')}`
    for (const eIdx of sampleRange(rand, pool, k)) {
      examStudents[eIdx].push(sid)
    }
  }

  const durations = [60, 90, 120]
  const lecMod = Math.max(1, Math.floor(numExams / 3))
  const exams: Exam[] = Array.from({ length: numExams }, (_, i) => ({
    exam_id: `EX${String(i).padStart(4, '0')}`,
    course_code: `CS${100 + i}`,
    course_name: `Course ${i}`,
    duration_minutes: durations[Math.floor(rand() * durations.length)],
    student_ids: examStudents[i],
    fixed_slot: null,
    lecturer_ids: [`LEC${String(i % lecMod).padStart(3, '0')}`],
    requires_accessible_room: false,
    room_exclusive: false,
  }))

  const rooms: Room[] = Array.from({ length: numRooms }, (_, r) => ({
    room_id: `R${String(r).padStart(3, '0')}`,
    name: `Room ${String(r).padStart(3, '0')}`,
    capacity: roomCapacity,
    is_accessible: r === 0,
    building: `B${(r % 3) + 1}`,
  }))

  return {
    name: `rand_${numExams}e_${numStudents}s_seed${seed}`,
    exams,
    rooms,
    num_slots: numSlots,
    slots_per_day: 3,
    special_needs: [],
    invigilators: [],
    hard_constraints: [],
    seed,
  }
}

export function generateSmallDemo(seed = 42): ProblemInstance {
  const base = generateRandomInstance({
    numExams: 24,
    numStudents: 160,
    examsPerStudent: 4,
    numRooms: 6,
    roomCapacity: 60,
    numSlots: 12,
    seed,
  })
  const invigilators: Invigilator[] = Array.from({ length: 10 }, (_, i) => ({
    invigilator_id: `LEC_${String(i).padStart(2, '0')}`,
    name: `Lecturer ${String(i).padStart(2, '0')}`,
    unavailable_slots: new Set([i % 6]),
    taught_exam_ids: new Set([base.exams[i].exam_id]),
    min_shifts: 1,
    max_shifts: 8,
  }))
  return {
    ...base,
    special_needs: [
      {
        student_id: 'S000000',
        needs_separate_room: true,
        extra_time_ratio: 0.5,
        no_two_exams_same_day: true,
      },
    ],
    invigilators,
  }
}

export function generateVjuSynthetic(
  numExams = 450,
  numStudents = 12000,
  seed = 42,
): ProblemInstance {
  const rand = makeRng(seed)
  const numCohorts = 22
  const examsPerCohort = Math.max(1, Math.floor(numExams / numCohorts))
  const examStudents: string[][] = Array.from({ length: numExams }, () => [])

  for (let sIdx = 0; sIdx < numStudents; sIdx++) {
    const sid = `VJU_ANON_${String(sIdx).padStart(6, '0')}`
    const cohort = sIdx % numCohorts
    const cohortStart = cohort * examsPerCohort
    const cohortEnd = Math.min(numExams, cohortStart + examsPerCohort)
    const cohortPool: number[] = []
    for (let i = cohortStart; i < cohortEnd; i++) cohortPool.push(i)
    const chosen = sampleRange(rand, cohortPool, Math.min(4, cohortPool.length))
    const facultyBase = Math.floor(cohort / 4) * examsPerCohort
    const facultyExam = (facultyBase + Math.floor(rand() * Math.min(5, examsPerCohort))) % numExams
    if (!chosen.includes(facultyExam)) chosen.push(facultyExam)
    for (const eIdx of chosen) examStudents[eIdx].push(sid)
  }

  const numLecturers = 120
  const durations = [60, 90, 120]
  const exams: Exam[] = Array.from({ length: numExams }, (_, i) => ({
    exam_id: `VJU_EX${String(i).padStart(4, '0')}`,
    course_code: `VJU${1000 + i}`,
    course_name: `VJU Subject ${i}`,
    duration_minutes: durations[Math.floor(rand() * durations.length)],
    student_ids: examStudents[i],
    fixed_slot: i < 3 ? i : null,
    lecturer_ids: [`LEC_${String(i % numLecturers).padStart(3, '0')}`],
    requires_accessible_room: false,
    room_exclusive: false,
  }))

  const rooms: Room[] = Array.from({ length: 40 }, (_, r) => ({
    room_id: `VJU_R${String(r).padStart(2, '0')}`,
    name: `Hall ${r + 1}`,
    capacity: 50 + (r % 5) * 20,
    is_accessible: r < 6,
    building: `Building ${(r % 4) + 1}`,
  }))

  const specialNeeds: StudentSpecialNeed[] = []
  for (let s = 0; s < Math.min(numStudents, 600); s += 20) {
    specialNeeds.push({
      student_id: `VJU_ANON_${String(s).padStart(6, '0')}`,
      needs_separate_room: s % 3 === 0,
      extra_time_ratio: s % 2 === 0 ? 0.5 : 0.0,
      no_two_exams_same_day: s % 5 === 0,
    })
  }

  const invigilators: Invigilator[] = Array.from({ length: numLecturers }, (_, lIdx) => {
    const taught = new Set<string>()
    for (let e = lIdx; e < numExams; e += numLecturers) {
      taught.add(`VJU_EX${String(e).padStart(4, '0')}`)
    }
    return {
      invigilator_id: `LEC_${String(lIdx).padStart(3, '0')}`,
      name: `Lecturer ${String(lIdx).padStart(3, '0')}`,
      unavailable_slots: new Set([(lIdx * 3) % 24]),
      taught_exam_ids: taught,
      min_shifts: 2,
      max_shifts: 12,
    }
  })

  return {
    name: `vju_synthetic_${numExams}e_${numStudents}s`,
    exams,
    rooms,
    num_slots: 28,
    slots_per_day: 3,
    special_needs: specialNeeds,
    invigilators,
    hard_constraints: [],
    seed,
  }
}
