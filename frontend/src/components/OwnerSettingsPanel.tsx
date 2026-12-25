import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileBadge2,
  FileText,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react'
import {
  fetchProofFileBlobUrl,
  fetchProofQueue,
  reviewProofRequest,
  revokeVerifiedTeacherApi,
} from '../api/client'
import type { ProofListItem, ProofStatus, VerifiedTeacherItem } from '../types/api'

type QueueFilter = 'pending' | 'approved' | 'rejected' | 'all'

interface Props {
  onPendingCountChange?: (count: number) => void
  onOpenProofSubmit: () => void
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function statusMeta(status: ProofStatus) {
  if (status === 'approved') {
    return {
      label: 'Đã duyệt',
      className: 'border-accent-ok/40 bg-accent-ok/10 text-accent-ok',
      icon: CheckCircle2,
    }
  }
  if (status === 'rejected') {
    return {
      label: 'Đã từ chối',
      className: 'border-accent-focal/40 bg-accent-focal/10 text-accent-focal',
      icon: XCircle,
    }
  }
  return {
    label: 'Chờ duyệt',
    className: 'border-accent-primary/40 bg-accent-primary/10 text-accent-primary',
    icon: Clock,
  }
}

function sourceLabel(source: VerifiedTeacherItem['source']): string {
  if (source === 'google') return 'Đăng nhập Google'
  if (source === 'otp_email') return 'Email OTP'
  return 'Duyệt minh chứng'
}

export function OwnerSettingsPanel({ onPendingCountChange, onOpenProofSubmit }: Props) {
  const [requests, setRequests] = useState<ProofListItem[]>([])
  const [verified, setVerified] = useState<VerifiedTeacherItem[]>([])
  const [filter, setFilter] = useState<QueueFilter>('pending')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [preview, setPreview] = useState<{
    item: ProofListItem
    objectUrl: string
    mime: string
  } | null>(null)
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null)
  const previewUrlRef = useRef<string | null>(null)

  const closePreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreview(null)
  }, [])

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = null
      }
    }
  }, [])

  const onPendingCountRef = useRef(onPendingCountChange)
  onPendingCountRef.current = onPendingCountChange

  const loadQueue = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchProofQueue()
      setRequests(data.requests)
      setVerified(data.verified_teachers)
      onPendingCountRef.current?.(data.pending_count)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách hồ sơ xác minh.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadQueue()
  }, [loadQueue])

  const handleOpenPreview = async (item: ProofListItem) => {
    setPreviewLoadingId(item.request_id)
    setError(null)
    try {
      const { url, mime } = await fetchProofFileBlobUrl(item.request_id)
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
      }
      previewUrlRef.current = url
      setPreview({ item, objectUrl: url, mime })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không mở được tệp minh chứng.')
    } finally {
      setPreviewLoadingId(null)
    }
  }

  const handleReview = async (item: ProofListItem, action: 'approve' | 'reject') => {
    setBusyId(item.request_id)
    setError(null)
    setNotice(null)
    try {
      const res = await reviewProofRequest(item.request_id, action)
      setNotice(
        res.status === 'approved'
          ? `Đã phê duyệt quyền Giáo viên cho ${res.full_name}.`
          : `Đã từ chối hồ sơ của ${res.full_name}.`,
      )
      await loadQueue()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái hồ sơ.')
    } finally {
      setBusyId(null)
    }
  }

  const handleRevoke = async (teacher: VerifiedTeacherItem) => {
    setBusyId(teacher.id)
    setError(null)
    setNotice(null)
    try {
      await revokeVerifiedTeacherApi(teacher.id)
      setNotice(`Đã thu hồi quyền Giáo viên của ${teacher.full_name}.`)
      await loadQueue()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thu hồi quyền.')
    } finally {
      setBusyId(null)
    }
  }

  const pendingCount = requests.filter((r) => r.status === 'pending').length
  const approvedCount = requests.filter((r) => r.status === 'approved').length
  const rejectedCount = requests.filter((r) => r.status === 'rejected').length
  const visibleRequests =
    filter === 'all' ? requests : requests.filter((r) => r.status === filter)

  const activeTeachers = verified.filter((t) => t.active)

  return (
    <div className="space-y-6">
      {/* Header & Honest Demo Notice */}
      <section className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/80 p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-bold text-ink-primary sm:text-2xl">
              Cài đặt &amp; Duyệt hồ sơ Giáo viên
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary">
              Nơi tập trung tất cả ảnh thẻ giảng viên và giấy tờ minh chứng gửi lên để bạn xem trực
              tiếp, duyệt cấp quyền hoặc thu hồi khi cần.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenProofSubmit}
              className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas px-4 text-xs font-semibold text-ink-primary hover:border-accent-primary"
            >
              <Upload className="h-3.5 w-3.5 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
              <span>Gửi thử 1 hồ sơ</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadQueue()}
              className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span>Làm mới</span>
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-accent-primary/35 bg-accent-primary/10 px-4 py-3 text-xs leading-relaxed text-ink-primary">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
          <span>
            <strong>Chế độ Demo</strong> — Mục Cài đặt đang mở tự do để bạn trải nghiệm trọn vẹn quy
            trình tiếp nhận, xem tệp minh chứng và duyệt quyền. Khi triển khai chính thức, dữ liệu
            sẽ được khóa riêng cho tài khoản chủ sở hữu và lưu lâu dài trên cơ sở dữ liệu.
          </span>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setFilter('pending')}
            className={`studio-tile rounded-xl border p-4 text-left transition-colors ${
              filter === 'pending'
                ? 'border-accent-primary bg-accent-primary/10'
                : 'border-hairline bg-canvas/70 hover:border-hairline-strong'
            }`}
          >
            <p className="text-xs font-medium text-ink-secondary">Hồ sơ chờ duyệt</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-primary">
              {pendingCount}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setFilter('approved')}
            className={`studio-tile rounded-xl border p-4 text-left transition-colors ${
              filter === 'approved'
                ? 'border-accent-ok bg-accent-ok/10'
                : 'border-hairline bg-canvas/70 hover:border-hairline-strong'
            }`}
          >
            <p className="text-xs font-medium text-ink-secondary">Đã phê duyệt</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-primary">
              {approvedCount}
            </p>
          </button>
          <div className="rounded-xl border border-hairline bg-canvas/70 p-4">
            <p className="text-xs font-medium text-ink-secondary">Giáo viên đang hoạt động</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-primary">
              {activeTeachers.length}
            </p>
          </div>
        </div>
      </section>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-accent-ok/40 bg-accent-ok/10 px-4 py-3 text-xs font-medium text-accent-ok">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-accent-focal/40 bg-accent-focal/10 px-4 py-3 text-xs font-medium text-accent-focal"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Proof Requests Queue */}
      <section className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/80 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink-primary">
            <ShieldAlert className="h-4.5 w-4.5 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
            <span>Hồ sơ minh chứng</span>
          </h2>
          <div
            role="tablist"
            aria-label="Lọc trạng thái hồ sơ"
            className="inline-flex flex-wrap items-center gap-1 rounded-full border border-hairline bg-canvas/80 p-1"
          >
            {[
              { key: 'pending' as const, label: `Chờ duyệt (${pendingCount})` },
              { key: 'approved' as const, label: `Đã duyệt (${approvedCount})` },
              { key: 'rejected' as const, label: `Đã từ chối (${rejectedCount})` },
              { key: 'all' as const, label: `Tất cả (${requests.length})` },
            ].map((item) => {
              const active = filter === item.key
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(item.key)}
                  className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-ink-primary text-canvas'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-sm text-ink-secondary">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" strokeWidth={1.8} aria-hidden="true" />
            Đang tải danh sách hồ sơ...
          </div>
        ) : visibleRequests.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-hairline-strong bg-canvas/60 px-6 py-10 text-center">
            <FileBadge2 className="h-7 w-7 text-ink-muted" strokeWidth={1.6} aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink-primary">
                {requests.length === 0
                  ? 'Chưa có hồ sơ minh chứng nào được gửi'
                  : 'Không có hồ sơ trong mục lọc này'}
              </p>
              <p className="text-xs text-ink-secondary">
                {requests.length === 0
                  ? 'Thử gửi một ảnh thẻ hoặc PDF mẫu từ Cổng Giáo viên để thấy hồ sơ xuất hiện ngay tại đây.'
                  : 'Chuyển sang tab Tất cả để xem các hồ sơ đã xử lý trước đó.'}
              </p>
            </div>
            {requests.length === 0 && (
              <button
                type="button"
                onClick={onOpenProofSubmit}
                className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90"
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                <span>Mở trang gửi minh chứng</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {visibleRequests.map((item) => {
              const badge = statusMeta(item.status)
              const BadgeIcon = badge.icon
              const isBusy = busyId === item.request_id
              return (
                <article
                  key={item.request_id}
                  className="flex flex-col gap-4 rounded-xl border border-hairline bg-canvas/75 p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-accent-primary">
                        {item.request_id}
                      </span>
                      <span className="text-sm font-semibold text-ink-primary">
                        {item.full_name}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                      >
                        <BadgeIcon className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span>{badge.label}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
                      <span className="font-mono">{item.email}</span>
                      <span>{item.department}</span>
                      <span className="inline-flex items-center gap-1">
                        {item.proof_kind === 'id_card' ? (
                          <FileBadge2 className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.7} aria-hidden="true" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.7} aria-hidden="true" />
                        )}
                        <span>
                          {item.proof_kind === 'id_card' ? 'Thẻ giảng viên' : 'Minh chứng khác'}
                        </span>
                      </span>
                    </div>

                    <p className="text-[11px] text-ink-muted">
                      Tệp: <span className="font-medium text-ink-secondary">{item.original_filename}</span>{' '}
                      ({formatBytes(item.size_bytes)}) · Gửi lúc {formatDateTime(item.created_at)}
                    </p>

                    {item.note && (
                      <p className="text-xs italic text-ink-secondary">“{item.note}”</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={previewLoadingId === item.request_id}
                      onClick={() => void handleOpenPreview(item)}
                      className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline-strong bg-canvas-soft px-3 text-xs font-semibold text-ink-primary hover:border-accent-primary disabled:opacity-50"
                    >
                      {previewLoadingId === item.request_id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.8} aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
                      )}
                      <span>Xem tệp</span>
                    </button>

                    {item.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReview(item, 'approve')}
                        className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent-ok px-3.5 text-xs font-semibold text-canvas hover:opacity-90 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                        <span>Duyệt</span>
                      </button>
                    )}

                    {item.status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReview(item, 'reject')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-accent-focal/40 bg-accent-focal/10 px-3 text-xs font-semibold text-accent-focal hover:bg-accent-focal/20 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                        <span>Từ chối</span>
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {/* Verified Teachers Directory */}
      <section className="studio-glass rounded-2xl border border-hairline bg-canvas-soft/80 p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink-primary">
            <UserCheck className="h-4.5 w-4.5 text-accent-ok" strokeWidth={1.8} aria-hidden="true" />
            <span>Giáo viên đã được cấp quyền ({activeTeachers.length})</span>
          </h2>
        </div>

        {verified.length === 0 ? (
          <p className="text-xs text-ink-secondary">
            Danh sách sẽ tự động cập nhật khi có tài khoản đăng nhập Google hoặc được duyệt từ hồ
            sơ minh chứng ở trên.
          </p>
        ) : (
          <div className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline bg-canvas/70">
            {verified.map((teacher) => (
              <div
                key={teacher.id}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldCheck
                      className={`h-4 w-4 shrink-0 ${teacher.active ? 'text-accent-ok' : 'text-ink-muted'}`}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-semibold text-ink-primary">
                      {teacher.full_name}
                    </span>
                    <span className="text-xs text-ink-muted">{sourceLabel(teacher.source)}</span>
                    {!teacher.active && (
                      <span className="rounded-full border border-hairline-strong px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                        Đã thu hồi
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-secondary">
                    <span className="font-mono">{teacher.email}</span> · {teacher.department} ·
                    Cấp lúc {formatDateTime(teacher.approved_at)}
                  </p>
                </div>

                {teacher.active && (
                  <button
                    type="button"
                    disabled={busyId === teacher.id}
                    onClick={() => void handleRevoke(teacher)}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-hairline-strong px-3 text-xs font-medium text-accent-focal hover:border-accent-focal/50 hover:bg-accent-focal/10 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    <span>Thu hồi quyền</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Proof File Preview Modal */}
      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="proof-preview-title"
          onClick={closePreview}
        >
          <div
            className="studio-glass flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-hairline-strong bg-canvas-soft shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-hairline px-5 py-3.5">
              <div className="min-w-0">
                <h3
                  id="proof-preview-title"
                  className="truncate text-sm font-bold text-ink-primary"
                >
                  {preview.item.original_filename}
                </h3>
                <p className="text-xs text-ink-secondary">
                  {preview.item.full_name} · {preview.item.email}
                </p>
              </div>
              <button
                type="button"
                onClick={closePreview}
                aria-label="Đóng xem tệp"
                className="inline-flex items-center gap-1 rounded-lg border border-hairline-strong bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                <span>Đóng</span>
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-black/30 p-4">
              {preview.mime.startsWith('image/') ? (
                <img
                  src={preview.objectUrl}
                  alt={`Minh chứng của ${preview.item.full_name}`}
                  className="mx-auto max-h-[70vh] rounded-lg object-contain"
                />
              ) : (
                <iframe
                  src={preview.objectUrl}
                  title={`Minh chứng PDF của ${preview.item.full_name}`}
                  className="h-[70vh] w-full rounded-lg bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
