import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react'
import {
  getAdminAuthStatus,
  requestAdminOtpEmail,
  setAdminToken,
  verifyAdminOtpCode,
} from '../api/client'
import { getCachedGmailToken, signInWithGoogleForGmail } from '../lib/gmailAuth'
import type { AdminAuthStatus } from '../types/api'

interface Props {
  open: boolean
  onClose: () => void
  onAuthenticated: (maskedEmail: string) => void
}

export function AdminOtpModal({ open, onClose, onAuthenticated }: Props) {
  const [status, setStatus] = useState<AdminAuthStatus | null>(null)
  const [gmailEmail, setGmailEmail] = useState<string | null>(null)
  const [gmailToken, setGmailToken] = useState<string | null>(() => getCachedGmailToken())
  const [otpSent, setOtpSent] = useState(false)
  const [channelUsed, setChannelUsed] = useState<'gmail' | 'smtp' | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setNotice(null)
    void getAdminAuthStatus()
      .then((data) => setStatus(data))
      .catch(() => setStatus(null))
  }, [open])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  if (!open) return null

  const handleConnectGmail = async () => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await signInWithGoogleForGmail()
      setGmailToken(res.accessToken)
      setGmailEmail(res.user.email ?? 'Google Account')
      setNotice('Đã kết nối Gmail. Bấm "Gửi mã OTP" để gửi mã 6 số tới email Quản trị viên cố định.')
    } catch {
      setError('Không kết nối được Gmail (cửa sổ đăng nhập đã đóng hoặc bị chặn popup).')
    } finally {
      setBusy(false)
    }
  }

  const handleSendOtp = async () => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await requestAdminOtpEmail(gmailToken)
      setOtpSent(true)
      setChannelUsed(res.channel)
      setCooldown(res.cooldown_sec)
      setNotice(
        `Đã gửi mã xác minh 6 số tới ${res.masked_email} qua ${
          res.channel === 'gmail' ? 'Gmail' : 'SMTP máy chủ'
        }. Mã có hiệu lực trong 5 phút.`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi mã OTP lúc này.')
    } finally {
      setBusy(false)
    }
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await verifyAdminOtpCode(code)
      setAdminToken(res.token)
      setCode('')
      setOtpSent(false)
      onAuthenticated(res.admin_email_masked)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mã OTP chưa hợp lệ.')
    } finally {
      setBusy(false)
    }
  }

  const canSendOtp = Boolean(gmailToken || status?.smtp_configured) && cooldown === 0 && !busy

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-otp-title"
    >
      <div className="studio-glass w-full max-w-md rounded-2xl border border-hairline-strong bg-canvas-soft p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2
              id="admin-otp-title"
              className="flex items-center gap-2 font-display text-lg font-bold text-ink-primary"
            >
              <ShieldCheck className="h-5 w-5 shrink-0 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
              <span>Xác minh Quản trị viên</span>
            </h2>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Chế độ Quản trị được ẩn khỏi học sinh và giáo viên. Hệ thống chỉ gửi mã OTP 6 số tới
              email cố định{' '}
              <span className="font-mono font-semibold text-ink-primary">
                {status?.configured_email_masked ?? 'ha***@gmail.com'}
              </span>
              .
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp xác minh"
            className="studio-tile inline-flex items-center justify-center rounded-lg border border-hairline bg-canvas p-1.5 text-ink-secondary transition-colors hover:text-ink-primary"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Step 1: Connect Gmail (if SMTP not set) & send real OTP */}
        <div className="space-y-3 border-t border-hairline pt-4">
          <p className="text-xs font-semibold text-ink-primary">
            Bước 1: Gửi mã xác minh qua Gmail hoặc SMTP
          </p>

          {!gmailToken ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConnectGmail()}
              className="flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-hairline-strong bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <svg viewBox="0 0 48 48" className="h-4 w-4 shrink-0" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>Đăng nhập với Google (cho phép gửi mã OTP)</span>
            </button>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-accent-ok">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>
                Đã sẵn sàng gửi qua Gmail:{' '}
                <span className="font-mono">{gmailEmail ?? 'Tài khoản Google'}</span>
              </span>
            </p>
          )}

          <button
            type="button"
            disabled={!canSendOtp}
            onClick={() => void handleSendOtp()}
            className="studio-tile inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Mail className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>
              {cooldown > 0
                ? `Gửi lại mã OTP sau ${cooldown}s`
                : otpSent
                  ? 'Gửi lại mã OTP mới'
                  : 'Gửi mã OTP tới email Quản trị viên'}
            </span>
          </button>

          {!gmailToken && status?.smtp_configured && (
            <p className="text-[11px] text-ink-muted">
              Máy chủ đã bật sẵn SMTP dự phòng — có thể gửi mã ngay không cần đăng nhập Google.
            </p>
          )}
        </div>

        {/* Step 2: Enter 6-digit OTP */}
        <form onSubmit={(e) => void handleVerify(e)} className="space-y-3 border-t border-hairline pt-4">
          <p className="text-xs font-semibold text-ink-primary">
            Bước 2: Nhập mã OTP 6 số nhận được trong hộp thư
          </p>
          <div className="flex items-center gap-2.5">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              aria-label="Mã OTP 6 số"
              className="h-10 flex-1 rounded-lg border border-hairline-strong bg-canvas px-3 text-center font-mono text-base font-semibold tracking-[0.28em] text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="studio-tile inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-accent-primary bg-accent-primary/15 px-4 text-xs font-semibold text-accent-primary hover:bg-accent-primary/25 disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <KeyRound className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{busy ? 'Đang kiểm tra...' : 'Mở khóa'}</span>
            </button>
          </div>
          {channelUsed && (
            <p className="text-[11px] text-ink-muted">
              Kênh gửi hiện tại: {channelUsed === 'gmail' ? 'Gmail' : 'SMTP máy chủ'}, phiên mở khóa
              tự khóa lại khi tải lại trang.
            </p>
          )}
        </form>

        {notice && (
          <div className="flex items-start gap-2 rounded-lg border border-accent-ok/40 bg-accent-ok/10 px-3 py-2 text-xs text-accent-ok">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-accent-focal/40 bg-accent-focal/10 px-3 py-2 text-xs text-accent-focal"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  )
}
