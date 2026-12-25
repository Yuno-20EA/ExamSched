import type {
  AutoAllocateResponse,
  ConflictGraphPreview,
  FlowDiagramResponse,
  InvigilatorResponse,
  PersonalLookupResponse,
  PerturbationResponse,
  ProofKind,
  ProofStatusResponse,
  ProofSubmissionResponse,
  RescheduleMPPRequest,
  RoomAllocationResponse,
  RoomLayoutView,
  RoomsLayoutResponse,
  RunStatusResponse,
  ScheduleRequest,
  SeatOverrideKind,
  TeacherAuthMethod,
  TeacherAuthStatus,
  TeacherProofQueueResponse,
} from '../types/api'

// Strictly in-memory Teacher session Bearer token (never persisted to localStorage/sessionStorage)
let teacherBearerToken: string | null = null

export function setTeacherToken(token: string | null): void {
  teacherBearerToken = token
}

export function getTeacherToken(): string | null {
  return teacherBearerToken
}

function authHeaders(extra?: HeadersInit): HeadersInit {
  const headers = new Headers(extra)
  if (teacherBearerToken) {
    headers.set('Authorization', `Bearer ${teacherBearerToken}`)
  }
  return headers
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const body = (await res.json()) as { detail?: unknown }
      if (typeof body.detail === 'string') {
        detail = body.detail
      } else if (Array.isArray(body.detail)) {
        detail = body.detail
          .map((item) =>
            typeof item === 'object' && item !== null && 'msg' in item
              ? String((item as { msg: unknown }).msg)
              : JSON.stringify(item),
          )
          .join('; ')
      }
    } catch {
      // Keep HTTP status fallback when response is non-JSON.
    }
    throw new Error(detail)
  }
  return (await res.json()) as T
}

// Public Student-safe endpoints
export function getPublicActiveRun(): Promise<RunStatusResponse> {
  return requestJson<RunStatusResponse>('/api/v1/public/active-run', {
    headers: authHeaders(),
  })
}

export function getRun(runId: string): Promise<RunStatusResponse> {
  return requestJson<RunStatusResponse>(`/api/v1/runs/${encodeURIComponent(runId)}`, {
    headers: authHeaders(),
  })
}

export function getConflictGraph(
  runId: string,
  minWeight = 1,
  maxNodes = 48,
): Promise<ConflictGraphPreview> {
  return requestJson<ConflictGraphPreview>(
    `/api/v1/runs/${encodeURIComponent(runId)}/graph?max_nodes=${maxNodes}&min_weight=${minWeight}`,
    { headers: authHeaders() },
  )
}

export function getRoomsLayout(
  runId: string,
  slotId?: number | null,
  studentCode?: string | null,
): Promise<RoomsLayoutResponse> {
  const params = new URLSearchParams()
  if (slotId !== undefined && slotId !== null) params.set('slot_id', String(slotId))
  if (studentCode && studentCode.trim()) params.set('student_code', studentCode.trim())
  const qs = params.toString() ? `?${params.toString()}` : ''
  return requestJson<RoomsLayoutResponse>(
    `/api/v1/runs/${encodeURIComponent(runId)}/rooms-layout${qs}`,
    { headers: authHeaders() },
  )
}

export function getFlowDiagrams(runId: string): Promise<FlowDiagramResponse> {
  return requestJson<FlowDiagramResponse>(
    `/api/v1/runs/${encodeURIComponent(runId)}/flow-diagrams`,
    { headers: authHeaders() },
  )
}

export function lookupPersonal(runId: string, code: string): Promise<PersonalLookupResponse> {
  return requestJson<PersonalLookupResponse>(
    `/api/v1/runs/${encodeURIComponent(runId)}/lookup?code=${encodeURIComponent(code)}`,
    { headers: authHeaders() },
  )
}

export function getExportUrl(runId: string, format: 'xlsx' | 'pdf', studentId?: string): string {
  const base = `/api/v1/runs/${encodeURIComponent(runId)}/export?format=${format}`
  if (studentId && studentId.trim()) {
    return `${base}&student_id=${encodeURIComponent(studentId.trim())}`
  }
  return base
}

export async function downloadProtectedExport(
  runId: string,
  format: 'xlsx' | 'pdf',
): Promise<void> {
  const url = getExportUrl(runId, format)
  const res = await fetch(url, { headers: authHeaders() })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const body = (await res.json()) as { detail?: string }
      if (body.detail) detail = body.detail
    } catch {
      // ignore
    }
    throw new Error(detail)
  }
  const blob = await res.blob()
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = `examsched_${runId}.${format}`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(objectUrl)
}

// Teacher Verification & Auth endpoints (3 options)
export function getTeacherAuthStatus(): Promise<TeacherAuthStatus> {
  return requestJson<TeacherAuthStatus>('/api/v1/teacher/auth/status')
}

export function requestTeacherOtpEmail(
  email: string,
  gmailAccessToken?: string | null,
): Promise<{
  sent: boolean
  channel: 'gmail' | 'smtp'
  masked_email: string
  institutional_domain: boolean
  expires_in_sec: number
  cooldown_sec: number
}> {
  return requestJson('/api/v1/teacher/auth/request-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, gmail_token: gmailAccessToken ?? null }),
  })
}

export function verifyTeacherOtpCode(
  email: string,
  code: string,
): Promise<{
  token: string
  expires_in_sec: number
  email_masked: string
  display_name: string
  method: TeacherAuthMethod
}> {
  return requestJson('/api/v1/teacher/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code }),
  })
}

export function submitTeacherProofUpload(params: {
  fullName: string
  email: string
  department: string
  proofKind: ProofKind
  note: string
  file: File
  gmailAccessToken?: string | null
}): Promise<ProofSubmissionResponse> {
  const form = new FormData()
  form.append('full_name', params.fullName)
  form.append('email', params.email)
  form.append('department', params.department)
  form.append('proof_kind', params.proofKind)
  form.append('note', params.note)
  form.append('proof_file', params.file)
  if (params.gmailAccessToken) {
    form.append('gmail_token', params.gmailAccessToken)
  }
  return requestJson<ProofSubmissionResponse>('/api/v1/teacher/auth/submit-proof', {
    method: 'POST',
    body: form,
  })
}

export function checkTeacherProofStatus(
  requestId: string,
  trackingToken: string,
): Promise<ProofStatusResponse> {
  return requestJson<ProofStatusResponse>(
    `/api/v1/teacher/auth/proof-status?request_id=${encodeURIComponent(requestId)}&tracking_token=${encodeURIComponent(trackingToken)}`,
  )
}

export function enterDemoTeacherMode(): Promise<{
  token: string
  expires_in_sec: number
  email_masked: string
  display_name: string
  method: TeacherAuthMethod
}> {
  return requestJson('/api/v1/teacher/auth/demo-enter', {
    method: 'POST',
  })
}

export function enterGoogleTeacherSession(
  email: string,
  displayName?: string | null,
): Promise<{
  token: string
  expires_in_sec: number
  email_masked: string
  display_name: string
  method: TeacherAuthMethod
}> {
  return requestJson('/api/v1/teacher/auth/google-enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, display_name: displayName ?? '' }),
  })
}

export function fetchProofQueue(): Promise<TeacherProofQueueResponse> {
  return requestJson<TeacherProofQueueResponse>('/api/v1/teacher/proofs', {
    headers: authHeaders(),
  })
}

export function reviewProofRequest(
  requestId: string,
  action: 'approve' | 'reject',
): Promise<{ request_id: string; status: 'pending' | 'approved' | 'rejected'; full_name: string }> {
  return requestJson(`/api/v1/teacher/proofs/${encodeURIComponent(requestId)}/review`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ action }),
  })
}

export function revokeVerifiedTeacherApi(id: string): Promise<{ ok: boolean }> {
  return requestJson(`/api/v1/teacher/verified/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  })
}

export async function fetchProofFileBlobUrl(requestId: string): Promise<{ url: string; mime: string }> {
  const res = await fetch(`/api/v1/teacher/proofs/${encodeURIComponent(requestId)}/file`, {
    headers: authHeaders(),
  })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const body = (await res.json()) as { detail?: string }
      if (body.detail) detail = body.detail
    } catch {
      // ignore
    }
    throw new Error(detail)
  }
  const blob = await res.blob()
  return {
    url: URL.createObjectURL(blob),
    mime: res.headers.get('content-type') || blob.type || 'application/octet-stream',
  }
}

export async function logoutTeacherSession(): Promise<void> {
  try {
    await fetch('/api/v1/teacher/auth/logout', {
      method: 'POST',
      headers: authHeaders(),
    })
  } finally {
    setTeacherToken(null)
  }
}

// Teacher-protected endpoints
export function autoAllocateFromFile(params: {
  format: 'simple' | 'toronto' | 'itc2007' | 'json' | 'auto'
  name: string
  roomCount: number
  roomCapacity: number
  slotsPerDay: number
  maxDays: number
  anonymize: boolean
  publish: boolean
  augmentRooms?: boolean
  primaryFile: File
  secondaryFile?: File | null
}): Promise<AutoAllocateResponse> {
  const form = new FormData()
  form.append('format', params.format)
  form.append('name', params.name)
  form.append('room_count', String(params.roomCount))
  form.append('room_capacity', String(params.roomCapacity))
  form.append('slots_per_day', String(params.slotsPerDay))
  form.append('max_days', String(params.maxDays))
  form.append('anonymize', String(params.anonymize))
  form.append('publish', String(params.publish))
  if (params.augmentRooms) {
    form.append('augment_rooms', 'true')
  }
  form.append('primary_file', params.primaryFile)
  if (params.secondaryFile) {
    form.append('secondary_file', params.secondaryFile)
  }
  return requestJson<AutoAllocateResponse>('/api/v1/runs/auto-allocate', {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  })
}

export function publishRunToStudents(
  runId: string,
): Promise<{ ok: boolean; run_id: string; dataset_name: string }> {
  return requestJson(`/api/v1/runs/${encodeURIComponent(runId)}/publish`, {
    method: 'POST',
    headers: authHeaders(),
  })
}

export function createDemoRun(preset: 'small' | 'vju', seed = 42): Promise<RunStatusResponse> {
  return requestJson<RunStatusResponse>(`/api/v1/runs/demo?preset=${preset}&seed=${seed}`, {
    method: 'POST',
    headers: authHeaders(),
  })
}

export function scheduleRun(runId: string, req: ScheduleRequest): Promise<RunStatusResponse> {
  return requestJson<RunStatusResponse>(`/api/v1/runs/${encodeURIComponent(runId)}/schedule`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  })
}

export function rescheduleMpp(
  runId: string,
  req: RescheduleMPPRequest,
): Promise<PerturbationResponse> {
  return requestJson<PerturbationResponse>(
    `/api/v1/runs/${encodeURIComponent(runId)}/reschedule-mpp`,
    {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(req),
    },
  )
}

export function allocateRooms(runId: string): Promise<RoomAllocationResponse> {
  return requestJson<RoomAllocationResponse>(`/api/v1/runs/${encodeURIComponent(runId)}/rooms`, {
    method: 'POST',
    headers: authHeaders(),
  })
}

export function assignInvigilators(runId: string): Promise<InvigilatorResponse> {
  return requestJson<InvigilatorResponse>(
    `/api/v1/runs/${encodeURIComponent(runId)}/invigilators`,
    {
      method: 'POST',
      headers: authHeaders(),
    },
  )
}

export function updateRoomLayout(
  runId: string,
  roomId: string,
  payload: {
    rows: number
    cols: number
    seats_per_desk: number
    aisle_after_cols: number[]
    seat_overrides: Record<string, SeatOverrideKind>
  },
): Promise<RoomLayoutView> {
  return requestJson<RoomLayoutView>(
    `/api/v1/runs/${encodeURIComponent(runId)}/rooms-layout/${encodeURIComponent(roomId)}`,
    {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    },
  )
}
