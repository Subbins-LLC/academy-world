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
  enterAsDemo: (r: DemoRole) => Promise<void>
  leave: () => Promise<void>
}

const SessionContext = createContext<Session>(null as unknown as Session)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        setUser(u)
        if (u) {
          try {
            const snap = await getDoc(doc(db, 'users', u.uid))
            setProfile(snap.exists() ? ({ uid: u.uid, ...snap.data() } as Profile) : null)
          } catch {
            setProfile(null)
          }
        } else setProfile(null)
        setReady(true)
      }),
    [],
  )

  const enterAsDemo = async (r: DemoRole) => {
    await signInWithEmailAndPassword(auth, DEMO_ACCOUNTS[r].email, DEMO_PASSWORD)
  }
  const leave = () => signOut(auth)

  return <SessionContext.Provider value={{ user, profile, ready, enterAsDemo, leave }}>{children}</SessionContext.Provider>
}

export const useSession = () => useContext(SessionContext)
