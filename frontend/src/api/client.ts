import type {
  ConflictGraphPreview,
  InvigilatorResponse,
  PersonalLookupResponse,
  PerturbationResponse,
  RescheduleMPPRequest,
  RoomAllocationResponse,
  RunStatusResponse,
  ScheduleRequest,
} from '../types/api'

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
      // Fallback to status string when response body is non-JSON.
    }
    throw new Error(detail)
  }
  return (await res.json()) as T
}

export function createDemoRun(preset: 'small' | 'vju', seed = 42): Promise<RunStatusResponse> {
  return requestJson<RunStatusResponse>(`/api/v1/runs/demo?preset=${preset}&seed=${seed}`, {
    method: 'POST',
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
    body: form,
  })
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
  )
}

export function scheduleRun(runId: string, req: ScheduleRequest): Promise<RunStatusResponse> {
  return requestJson<RunStatusResponse>(`/api/v1/runs/${encodeURIComponent(runId)}/schedule`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    },
  )
}

export function allocateRooms(runId: string): Promise<RoomAllocationResponse> {
  return requestJson<RoomAllocationResponse>(`/api/v1/runs/${encodeURIComponent(runId)}/rooms`, {
    method: 'POST',
  })
}

export function assignInvigilators(runId: string): Promise<InvigilatorResponse> {
  return requestJson<InvigilatorResponse>(
    `/api/v1/runs/${encodeURIComponent(runId)}/invigilators`,
    { method: 'POST' },
  )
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
