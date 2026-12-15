import { Canvas } from '@react-three/fiber'
import { useState } from 'react'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { Campus } from './Campus'
import type { RoomId, Vec2 } from './layout'
import { Player } from './Player'

export function Game() {
  const { t, toggle } = useT()
  const { profile, leave } = useSession()
  const [target, setTarget] = useState<Vec2 | null>(null)
  const [room, setRoom] = useState<RoomId>('courtyard')

  return (
    <div className="relative h-full w-full">
      <Canvas shadows camera={{ fov: 50, near: 0.1, far: 200 }} dpr={[1, 2]}>
        <color attach="background" args={['#bfe3f5']} />
        <hemisphereLight args={['#ffffff', '#88aa77', 0.9]} />
        <directionalLight position={[15, 25, 10]} intensity={1.4} castShadow shadow-mapSize={[2048, 2048]}>
          <orthographicCamera attach="shadow-camera" args={[-30, 30, 30, -30, 1, 80]} />
        </directionalLight>
        <Campus onGroundClick={(x, z) => setTarget([x, z])} />
        <Player target={target} onRoomChange={setRoom} />
      </Canvas>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4">
        <div data-testid="room" data-room={room} className="rounded-xl bg-white/90 px-4 py-2 shadow">
          <div className="text-xs text-slate-500">{t('youAreIn')}</div>
          <div className="text-lg font-bold text-slate-800">{t(`room.${room}`)}</div>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          {profile && (
            <div className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow">
              <span className="font-semibold">{profile.displayName}</span>
              <span className="ml-2 text-slate-500">{t(`role.${profile.role}`)}</span>
            </div>
          )}
          <button onClick={toggle} className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow hover:bg-white">
            {t('language')}
          </button>
          <button onClick={leave} className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow hover:bg-white">
            {t('signOut')}
          </button>
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-4 text-center">
        <span className="rounded-full bg-black/50 px-4 py-1.5 text-sm text-white">{t('controls')}</span>
      </div>
    </div>
  )
}
