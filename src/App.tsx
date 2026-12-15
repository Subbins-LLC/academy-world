import { useT } from './lib/i18n'
import { useSession } from './lib/session'
import { Landing } from './ui/Landing'
import { Game } from './world/Game'

export default function App() {
  const { user, ready } = useSession()
  const { t } = useT()
  if (!ready) return <div className="flex h-full items-center justify-center text-slate-600">{t('loading')}</div>
  return user ? <Game /> : <Landing />
}
