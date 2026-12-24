import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { NextFunction, Request, Response } from 'express'
import nodemailer from 'nodemailer'

const OTP_TTL_MS = 5 * 60 * 1000
const OTP_COOLDOWN_MS = 60 * 1000
const OTP_MAX_ATTEMPTS = 5
const SESSION_TTL_MS = 4 * 60 * 60 * 1000
const PROOF_MAX_BYTES = 5 * 1024 * 1024
const PROOF_DIR = path.resolve(os.tmpdir(), 'examsched_teacher_proofs')

const ALLOWED_PROOF_EXTS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp'])
const ALLOWED_PROOF_MIMES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])

export type TeacherAuthMethod = 'demo' | 'google' | 'otp_email' | 'approved_proof'
export type ProofKind = 'id_card' | 'other_proof'
export type ProofStatus = 'pending' | 'approved' | 'rejected'

export interface VerifiedTeacherRecord {
  id: string
  fullName: string
  email: string
  department: string
  source: 'approved_proof' | 'google' | 'otp_email'
  approvedAt: string
  reviewedBy: string
  active: boolean
}

interface OtpChallenge {
  email: string
  hashHex: string
  expiresAt: number
  attemptsLeft: number
  lastSentAt: number
}

interface TeacherSession {
  token: string
  email: string
  displayName: string
  method: TeacherAuthMethod
  expiresAt: number
}

export interface TeacherProofRecord {
  requestId: string
  fullName: string
  email: string
  department: string
  proofKind: ProofKind
  note: string
  originalFilename: string
  mimeType: string
  sizeBytes: number
  storedPath: string
  status: ProofStatus
  createdAt: string
  reviewedAt: string | null
  trackingTokenHash: string
  approveTokenHash: string
  rejectTokenHash: string
  issuedSessionToken: string | null
}

const otpChallenges = new Map<string, OtpChallenge>()
const activeSessions = new Map<string, TeacherSession>()
const proofRequests = new Map<string, TeacherProofRecord>()
const verifiedTeachers = new Map<string, VerifiedTeacherRecord>()

function ensureProofDir(): void {
  if (!fs.existsSync(PROOF_DIR)) {
    fs.mkdirSync(PROOF_DIR, { recursive: true, mode: 0o700 })
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex')
}

function timingSafeMatch(hexA: string, hexB: string): boolean {
  const bufA = Buffer.from(hexA, 'hex')
  const bufB = Buffer.from(hexB, 'hex')
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB)
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@')
  if (!local || !domain) return '***'
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2)
  return `${visible}${'*'.repeat(Math.max(2, local.length - visible.length))}@${domain}`
}

export function getAllowedTeacherDomains(): string[] {
  const raw = process.env.ALLOWED_TEACHER_DOMAINS?.trim() ?? ''
  if (!raw) return []
  return raw
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean)
}

export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160
}

export function isAllowedTeacherEmail(email: string): boolean {
  const domains = getAllowedTeacherDomains()
  if (domains.length === 0) return true
  const domain = email.split('@')[1]?.toLowerCase() ?? ''
  return domains.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`))
}

export function isInstitutionalDomain(email: string): boolean {
  const domain = email.split('@')[1]?.toLowerCase() ?? ''
  return domain.endsWith('.edu') || domain.endsWith('.edu.vn') || domain.endsWith('.ac.vn') || domain.endsWith('.ac.jp')
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  )
}

export function getReviewerEmail(): string | null {
  const raw = process.env.TEACHER_REVIEWER_EMAIL?.trim().toLowerCase() || ''
  return isValidEmailFormat(raw) ? raw : null
}

function encodeBase64Url(str: string): string {
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function encodeMimeSubject(subject: string): string {
  return `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`
}

async function sendEmailViaGmail(
  accessToken: string,
  toEmail: string,
  subject: string,
  body: string,
): Promise<void> {
  const rawMessage = [
    `To: ${toEmail}`,
    `Subject: ${encodeMimeSubject(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    body,
  ].join('\r\n')

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: encodeBase64Url(rawMessage) }),
  })

  if (!res.ok) {
    let errText = `HTTP ${res.status}`
    try {
      const data = (await res.json()) as { error?: { message?: string } }
      if (data.error?.message) errText = data.error.message
    } catch {
      // Ignore JSON error
    }
    throw new Error(`Không gửi được email qua Gmail (${errText}). Hãy kết nối lại tài khoản Google.`)
  }
}

async function sendEmailViaSmtp(toEmail: string, subject: string, body: string): Promise<void> {
  const host = process.env.SMTP_HOST?.trim()
  const port = Number.parseInt(process.env.SMTP_PORT ?? '587', 10) || 587
  const user = process.env.SMTP_USER?.trim()
  const pass = process.env.SMTP_PASS?.trim()
  const from = process.env.SMTP_FROM?.trim() || user

  if (!host || !user || !pass) {
    throw new Error('Máy chủ chưa cấu hình SMTP.')
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  })

  await transporter.sendMail({
    from,
    to: toEmail,
    subject,
    text: body,
  })
}

export class TeacherAuthError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

function createSession(
  email: string,
  displayName: string,
  method: TeacherAuthMethod,
): TeacherSession {
  const token = crypto.randomBytes(32).toString('base64url')
  const session: TeacherSession = {
    token,
    email,
    displayName,
    method,
    expiresAt: Date.now() + SESSION_TTL_MS,
  }
  activeSessions.set(token, session)
  return session
}

export async function requestTeacherOtp(
  rawEmail: string,
  gmailBearerToken: string | null,
): Promise<{
  sent: boolean
  channel: 'gmail' | 'smtp'
  masked_email: string
  institutional_domain: boolean
  expires_in_sec: number
  cooldown_sec: number
}> {
  const email = rawEmail.trim().toLowerCase()
  if (!isValidEmailFormat(email)) {
    throw new TeacherAuthError('Địa chỉ email chưa hợp lệ. Vui lòng nhập đúng email giảng viên.', 422)
  }
  if (!isAllowedTeacherEmail(email)) {
    const domains = getAllowedTeacherDomains().join(', ')
    throw new TeacherAuthError(
      `Email này chưa thuộc tên miền trường được phép (${domains}). Bạn có thể chuyển sang mục tải ảnh thẻ hoặc minh chứng khác.`,
      403,
    )
  }

  const now = Date.now()
  const existing = otpChallenges.get(email)
  if (existing && now - existing.lastSentAt < OTP_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000)
    throw new TeacherAuthError(`Vui lòng đợi ${waitSec} giây trước khi gửi lại mã OTP.`, 429)
  }

  const otp = String(crypto.randomInt(100000, 1000000))
  const subject = 'ExamSched — Mã xác thực Giáo viên (6 số)'
  const body = [
    'Xin chào Thầy/Cô,',
    '',
    `Mã xác thực 6 số dùng một lần để vào Cổng Giáo viên ExamSched là: ${otp}`,
    '',
    'Mã có hiệu lực trong 5 phút và tự hủy sau khi sử dụng.',
    'Nếu Thầy/Cô không thực hiện yêu cầu này, vui lòng bỏ qua email.',
  ].join('\n')

  let channel: 'gmail' | 'smtp'
  if (gmailBearerToken) {
    await sendEmailViaGmail(gmailBearerToken, email, subject, body.replace(/\n/g, '\r\n'))
    channel = 'gmail'
  } else if (isSmtpConfigured()) {
    await sendEmailViaSmtp(email, subject, body)
    channel = 'smtp'
  } else {
    throw new TeacherAuthError(
      'Để nhận mã OTP thật qua email, vui lòng kết nối tài khoản Google (Gmail) ở bước trên hoặc liên hệ cấu hình SMTP trên máy chủ. Thầy/Cô cũng có thể gửi ảnh/PDF thẻ giảng viên ở tab bên cạnh.',
      400,
    )
  }

  otpChallenges.set(email, {
    email,
    hashHex: sha256Hex(otp),
    expiresAt: now + OTP_TTL_MS,
    attemptsLeft: OTP_MAX_ATTEMPTS,
    lastSentAt: now,
  })

  return {
    sent: true,
    channel,
    masked_email: maskEmail(email),
    institutional_domain: isInstitutionalDomain(email),
    expires_in_sec: Math.floor(OTP_TTL_MS / 1000),
    cooldown_sec: Math.floor(OTP_COOLDOWN_MS / 1000),
  }
}

export function verifyTeacherOtp(
  rawEmail: string,
  rawCode: string,
): {
  token: string
  expires_in_sec: number
  email_masked: string
  display_name: string
  method: TeacherAuthMethod
} {
  const email = rawEmail.trim().toLowerCase()
  const code = rawCode.replace(/\s+/g, '')
  if (!isValidEmailFormat(email)) {
    throw new TeacherAuthError('Địa chỉ email chưa hợp lệ.', 422)
  }
  if (!/^\d{6}$/.test(code)) {
    throw new TeacherAuthError('Mã OTP phải gồm đúng 6 chữ số.', 422)
  }
  const challenge = otpChallenges.get(email)
  if (!challenge) {
    throw new TeacherAuthError('Chưa có mã OTP nào chờ xác minh cho email này. Hãy gửi mã mới.', 401)
  }
  if (Date.now() > challenge.expiresAt) {
    otpChallenges.delete(email)
    throw new TeacherAuthError('Mã OTP đã hết hạn (quá 5 phút). Vui lòng gửi mã mới.', 401)
  }
  if (challenge.attemptsLeft <= 0) {
    otpChallenges.delete(email)
    throw new TeacherAuthError('Bạn đã nhập sai quá 5 lần. Vui lòng gửi mã OTP mới.', 429)
  }

  if (!timingSafeMatch(sha256Hex(code), challenge.hashHex)) {
    challenge.attemptsLeft -= 1
    if (challenge.attemptsLeft <= 0) {
      otpChallenges.delete(email)
      throw new TeacherAuthError('Mã OTP không đúng. Đã hết lượt thử, vui lòng gửi mã mới.', 429)
    }
    throw new TeacherAuthError(
      `Mã OTP chưa chính xác. Bạn còn ${challenge.attemptsLeft} lần thử.`,
      401,
    )
  }

  otpChallenges.delete(email)
  const displayName = email.split('@')[0] || 'Giáo viên'
  const session = createSession(email, displayName, 'otp_email')
  return {
    token: session.token,
    expires_in_sec: Math.floor(SESSION_TTL_MS / 1000),
    email_masked: maskEmail(session.email),
    display_name: session.displayName,
    method: session.method,
  }
}

export function detectProofMimeFromMagicBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) return null
  // PDF: %PDF-
  if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46 && buffer[4] === 0x2d) {
    return 'application/pdf'
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png'
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg'
  }
  // WEBP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp'
  }
  return null
}

function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName).replace(/[^\w.\-\u00C0-\u024F\u1E00-\u1EFF ]+/g, '_')
  return base.slice(0, 120) || 'minh_chung'
}

export async function submitTeacherProof(params: {
  fullName: string
  email: string
  department: string
  proofKind: ProofKind
  note: string
  fileBuffer: Buffer
  originalFilename: string
  declaredMime: string
  appOrigin: string
  gmailBearerToken: string | null
}): Promise<{
  request_id: string
  tracking_token: string
  status: ProofStatus
  masked_email: string
  reviewer_notified: boolean
  message: string
}> {
  const fullName = params.fullName.trim().slice(0, 120)
  const email = params.email.trim().toLowerCase()
  const department = params.department.trim().slice(0, 160)
  const note = params.note.trim().slice(0, 500)

  if (fullName.length < 2) {
    throw new TeacherAuthError('Vui lòng nhập họ và tên giảng viên.', 422)
  }
  if (!isValidEmailFormat(email)) {
    throw new TeacherAuthError('Email liên hệ chưa hợp lệ.', 422)
  }
  if (params.fileBuffer.length === 0) {
    throw new TeacherAuthError('Tệp minh chứng rỗng.', 422)
  }
  if (params.fileBuffer.length > PROOF_MAX_BYTES) {
    throw new TeacherAuthError('Tệp minh chứng vượt quá giới hạn 5 MB.', 413)
  }

  const ext = path.extname(params.originalFilename).toLowerCase()
  if (!ALLOWED_PROOF_EXTS.has(ext)) {
    throw new TeacherAuthError('Chỉ chấp nhận định dạng PDF, JPG, PNG hoặc WEBP.', 422)
  }
  const detectedMime = detectProofMimeFromMagicBytes(params.fileBuffer)
  if (!detectedMime || !ALLOWED_PROOF_MIMES.has(detectedMime)) {
    throw new TeacherAuthError('Nội dung tệp không khớp với định dạng PDF/ảnh hợp lệ.', 422)
  }
  if (params.declaredMime && ALLOWED_PROOF_MIMES.has(params.declaredMime) && params.declaredMime !== detectedMime) {
    // Allow minor jpg/jpeg discrepancy already normalized as image/jpeg
    if (!(params.declaredMime === 'image/jpeg' && detectedMime === 'image/jpeg')) {
      throw new TeacherAuthError('Định dạng tệp khai báo không khớp với nội dung thực tế.', 422)
    }
  }

  ensureProofDir()
  const requestId = `GV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
  const storedFilename = `${crypto.randomUUID()}${ext}`
  const resolvedPath = path.resolve(PROOF_DIR, storedFilename)
  if (!resolvedPath.startsWith(PROOF_DIR + path.sep)) {
    throw new TeacherAuthError('Đường dẫn lưu tệp không hợp lệ.', 400)
  }
  fs.writeFileSync(resolvedPath, params.fileBuffer, { mode: 0o600 })

  const trackingToken = crypto.randomBytes(24).toString('base64url')
  const approveToken = crypto.randomBytes(24).toString('base64url')
  const rejectToken = crypto.randomBytes(24).toString('base64url')

  const record: TeacherProofRecord = {
    requestId,
    fullName,
    email,
    department: department || 'Chưa ghi rõ khoa/đơn vị',
    proofKind: params.proofKind,
    note,
    originalFilename: sanitizeFilename(params.originalFilename),
    mimeType: detectedMime,
    sizeBytes: params.fileBuffer.length,
    storedPath: resolvedPath,
    status: 'pending',
    createdAt: new Date().toISOString(),
    reviewedAt: null,
    trackingTokenHash: sha256Hex(trackingToken),
    approveTokenHash: sha256Hex(approveToken),
    rejectTokenHash: sha256Hex(rejectToken),
    issuedSessionToken: null,
  }
  proofRequests.set(requestId, record)

  let reviewerNotified = false
  const reviewerEmail = getReviewerEmail()
  if (reviewerEmail && (params.gmailBearerToken || isSmtpConfigured())) {
    const kindLabel = params.proofKind === 'id_card' ? 'Ảnh / PDF thẻ giảng viên' : 'Minh chứng công tác khác'
    const approveUrl = `${params.appOrigin}/api/v1/teacher/proof-review/${encodeURIComponent(requestId)}?action=approve&token=${encodeURIComponent(approveToken)}`
    const rejectUrl = `${params.appOrigin}/api/v1/teacher/proof-review/${encodeURIComponent(requestId)}?action=reject&token=${encodeURIComponent(rejectToken)}`
    const subject = `[ExamSched] Yêu cầu xác minh Giáo viên ${requestId}`
    const body = [
      `Hồ sơ xác minh Giáo viên mới: ${requestId}`,
      `Họ tên: ${fullName}`,
      `Email: ${email}`,
      `Khoa / Đơn vị: ${record.department}`,
      `Loại minh chứng: ${kindLabel}`,
      `Tệp đính kèm: ${record.originalFilename} (${Math.ceil(record.sizeBytes / 1024)} KB)`,
      note ? `Ghi chú: ${note}` : '',
      '',
      `Duyệt cấp quyền Giáo viên (liên kết dùng 1 lần): ${approveUrl}`,
      `Từ chối / yêu cầu bổ sung: ${rejectUrl}`,
    ]
      .filter((line) => line !== '')
      .join('\n')

    try {
      if (params.gmailBearerToken) {
        await sendEmailViaGmail(params.gmailBearerToken, reviewerEmail, subject, body.replace(/\n/g, '\r\n'))
      } else {
        await sendEmailViaSmtp(reviewerEmail, subject, body)
      }
      reviewerNotified = true
    } catch {
      reviewerNotified = false
    }
  }

  return {
    request_id: requestId,
    tracking_token: trackingToken,
    status: 'pending',
    masked_email: maskEmail(email),
    reviewer_notified: reviewerNotified,
    message: reviewerNotified
      ? `Đã gửi hồ sơ ${requestId} tới bộ phận phụ trách duyệt. Bạn có thể kiểm tra trạng thái ngay tại đây.`
      : `Đã tiếp nhận hồ sơ ${requestId} ở trạng thái chờ duyệt. Khi được xác nhận, quyền Giáo viên sẽ mở ngay tại mã theo dõi này.`,
  }
}

export function checkProofStatus(
  requestId: string,
  trackingToken: string,
): {
  request_id: string
  status: ProofStatus
  full_name: string
  email_masked: string
  created_at: string
  reviewed_at: string | null
  session?: {
    token: string
    expires_in_sec: number
    email_masked: string
    display_name: string
    method: TeacherAuthMethod
  }
} {
  const rec = proofRequests.get(requestId.trim().toUpperCase())
  if (!rec || !trackingToken.trim()) {
    throw new TeacherAuthError('Không tìm thấy hồ sơ minh chứng phù hợp.', 404)
  }
  if (!timingSafeMatch(sha256Hex(trackingToken.trim()), rec.trackingTokenHash)) {
    throw new TeacherAuthError('Mã theo dõi không hợp lệ.', 403)
  }

  let sessionPayload:
    | {
        token: string
        expires_in_sec: number
        email_masked: string
        display_name: string
        method: TeacherAuthMethod
      }
    | undefined

  if (rec.status === 'approved') {
    let existing = rec.issuedSessionToken ? activeSessions.get(rec.issuedSessionToken) : undefined
    if (!existing || Date.now() > existing.expiresAt) {
      existing = createSession(rec.email, rec.fullName, 'approved_proof')
      rec.issuedSessionToken = existing.token
    }
    sessionPayload = {
      token: existing.token,
      expires_in_sec: Math.max(60, Math.floor((existing.expiresAt - Date.now()) / 1000)),
      email_masked: maskEmail(existing.email),
      display_name: existing.displayName,
      method: existing.method,
    }
  }

  return {
    request_id: rec.requestId,
    status: rec.status,
    full_name: rec.fullName,
    email_masked: maskEmail(rec.email),
    created_at: rec.createdAt,
    reviewed_at: rec.reviewedAt,
    session: sessionPayload,
  }
}

export function reviewProofByToken(
  requestId: string,
  action: 'approve' | 'reject',
  rawToken: string,
): { requestId: string; status: ProofStatus; fullName: string } {
  const rec = proofRequests.get(requestId.trim().toUpperCase())
  if (!rec || !rawToken.trim()) {
    throw new TeacherAuthError('Liên kết duyệt không hợp lệ hoặc không tồn tại.', 404)
  }
  if (rec.status !== 'pending') {
    throw new TeacherAuthError(`Hồ sơ ${rec.requestId} đã được xử lý trước đó (${rec.status}).`, 409)
  }
  const expectedHash = action === 'approve' ? rec.approveTokenHash : rec.rejectTokenHash
  if (!timingSafeMatch(sha256Hex(rawToken.trim()), expectedHash)) {
    throw new TeacherAuthError('Mã xác nhận duyệt không chính xác.', 403)
  }
  rec.status = action === 'approve' ? 'approved' : 'rejected'
  rec.reviewedAt = new Date().toISOString()
  if (action === 'approve') {
    const sess = createSession(rec.email, rec.fullName, 'approved_proof')
    rec.issuedSessionToken = sess.token
    upsertVerifiedTeacher({
      fullName: rec.fullName,
      email: rec.email,
      department: rec.department,
      source: 'approved_proof',
      reviewedBy: 'Liên kết duyệt email',
    })
  }
  return {
    requestId: rec.requestId,
    status: rec.status,
    fullName: rec.fullName,
  }
}

function upsertVerifiedTeacher(params: {
  fullName: string
  email: string
  department: string
  source: 'approved_proof' | 'google' | 'otp_email'
  reviewedBy: string
}): VerifiedTeacherRecord {
  const email = params.email.trim().toLowerCase()
  const existing = Array.from(verifiedTeachers.values()).find((t) => t.email === email)
  if (existing) {
    existing.fullName = params.fullName
    existing.department = params.department
    existing.source = params.source
    existing.approvedAt = new Date().toISOString()
    existing.reviewedBy = params.reviewedBy
    existing.active = true
    return existing
  }
  const id = `VT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
  const record: VerifiedTeacherRecord = {
    id,
    fullName: params.fullName,
    email,
    department: params.department || 'Chưa ghi rõ khoa/đơn vị',
    source: params.source,
    approvedAt: new Date().toISOString(),
    reviewedBy: params.reviewedBy,
    active: true,
  }
  verifiedTeachers.set(id, record)
  return record
}

export function createDemoSession(): {
  token: string
  expires_in_sec: number
  email_masked: string
  display_name: string
  method: TeacherAuthMethod
} {
  const session = createSession('demo@examsched.local', 'Giáo viên Demo', 'demo')
  return {
    token: session.token,
    expires_in_sec: Math.floor(SESSION_TTL_MS / 1000),
    email_masked: 'demo@examsched.local',
    display_name: session.displayName,
    method: session.method,
  }
}

export function createGoogleSession(
  rawEmail: string,
  rawDisplayName?: string,
): {
  token: string
  expires_in_sec: number
  email_masked: string
  display_name: string
  method: TeacherAuthMethod
} {
  const email = rawEmail.trim().toLowerCase()
  if (!isValidEmailFormat(email)) {
    throw new TeacherAuthError('Email tài khoản Google chưa hợp lệ.', 422)
  }
  const fallbackName = email.split('@')[0] || 'Giáo viên'
  const displayName = (rawDisplayName ?? '').trim().slice(0, 100) || fallbackName
  const session = createSession(email, displayName, 'google')
  upsertVerifiedTeacher({
    fullName: displayName,
    email,
    department: 'Đăng nhập Google',
    source: 'google',
    reviewedBy: 'Tự động (Demo)',
  })
  return {
    token: session.token,
    expires_in_sec: Math.floor(SESSION_TTL_MS / 1000),
    email_masked: maskEmail(email),
    display_name: displayName,
    method: session.method,
  }
}

export function listProofRequests(): Array<{
  request_id: string
  full_name: string
  email: string
  email_masked: string
  department: string
  proof_kind: ProofKind
  note: string
  original_filename: string
  mime_type: string
  size_bytes: number
  status: ProofStatus
  created_at: string
  reviewed_at: string | null
}> {
  return Array.from(proofRequests.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((rec) => ({
      request_id: rec.requestId,
      full_name: rec.fullName,
      email: rec.email,
      email_masked: maskEmail(rec.email),
      department: rec.department,
      proof_kind: rec.proofKind,
      note: rec.note,
      original_filename: rec.originalFilename,
      mime_type: rec.mimeType,
      size_bytes: rec.sizeBytes,
      status: rec.status,
      created_at: rec.createdAt,
      reviewed_at: rec.reviewedAt,
    }))
}

export function getProofFileForPreview(requestId: string): {
  resolvedPath: string
  mimeType: string
  filename: string
} {
  const rec = proofRequests.get(requestId.trim().toUpperCase())
  if (!rec) {
    throw new TeacherAuthError('Không tìm thấy hồ sơ minh chứng.', 404)
  }
  const resolved = path.resolve(rec.storedPath)
  if (!resolved.startsWith(PROOF_DIR + path.sep)) {
    throw new TeacherAuthError('Đường dẫn tệp không hợp lệ.', 403)
  }
  if (!fs.existsSync(resolved)) {
    throw new TeacherAuthError('Tệp minh chứng không còn tồn tại trên máy chủ.', 404)
  }
  return {
    resolvedPath: resolved,
    mimeType: rec.mimeType,
    filename: sanitizeFilename(rec.originalFilename),
  }
}

export function reviewProofInApp(
  requestId: string,
  action: 'approve' | 'reject',
  reviewerLabel: string,
): {
  request_id: string
  status: ProofStatus
  full_name: string
} {
  const rec = proofRequests.get(requestId.trim().toUpperCase())
  if (!rec) {
    throw new TeacherAuthError('Không tìm thấy hồ sơ minh chứng.', 404)
  }
  rec.status = action === 'approve' ? 'approved' : 'rejected'
  rec.reviewedAt = new Date().toISOString()
  if (action === 'approve') {
    const sess = createSession(rec.email, rec.fullName, 'approved_proof')
    rec.issuedSessionToken = sess.token
    upsertVerifiedTeacher({
      fullName: rec.fullName,
      email: rec.email,
      department: rec.department,
      source: 'approved_proof',
      reviewedBy: reviewerLabel.slice(0, 80) || 'Cài đặt ứng dụng',
    })
  }
  return {
    request_id: rec.requestId,
    status: rec.status,
    full_name: rec.fullName,
  }
}

export function listVerifiedTeachers(): Array<{
  id: string
  full_name: string
  email: string
  department: string
  source: 'approved_proof' | 'google' | 'otp_email'
  approved_at: string
  reviewed_by: string
  active: boolean
}> {
  return Array.from(verifiedTeachers.values())
    .sort((a, b) => b.approvedAt.localeCompare(a.approvedAt))
    .map((t) => ({
      id: t.id,
      full_name: t.fullName,
      email: t.email,
      department: t.department,
      source: t.source,
      approved_at: t.approvedAt,
      reviewed_by: t.reviewedBy,
      active: t.active,
    }))
}

export function revokeVerifiedTeacher(id: string): boolean {
  const rec = verifiedTeachers.get(id.trim().toUpperCase())
  if (!rec) return false
  rec.active = false
  return true
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization
  if (!header || !header.toLowerCase().startsWith('bearer ')) return null
  const token = header.slice(7).trim()
  return token.length > 0 ? token : null
}

export function getTeacherSession(token: string | null): TeacherSession | null {
  if (!token) return null
  const session = activeSessions.get(token)
  if (!session) return null
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(token)
    return null
  }
  return session
}

export function isValidTeacherToken(token: string | null): boolean {
  return getTeacherSession(token) !== null
}

export function revokeTeacherToken(token: string | null): void {
  if (token) {
    activeSessions.delete(token)
  }
}

export function requireTeacherAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req)
  if (!isValidTeacherToken(token)) {
    res.status(401).json({
      detail: 'Chức năng này chỉ dành cho Giáo viên đã xác thực.',
    })
    return
  }
  next()
}
