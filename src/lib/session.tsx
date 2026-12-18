import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEMO_ACCOUNTS, DEMO_PASSWORD, type DemoRole } from './demoAccounts'
import { auth, db } from './firebase'

export type Role = 'owner' | 'teacher-admin' | 'student' | 'parent'

export interface Profile {
  uid: string
  displayName: string
  role: Role
  academyId: string
  studentId?: string
}

interface Session {
  user: User | null
  profile: Profile | null
  ready: boolean
  /** Signed in, but the profile couldn't be loaded (offline, server trouble): not the same as having no academy. */
  profileError: boolean
  /** Signed in, and the profile is still being read (so "no profile" is not yet known to mean "no academy"). */
  profileLoading: boolean
  enterAsDemo: (r: DemoRole) => Promise<void>
  leave: () => Promise<void>
  /** Re-read the role after the server changed it (sign-up, accepting an invite). */
  refresh: () => Promise<void>
}

const SessionContext = createContext<Session>(null as unknown as Session)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [ready, setReady] = useState(false)
  const [profileError, setProfileError] = useState(false)
  const [profileLoading, setProfileLoading] = useState(false)

  const loadProfile = async (u: User | null) => {
    setProfileError(false)
    if (!u) return setProfile(null)
    setProfileLoading(true)
    try {
      const snap = await getDoc(doc(db, 'users', u.uid))
      setProfile(snap.exists() ? ({ uid: u.uid, ...snap.data() } as Profile) : null)
    } catch {
      setProfile(null)
      setProfileError(true)
    } finally {
      setProfileLoading(false)
    }
  }

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        setUser(u)
        await loadProfile(u)
        setReady(true)
      }),
    [],
  )

  const refresh = async () => {
    const u = auth.currentUser
    if (!u) return
    await u.getIdToken(true) // new role claims
    setUser(u)
    await loadProfile(u)
  }

  // Test-only: ?e2e=1&as=<demo email> signs in as that seeded demo account (all demo accounts share the public demo password).
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    const as = q.get('as')
    if (q.has('e2e') && as && as.endsWith('@sunshine.demo')) void signInWithEmailAndPassword(auth, as, DEMO_PASSWORD)
  }, [])

  const enterAsDemo = async (r: DemoRole) => {
    await signInWithEmailAndPassword(auth, DEMO_ACCOUNTS[r].email, DEMO_PASSWORD)
  }
  const leave = () => signOut(auth)

  return <SessionContext.Provider value={{ user, profile, ready, profileError, profileLoading, enterAsDemo, leave, refresh }}>{children}</SessionContext.Provider>
}

export const useSession = () => useContext(SessionContext)
