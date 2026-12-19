import type {
  AdminAuthStatus,
  ConflictGraphPreview,
  FlowDiagramResponse,
  InvigilatorResponse,
  PersonalLookupResponse,
  PerturbationResponse,
  RescheduleMPPRequest,
  RoomAllocationResponse,
  RoomLayoutView,
  RoomsLayoutResponse,
  RunStatusResponse,
  ScheduleRequest,
  SeatOverrideKind,
} from '../types/api'

// Strictly in-memory Admin session Bearer token (never persisted to localStorage/sessionStorage)
let adminBearerToken: string | null = null

export function setAdminToken(token: string | null): void {
  adminBearerToken = token
}

export function getAdminToken(): string | null {
  return adminBearerToken
}

function authHeaders(extra?: HeadersInit): HeadersInit {
  const headers = new Headers(extra)
  if (adminBearerToken) {
    headers.set('Authorization', `Bearer ${adminBearerToken}`)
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

// Public read-only endpoints
export function getPublicActiveRun(): Promise<RunStatusResponse> {
  return requestJson<RunStatusResponse>('/api/v1/public/active-run')
}

export function getRun(runId: string): Promise<RunStatusResponse> {
  return requestJson<RunStatusResponse>(`/api/v1/runs/${encodeURIComponent(runId)}`)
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

export function getRoomsLayout(runId: string, slotId?: number | null): Promise<RoomsLayoutResponse> {
  const q = slotId !== undefined && slotId !== null ? `?slot_id=${encodeURIComponent(String(slotId))}` : ''
  return requestJson<RoomsLayoutResponse>(`/api/v1/runs/${encodeURIComponent(runId)}/rooms-layout${q}`)
}

export function getFlowDiagrams(runId: string): Promise<FlowDiagramResponse> {
  return requestJson<FlowDiagramResponse>(`/api/v1/runs/${encodeURIComponent(runId)}/flow-diagrams`)
}

export function lookupPersonal(runId: string, code: string): Promise<PersonalLookupResponse> {
  return requestJson<PersonalLookupResponse>(
    `/api/v1/runs/${encodeURIComponent(runId)}/lookup?code=${encodeURIComponent(code)}`,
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

// Hidden Admin OTP Auth endpoints
export function getAdminAuthStatus(): Promise<AdminAuthStatus> {
  return requestJson<AdminAuthStatus>('/api/v1/admin/auth/status')
}

export function requestAdminOtpEmail(gmailAccessToken?: string | null): Promise<{
  sent: boolean
  channel: 'gmail' | 'smtp'
  masked_email: string
  expires_in_sec: number
  cooldown_sec: number
}> {
  const headers = new Headers()
  if (gmailAccessToken) {
    headers.set('Authorization', `Bearer ${gmailAccessToken}`)
  }
  return requestJson('/api/v1/admin/auth/request-otp', {
    method: 'POST',
    headers,
  })
}

export function verifyAdminOtpCode(code: string): Promise<{
  token: string
  expires_in_sec: number
  admin_email_masked: string
}> {
  return requestJson('/api/v1/admin/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  })
}

export async function logoutAdminSession(): Promise<void> {
  try {
    await fetch('/api/v1/admin/auth/logout', {
      method: 'POST',
      headers: authHeaders(),
    })
  } finally {
    setAdminToken(null)
  }
}

// Admin-protected mutation endpoints
export function createDemoRun(preset: 'small' | 'vju', seed = 42): Promise<RunStatusResponse> {
  return requestJson<RunStatusResponse>(`/api/v1/runs/demo?preset=${preset}&seed=${seed}`, {
    method: 'POST',
    headers: authHeaders(),
  })
}

export function uploadDatasetFiles(params: {
  format: 'toronto' | 'itc2007' | 'csv' | 'xlsx'
  name: string
  numSlots: number
  slotsPerDay: number
  anonymize: boolean
  primaryFile: File
  secondaryFile?: File | null
}): Promise<RunStatusResponse> {
  const form = new FormData()
  form.append('format', params.format)
  form.append('name', params.name)
  form.append('num_slots', String(params.numSlots))
  form.append('slots_per_day', String(params.slotsPerDay))
  form.append('anonymize', String(params.anonymize))
  form.append('primary_file', params.primaryFile)
  if (params.secondaryFile) {
    form.append('secondary_file', params.secondaryFile)
  }
  return requestJson<RunStatusResponse>('/api/v1/runs/upload-files', {
    method: 'POST',
    headers: authHeaders(),
    body: form,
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
