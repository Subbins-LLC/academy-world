// /admin: Subbins staff only (custom claim subbinsAdmin, set by scripts/set-subbins-admin.ts). The list of
// "Request paid activation" requests from academy owners, to follow up by hand. Card subscriptions are in Stripe
// (each carries the academy id as client_reference_id); no payment happens on this page.
import { collection, limit, onSnapshot, orderBy, query, Timestamp, type DocumentData } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from '../lib/firebase'
import { useSession } from '../lib/session'
import { formatPlanMoney } from '../../functions/src/plan'
import { PublicHeader, useDocumentScroll } from './PublicShell'

type Row = DocumentData & { id: string }
const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : 0)

export function AdminPage() {
  useDocumentScroll()
  const { user, ready } = useSession()
  const [admin, setAdmin] = useState<boolean | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [err, setErr] = useState(false)
  useEffect(() => {
    document.title = 'Admin · Academy World'
    if (!ready) return
    if (!user) return setAdmin(false)
    void user.getIdTokenResult(true).then((r) => setAdmin(r.claims.subbinsAdmin === true), () => setAdmin(false))
  }, [user, ready])
  useEffect(() => {
    if (!admin) return
    return onSnapshot(query(collection(db, 'activationRequests'), orderBy('requestedAt', 'desc'), limit(200)),
      (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setErr(true))
  }, [admin])
  return (
    <div className="min-h-full bg-[#fbf9f5] text-slate-800">
      <PublicHeader />
      <main className="mx-auto max-w-5xl px-5 py-10">
        <h1 className="text-2xl font-extrabold">Paid activation requests</h1>
        <p className="mt-1 text-sm text-slate-500">Academy World subscriptions (paid to Subbins LLC). Activation requests from owners. Card subscriptions arrive in Stripe (each carries the academy id as client_reference_id). Follow up by hand.</p>
        {admin === null && <p className="mt-6 text-slate-500">Checking access…</p>}
        {admin === false && <p data-testid="admin-denied" className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">Subbins staff only. Sign in with a staff account on the home page, then come back to /admin.</p>}
        {err && <p role="alert" className="mt-6 text-sm text-red-700">Couldn't load the list.</p>}
        {admin && (
          <div data-testid="admin-requests" className="mt-6 overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="p-3">Requested</th><th className="p-3">Academy</th><th className="p-3">Owner</th><th className="p-3">Students</th><th className="p-3">Monthly</th><th className="p-3">Pilot days left</th></tr>
              </thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={6} className="p-3 text-slate-400">No requests yet.</td></tr>}
                {rows.map((r) => (
                  <tr key={r.id} data-testid="admin-request-row" className="border-t">
                    <td className="p-3 whitespace-nowrap">{new Date(ms(r.requestedAt)).toLocaleString('en-US')}</td>
                    <td className="p-3">{r.academyName}{r.demo ? <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-500">demo</span> : null}<div className="text-[11px] text-slate-400">{r.academyId}</div></td>
                    <td className="p-3">{r.ownerName}<div className="text-[11px] text-slate-400">{r.ownerEmail ?? ''}</div></td>
                    <td className="p-3">{r.students}</td>
                    <td className="p-3 whitespace-nowrap">{formatPlanMoney(Number(r.monthly) || 0, r.currency === 'KRW' ? 'KRW' : 'USD')}</td>
                    <td className="p-3">{r.pilotDaysLeft}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  )
}
