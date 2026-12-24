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
provider.setCustomParameters({ prompt: 'select_account' })

let isSigningIn = false
// Strictly in-memory token cache — never stored in localStorage/sessionStorage
let cachedGmailAccessToken: string | null = null

export function initGmailAuth(
  onReady?: (user: User, token: string | null) => void,
  onSignedOut?: () => void,
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      onReady?.(user, cachedGmailAccessToken)
    } else if (!isSigningIn) {
      cachedGmailAccessToken = null
      onSignedOut?.()
    }
  })
}

export async function signInWithGoogleAccount(): Promise<{
  user: User
  accessToken: string | null
}> {
  try {
    isSigningIn = true
    const result = await signInWithPopup(auth, provider)
    const credential = GoogleAuthProvider.credentialFromResult(result)
    const token = credential?.accessToken ?? null
    cachedGmailAccessToken = token
    return { user: result.user, accessToken: token }
  } finally {
    isSigningIn = false
  }
}

export async function signInWithGoogleForGmail(): Promise<{
  user: User
  accessToken: string | null
}> {
  return signInWithGoogleAccount()
}

export function getCachedGmailToken(): string | null {
  return cachedGmailAccessToken
}

export async function signOutGmail(): Promise<void> {
  try {
    await auth.signOut()
  } finally {
    cachedGmailAccessToken = null
  }
}
