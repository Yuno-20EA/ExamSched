import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileBadge2,
  FileText,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import {
  checkTeacherProofStatus,
  enterDemoTeacherMode,
  enterGoogleTeacherSession,
  getTeacherAuthStatus,
  requestTeacherOtpEmail,
  setTeacherToken,
  submitTeacherProofUpload,
  verifyTeacherOtpCode,
} from '../api/client'
import { getCachedGmailToken, signInWithGoogleAccount } from '../lib/gmailAuth'
import type {
  ProofKind,
  ProofSubmissionResponse,
  TeacherAuthStatus,
  TeacherSessionInfo,
} from '../types/api'

type AuthOptionTab = 'google' | 'id_card' | 'other_proof'

interface Props {
  open: boolean
  onClose: () => void
  onAuthenticated: (session: TeacherSessionInfo, options?: { openSettings?: boolean }) => void
}

export function TeacherAuthModal({ open, onClose, onAuthenticated }: Props) {
  const [tab, setTab] = useState<AuthOptionTab>('google')
  const [status, setStatus] = useState<TeacherAuthStatus | null>(null)
  const [gmailToken, setGmailToken] = useState<string | null>(() => getCachedGmailToken())

  // Optional Email OTP state (only shown when server SMTP is configured)
  const [showOtpForm, setShowOtpForm] = useState(false)
  const [email, setEmail] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [code, setCode] = useState('')

  // Proof upload state (id_card | other_proof)
  const [fullName, setFullName] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [department, setDepartment] = useState('')
  const [note, setNote] = useState('')
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [submittedProof, setSubmittedProof] = useState<ProofSubmissionResponse | null>(null)
  const [proofStatusLabel, setProofStatusLabel] = useState<'pending' | 'approved' | 'rejected' | null>(null)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setNotice(null)
    void getTeacherAuthStatus()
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

  const switchTab = (next: AuthOptionTab) => {
    if (next === tab) return
    setTab(next)
    setError(null)
    setNotice(null)
  }

  const handleEnterDemo = async (openSettings = false) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await enterDemoTeacherMode()
      setTeacherToken(res.token)
      onAuthenticated(
        {
          emailMasked: res.email_masked,
          displayName: res.display_name,
          method: res.method,
        },
        { openSettings },
      )
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mở chế độ trải nghiệm.')
    } finally {
      setBusy(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await signInWithGoogleAccount()
      setGmailToken(res.accessToken)
      const userEmail = res.user.email?.trim() || ''
      if (!userEmail) {
        setError('Tài khoản Google chưa trả về địa chỉ email. Bạn có thể vào nhanh bằng nút Bản demo.')
        return
      }
      const session = await enterGoogleTeacherSession(userEmail, res.user.displayName)
      setTeacherToken(session.token)
      onAuthenticated({
        emailMasked: session.email_masked,
        displayName: session.display_name,
        method: session.method,
      })
      onClose()
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (msg.includes('popup-closed-by-user')) {
        setError('Bạn đã đóng cửa sổ đăng nhập Google. Có thể bấm lại hoặc dùng nút Vào trải nghiệm ngay.')
      } else if (msg.includes('popup-blocked')) {
        setError('Trình duyệt đang chặn cửa sổ bật lên. Hãy cho phép popup hoặc bấm Vào trải nghiệm ngay.')
      } else {
        setError('Chưa đăng nhập được Google lúc này. Bạn có thể bấm "Vào trải nghiệm ngay (Bản demo)" ở trên để dùng đầy đủ tính năng.')
      }
    } finally {
      setBusy(false)
    }
  }

  const handleSendOtp = async () => {
    if (!email.trim()) {
      setError('Vui lòng nhập email giảng viên trước khi gửi mã.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await requestTeacherOtpEmail(email.trim(), gmailToken)
      setOtpSent(true)
      setCooldown(res.cooldown_sec)
      setNotice(
        `Đã gửi mã 6 số tới ${res.masked_email} qua ${res.channel === 'gmail' ? 'Gmail' : 'SMTP máy chủ'}. Mã có hiệu lực trong 5 phút.`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi mã OTP lúc này.')
    } finally {
      setBusy(false)
    }
  }

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await verifyTeacherOtpCode(email.trim(), code)
      setTeacherToken(res.token)
      setCode('')
      setOtpSent(false)
      onAuthenticated({
        emailMasked: res.email_masked,
        displayName: res.display_name,
        method: res.method,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mã xác thực chưa chính xác.')
    } finally {
      setBusy(false)
    }
  }

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!proofFile) {
      setError('Vui lòng chọn tệp ảnh (JPG/PNG/WEBP) hoặc PDF minh chứng.')
      return
    }
    const proofKind: ProofKind = tab === 'other_proof' ? 'other_proof' : 'id_card'
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await submitTeacherProofUpload({
        fullName,
        email: contactEmail,
        department,
        proofKind,
        note,
        file: proofFile,
        gmailAccessToken: gmailToken,
      })
      setSubmittedProof(res)
      setProofStatusLabel(res.status)
      setNotice(
        `Đã lưu hồ sơ ${res.request_id} vào mục Cài đặt → Hồ sơ chờ duyệt để bạn xem tệp và duyệt thử ngay.`,
      )
      setProofFile(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi hồ sơ minh chứng.')
    } finally {
      setBusy(false)
    }
  }

  const handleCheckProofStatus = async () => {
    if (!submittedProof) return
    setBusy(true)
    setError(null)
    try {
      const res = await checkTeacherProofStatus(
        submittedProof.request_id,
        submittedProof.tracking_token,
      )
      setProofStatusLabel(res.status)
      if (res.status === 'approved' && res.session) {
        setTeacherToken(res.session.token)
        onAuthenticated({
          emailMasked: res.session.email_masked,
          displayName: res.session.display_name,
          method: res.session.method,
        })
        onClose()
      } else if (res.status === 'rejected') {
        setError('Hồ sơ đã bị từ chối trong mục Cài đặt. Bạn có thể gửi lại tệp khác.')
      } else {
        setNotice(`Hồ sơ ${res.request_id} đang nằm trong mục Cài đặt chờ bạn duyệt thử.`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không kiểm tra được trạng thái hồ sơ.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="teacher-auth-title"
    >
      <div className="studio-glass max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-hairline-strong bg-canvas-soft p-6 space-y-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2
              id="teacher-auth-title"
              className="flex items-center gap-2 font-display text-lg font-bold text-ink-primary"
            >
              <ShieldCheck className="h-5 w-5 shrink-0 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
              <span>Cổng Giáo viên</span>
            </h2>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Trang xác thực mẫu cho phép xem thử các phương thức xác minh, hoặc vào thẳng không
              gian Giáo viên để trải nghiệm đầy đủ tính năng.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp xác thực"
            className="studio-tile inline-flex items-center justify-center rounded-lg border border-hairline bg-canvas p-1.5 text-ink-secondary hover:text-ink-primary"
          >
            <X className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        {/* Open Demo Quick-Entry Banner */}
        <div className="flex flex-col gap-3 rounded-xl border border-accent-primary/40 bg-accent-primary/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent-primary" strokeWidth={1.9} aria-hidden="true" />
              <span>Chế độ Demo — Mở tự do để trải nghiệm</span>
            </p>
            <p className="text-[11px] leading-relaxed text-ink-secondary">
              Không bắt buộc đăng nhập. Bạn có thể ra vào thoải mái giữa góc nhìn Sinh viên, Giáo
              viên và mục Cài đặt duyệt hồ sơ.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleEnterDemo(false)}
            className="studio-tile inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
            ) : (
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            )}
            <span>Vào trải nghiệm ngay</span>
          </button>
        </div>

        {/* 3 Verification Options Switcher */}
        <div
          role="tablist"
          aria-label="Phương thức xác thực Giáo viên"
          className="grid grid-cols-3 gap-1 rounded-xl border border-hairline bg-canvas/80 p-1"
        >
          {[
            { key: 'google' as const, label: 'Google', icon: Mail },
            { key: 'id_card' as const, label: 'Thẻ GV', icon: FileBadge2 },
            { key: 'other_proof' as const, label: 'Minh chứng khác', icon: FileText },
          ].map(({ key, label, icon: Icon }) => {
            const active = tab === key
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchTab(key)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-ink-primary text-canvas'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </div>

        {/* Option 1: Standard Google Sign-In (+ optional Email OTP if SMTP configured) */}
        {tab === 'google' && (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-ink-secondary">
              Đăng nhập bằng tài khoản Google thông thường để vào thẳng không gian Giáo viên (không
              yêu cầu quyền truy cập Gmail).
            </p>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleSignIn()}
              className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-hairline-strong bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <svg viewBox="0 0 48 48" className="h-4 w-4 shrink-0" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>Đăng nhập với Google</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleEnterDemo(true)}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-hairline-strong bg-canvas/70 px-3 text-xs font-medium text-ink-secondary hover:border-accent-primary hover:text-ink-primary disabled:opacity-50"
            >
              <Settings className="h-3.5 w-3.5 shrink-0 text-accent-primary" strokeWidth={1.8} aria-hidden="true" />
              <span>Vào thẳng mục Cài đặt duyệt hồ sơ</span>
            </button>

            {status?.smtp_configured && (
              <div className="border-t border-hairline pt-3">
                <button
                  type="button"
                  onClick={() => setShowOtpForm((prev) => !prev)}
                  className="text-xs font-medium text-accent-primary hover:underline"
                >
                  {showOtpForm ? 'Ẩn xác thực OTP qua email' : 'Hoặc nhận mã OTP 6 số qua email trường'}
                </button>
                {showOtpForm && (
                  <div className="mt-3 space-y-3">
                    <div className="flex items-center gap-2">
                      <input
                        id="teacher-otp-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="ten.giangvien@truong.edu.vn"
                        className="h-9 flex-1 rounded-lg border border-hairline-strong bg-canvas px-3 text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy || !email.trim() || cooldown > 0}
                        onClick={() => void handleSendOtp()}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-accent-primary px-3 text-xs font-semibold text-accent-on-primary disabled:opacity-50 whitespace-nowrap"
                      >
                        <Mail className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                        <span>{cooldown > 0 ? `${cooldown}s` : otpSent ? 'Gửi lại' : 'Gửi mã'}</span>
                      </button>
                    </div>
                    <form onSubmit={(e) => void handleVerifyOtp(e)} className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="000000"
                        className="h-9 flex-1 rounded-lg border border-hairline-strong bg-canvas px-3 text-center font-mono text-sm font-semibold tracking-[0.24em] text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={busy || code.length !== 6 || !email.trim()}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-accent-primary bg-accent-primary/15 px-3 text-xs font-semibold text-accent-primary disabled:opacity-45 whitespace-nowrap"
                      >
                        <KeyRound className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                        <span>Xác nhận</span>
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Option 2 & 3: Upload Teacher ID Card or Other Proof */}
        {(tab === 'id_card' || tab === 'other_proof') && (
          <div className="space-y-4">
            {submittedProof ? (
              <div className="space-y-3 rounded-xl border border-hairline-strong bg-canvas/80 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-ink-primary">
                    Mã hồ sơ: {submittedProof.request_id}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-primary">
                    <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                    <span>
                      {proofStatusLabel === 'approved'
                        ? 'Đã duyệt'
                        : proofStatusLabel === 'rejected'
                          ? 'Đã từ chối'
                          : 'Đang chờ duyệt'}
                    </span>
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  Hồ sơ gắn với email{' '}
                  <span className="font-mono text-ink-primary">{submittedProof.masked_email}</span>{' '}
                  đã được đưa vào mục <strong className="text-ink-primary">Cài đặt → Hồ sơ chờ duyệt</strong>.
                  Bạn có thể mở ngay để xem lại tệp vừa gửi và thử nút Duyệt / Từ chối.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleEnterDemo(true)}
                    className="studio-tile inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent-primary px-3.5 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50"
                  >
                    <Settings className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                    <span>Mở Cài đặt để duyệt thử</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCheckProofStatus()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline-strong px-3 text-xs font-medium text-ink-secondary hover:text-ink-primary disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${busy ? 'animate-spin' : ''}`} strokeWidth={1.8} aria-hidden="true" />
                    <span>Kiểm tra lại</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedProof(null)
                      setProofStatusLabel(null)
                      setNotice(null)
                    }}
                    className="inline-flex h-9 items-center rounded-lg border border-hairline px-3 text-xs font-medium text-ink-muted hover:text-ink-primary"
                  >
                    Gửi hồ sơ khác
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmitProof(e)} className="space-y-3.5">
                <p className="text-xs text-ink-secondary">
                  {tab === 'id_card'
                    ? 'Tải lên ảnh chụp hoặc bản PDF thẻ giảng viên / thẻ cán bộ (tối đa 5 MB). Hồ sơ sẽ xuất hiện ngay trong mục Cài đặt để duyệt thử.'
                    : 'Tải lên quyết định phân công giảng dạy, lịch coi thi có xác nhận, hoặc giấy giới thiệu khoa (tối đa 5 MB).'}
                </p>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label htmlFor="proof-fullname" className="block text-xs font-medium text-ink-primary">
                      Họ và tên
                    </label>
                    <input
                      id="proof-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nguyễn Văn A"
                      className="h-9 w-full rounded-lg border border-hairline-strong bg-canvas px-3 text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="proof-email" className="block text-xs font-medium text-ink-primary">
                      Email liên hệ
                    </label>
                    <input
                      id="proof-email"
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="gv@truong.edu.vn"
                      className="h-9 w-full rounded-lg border border-hairline-strong bg-canvas px-3 text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="proof-dept" className="block text-xs font-medium text-ink-primary">
                    Khoa / Bộ môn / Trường
                  </label>
                  <input
                    id="proof-dept"
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Khoa Công nghệ thông tin"
                    className="h-9 w-full rounded-lg border border-hairline-strong bg-canvas px-3 text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="proof-file-input"
                    className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-hairline-strong bg-canvas/70 px-4 py-5 text-center transition-colors hover:border-accent-primary"
                  >
                    <Upload className="h-5 w-5 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-xs font-semibold text-ink-primary">
                      {proofFile ? proofFile.name : 'Bấm để chọn tệp PDF, JPG, PNG hoặc WEBP'}
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      {proofFile
                        ? `${Math.ceil(proofFile.size / 1024)} KB · Đã sẵn sàng gửi`
                        : 'Tệp được lưu riêng tư ngoài thư mục công khai, tối đa 5 MB'}
                    </span>
                    <input
                      id="proof-file-input"
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>

                {tab === 'other_proof' && (
                  <div className="space-y-1">
                    <label htmlFor="proof-note" className="block text-xs font-medium text-ink-primary">
                      Mô tả ngắn về minh chứng
                    </label>
                    <textarea
                      id="proof-note"
                      rows={2}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Ví dụ: Quyết định phân công coi thi học kỳ 1..."
                      className="w-full rounded-lg border border-hairline-strong bg-canvas px-3 py-2 text-xs text-ink-primary placeholder:text-ink-muted focus:border-accent-primary focus:outline-none"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy || !proofFile}
                  className="studio-tile inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent-primary px-4 text-xs font-semibold text-accent-on-primary hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.8} aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  )}
                  <span>{busy ? 'Đang gửi hồ sơ...' : 'Gửi minh chứng vào Cài đặt'}</span>
                </button>
              </form>
            )}
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2 rounded-lg border border-accent-ok/40 bg-accent-ok/10 px-3 py-2 text-xs text-accent-ok">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-accent-focal/40 bg-accent-focal/10 px-3 py-2 text-xs text-accent-focal"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  )
}
