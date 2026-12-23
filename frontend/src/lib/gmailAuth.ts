import { initializeApp } from 'firebase/app'
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth'
import firebaseConfig from '../../../firebase-applet-config.json'

const app = initializeApp(firebaseConfig)
const auth = getAuth(app)

const provider = new GoogleAuthProvider()
provider.addScope('https://www.googleapis.com/auth/gmail.send')

let isSigningIn = false
// Strictly in-memory token cache — never stored in localStorage/sessionStorage
let cachedGmailAccessToken: string | null = null

export function initGmailAuth(
  onReady?: (user: User, token: string) => void,
  onSignedOut?: () => void,
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedGmailAccessToken) {
      onReady?.(user, cachedGmailAccessToken)
    } else if (!isSigningIn) {
      cachedGmailAccessToken = null
      onSignedOut?.()
    }
  })
}

export async function signInWithGoogleForGmail(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true
    const result = await signInWithPopup(auth, provider)
    const credential = GoogleAuthProvider.credentialFromResult(result)
    if (!credential?.accessToken) {
      throw new Error('Không lấy được quyền gửi email từ tài khoản Google.')
    }
    const token = credential.accessToken
    cachedGmailAccessToken = token
    return { user: result.user, accessToken: token }
  } finally {
    isSigningIn = false
  }
}

export function getCachedGmailToken(): string | null {
  return cachedGmailAccessToken
}

export async function signOutGmail(): Promise<void> {
  await auth.signOut()
  cachedGmailAccessToken = null
}
