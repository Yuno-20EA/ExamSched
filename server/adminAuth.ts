import crypto from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import nodemailer from 'nodemailer'

const OTP_TTL_MS = 5 * 60 * 1000
const OTP_COOLDOWN_MS = 60 * 1000
const OTP_MAX_ATTEMPTS = 5
const SESSION_TTL_MS = 2 * 60 * 60 * 1000

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL?.trim().toLowerCase() || 'haidzusuk@gmail.com')

interface OtpChallenge {
  hashHex: string
  expiresAt: number
  attemptsLeft: number
  lastSentAt: number
}

interface AdminSession {
  email: string
  expiresAt: number
}

let activeOtp: OtpChallenge | null = null
const activeSessions = new Map<string, AdminSession>()

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex')
}

export function getMaskedAdminEmail(): string {
  const [local, domain] = ADMIN_EMAIL.split('@')
  if (!local || !domain) return '***'
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2)
  return `${visible}${'*'.repeat(Math.max(2, local.length - visible.length))}@${domain}`
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  )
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

async function sendOtpViaGmail(accessToken: string, otp: string): Promise<void> {
  const subject = 'ExamSched — Mã OTP mở khóa Quản trị viên'
  const body = [
    'Xin chào Quản trị viên ExamSched,',
    '',
    `Mã xác minh 6 số dùng một lần của bạn là: ${otp}`,
    '',
    'Mã có hiệu lực trong 5 phút và tự hủy sau khi sử dụng.',
    'Nếu bạn không yêu cầu đăng nhập này, vui lòng bỏ qua email.',
  ].join('\r\n')

  const rawMessage = [
    `To: ${ADMIN_EMAIL}`,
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
      // Ignore parse error and keep HTTP status string
    }
    throw new Error(`Không gửi được qua Gmail (${errText}). Hãy kết nối lại tài khoản Gmail có quyền gửi thư.`)
  }
}

async function sendOtpViaSmtp(otp: string): Promise<void> {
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
    to: ADMIN_EMAIL,
    subject: 'ExamSched — Mã OTP mở khóa Quản trị viên',
    text: [
      'Xin chào Quản trị viên ExamSched,',
      '',
      `Mã xác minh 6 số dùng một lần của bạn là: ${otp}`,
      '',
      'Mã có hiệu lực trong 5 phút và tự hủy sau khi sử dụng.',
      'Nếu bạn không yêu cầu đăng nhập này, vui lòng bỏ qua email.',
    ].join('\n'),
  })
}

export async function requestAdminOtp(gmailBearerToken: string | null): Promise<{
  sent: boolean
  channel: 'gmail' | 'smtp'
  masked_email: string
  expires_in_sec: number
  cooldown_sec: number
}> {
  const now = Date.now()
  if (activeOtp && now - activeOtp.lastSentAt < OTP_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - activeOtp.lastSentAt)) / 1000)
    throw new OtpRequestError(`Vui lòng đợi ${waitSec} giây trước khi gửi lại mã OTP.`, 429)
  }

  const otp = String(crypto.randomInt(100000, 1000000))
  let channel: 'gmail' | 'smtp'

  if (gmailBearerToken) {
    await sendOtpViaGmail(gmailBearerToken, otp)
    channel = 'gmail'
  } else if (isSmtpConfigured()) {
    await sendOtpViaSmtp(otp)
    channel = 'smtp'
  } else {
    throw new OtpRequestError(
      'Cần kết nối Gmail (bấm nút Đăng nhập với Google bên dưới) hoặc cấu hình SMTP trên máy chủ để gửi mã OTP thật.',
      400,
    )
  }

  activeOtp = {
    hashHex: sha256Hex(otp),
    expiresAt: now + OTP_TTL_MS,
    attemptsLeft: OTP_MAX_ATTEMPTS,
    lastSentAt: now,
  }

  return {
    sent: true,
    channel,
    masked_email: getMaskedAdminEmail(),
    expires_in_sec: Math.floor(OTP_TTL_MS / 1000),
    cooldown_sec: Math.floor(OTP_COOLDOWN_MS / 1000),
  }
}

export class OtpRequestError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

export function verifyAdminOtp(rawCode: string): {
  token: string
  expires_in_sec: number
  admin_email_masked: string
} {
  const code = rawCode.replace(/\s+/g, '')
  if (!/^\d{6}$/.test(code)) {
    throw new OtpRequestError('Mã OTP phải gồm đúng 6 chữ số.', 422)
  }
  if (!activeOtp) {
    throw new OtpRequestError('Chưa có mã OTP nào đang chờ xác minh. Hãy gửi mã mới.', 401)
  }
  if (Date.now() > activeOtp.expiresAt) {
    activeOtp = null
    throw new OtpRequestError('Mã OTP đã hết hạn (quá 5 phút). Vui lòng gửi mã mới.', 401)
  }
  if (activeOtp.attemptsLeft <= 0) {
    activeOtp = null
    throw new OtpRequestError('Bạn đã nhập sai quá 5 lần. Vui lòng gửi mã OTP mới.', 429)
  }

  const candidateBuf = Buffer.from(sha256Hex(code), 'hex')
  const expectedBuf = Buffer.from(activeOtp.hashHex, 'hex')
  const match =
    candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(candidateBuf, expectedBuf)

  if (!match) {
    activeOtp.attemptsLeft -= 1
    const left = activeOtp.attemptsLeft
    if (left <= 0) {
      activeOtp = null
      throw new OtpRequestError('Mã OTP không đúng. Bạn đã hết lượt thử, vui lòng gửi mã mới.', 429)
    }
    throw new OtpRequestError(`Mã OTP chưa chính xác. Bạn còn ${left} lần thử.`, 401)
  }

  activeOtp = null
  const token = crypto.randomBytes(32).toString('base64url')
  activeSessions.set(token, {
    email: ADMIN_EMAIL,
    expiresAt: Date.now() + SESSION_TTL_MS,
  })

  return {
    token,
    expires_in_sec: Math.floor(SESSION_TTL_MS / 1000),
    admin_email_masked: getMaskedAdminEmail(),
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization
  if (!header || !header.toLowerCase().startsWith('bearer ')) return null
  const token = header.slice(7).trim()
  return token.length > 0 ? token : null
}

export function isValidAdminToken(token: string | null): boolean {
  if (!token) return false
  const session = activeSessions.get(token)
  if (!session) return false
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(token)
    return false
  }
  return true
}

export function revokeAdminToken(token: string | null): void {
  if (token) {
    activeSessions.delete(token)
  }
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req)
  if (!isValidAdminToken(token)) {
    res.status(401).json({
      detail: 'Chức năng này chỉ dành cho Quản trị viên đã xác thực OTP.',
    })
    return
  }
  next()
}
