// Pictures for picture-description lessons (SPEC Phase 11), drawn for this project in SVG.
// Each matches the description the teacher is given in functions/src/levels.ts (PICTURES).

export const PICTURE_IDS = ['park', 'party', 'rain'] as const
export type PictureId = (typeof PICTURE_IDS)[number]

const Person = ({ x, y, shirt, skin = '#f1c7a1', hair = '#3b2a20', scale = 1 }: { x: number; y: number; shirt: string; skin?: string; hair?: string; scale?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <circle cx="0" cy="-58" r="12" fill={skin} />
    <path d="M-12 -62 a12 12 0 0 1 24 0 l0 -4 a12 12 0 0 0 -24 0z" fill={hair} />
    <rect x="-11" y="-46" width="22" height="30" rx="6" fill={shirt} />
    <rect x="-9" y="-16" width="7" height="22" fill="#33415c" />
    <rect x="2" y="-16" width="7" height="22" fill="#33415c" />
  </g>
)

function Park() {
  return (
    <svg viewBox="0 0 400 240" className="h-full w-full">
      <rect width="400" height="240" fill="#8fd3ff" />
      <circle cx="350" cy="40" r="22" fill="#ffd84d" />
      {[60, 150, 250].map((x) => <ellipse key={x} cx={x} cy={40} rx="28" ry="12" fill="#fff" />)}
      <rect y="150" width="400" height="90" fill="#7cc36b" />
      <rect x="40" y="80" width="14" height="80" fill="#7a5230" /><circle cx="47" cy="75" r="38" fill="#3f9a4a" />
      <ellipse cx="300" cy="200" rx="50" ry="16" fill="#5aa9e6" />
      <g fill="#fff"><ellipse cx="285" cy="196" rx="8" ry="5" /><ellipse cx="312" cy="200" rx="8" ry="5" /></g>
      {/* girl in red dress with yellow kite */}
      <Person x={140} y={180} shirt="#e53935" />
      <line x1="150" y1="130" x2="200" y2="60" stroke="#555" strokeWidth="1" /><polygon points="200,45 214,60 200,75 186,60" fill="#ffd400" />
      {/* boy throwing a ball to a brown dog */}
      <Person x={215} y={185} shirt="#3d7be0" /><circle cx="240" cy="140" r="6" fill="#ff7043" />
      <g transform="translate(262 178)"><ellipse cx="0" cy="0" rx="16" ry="9" fill="#8d5a2b" /><circle cx="15" cy="-8" r="7" fill="#8d5a2b" /><rect x="-12" y="5" width="4" height="10" fill="#8d5a2b" /><rect x="8" y="5" width="4" height="10" fill="#8d5a2b" /></g>
      {/* old man on a green bench reading */}
      <rect x="70" y="170" width="60" height="8" fill="#2e7d32" /><rect x="74" y="178" width="5" height="16" fill="#2e7d32" /><rect x="121" y="178" width="5" height="16" fill="#2e7d32" />
      <Person x={100} y={180} shirt="#8d8d8d" hair="#d9d9d9" /><rect x="90" y="140" width="20" height="13" fill="#fafafa" stroke="#999" />
    </svg>
  )
}

function Party() {
  return (
    <svg viewBox="0 0 400 240" className="h-full w-full">
      <rect width="400" height="240" fill="#fff4e0" />
      <rect y="190" width="400" height="50" fill="#c8a27a" />
      {[[60, '#e53935'], [100, '#ffd400'], [300, '#43a047'], [340, '#3d7be0'], [200, '#ab47bc']].map(([x, c]) => (
        <g key={String(x)}><line x1={Number(x)} y1="70" x2={Number(x)} y2="110" stroke="#777" /><ellipse cx={Number(x)} cy="50" rx="16" ry="20" fill={String(c)} /></g>
      ))}
      <rect x="130" y="150" width="140" height="10" fill="#8d6e63" /><rect x="140" y="160" width="6" height="35" fill="#8d6e63" /><rect x="254" y="160" width="6" height="35" fill="#8d6e63" />
      <rect x="170" y="120" width="60" height="30" rx="4" fill="#6d4c41" />
      {Array.from({ length: 8 }, (_, i) => <g key={i}><rect x={176 + i * 7} y="108" width="3" height="12" fill="#fff" /><circle cx={177.5 + i * 7} cy="105" r="2" fill="#ff9800" /></g>)}
      <Person x={200} y={118} shirt="#3d7be0" scale={0.9} /><polygon points="192,58 208,58 200,38" fill="#3d7be0" />
      <Person x={110} y={190} shirt="#ec407a" /><Person x={300} y={190} shirt="#26a69a" />
      <rect x="320" y="200" width="22" height="18" fill="#ef5350" /><rect x="345" y="205" width="18" height="13" fill="#42a5f5" /><rect x="333" y="190" width="16" height="12" fill="#ffca28" />
      <g transform="translate(220 205)"><ellipse cx="0" cy="0" rx="14" ry="7" fill="#9e9e9e" /><circle cx="12" cy="-3" r="6" fill="#9e9e9e" /></g>
    </svg>
  )
}

function Rain() {
  return (
    <svg viewBox="0 0 400 240" className="h-full w-full">
      <rect width="400" height="240" fill="#90a4ae" />
      {Array.from({ length: 40 }, (_, i) => <line key={i} x1={(i * 37) % 400} y1={(i * 53) % 160} x2={(i * 37) % 400 - 4} y2={(i * 53) % 160 + 12} stroke="#e3f2fd" strokeWidth="1.5" />)}
      <rect y="190" width="400" height="50" fill="#546e7a" />
      <rect x="20" y="70" width="110" height="120" fill="#d7ccc8" /><rect x="35" y="110" width="80" height="45" fill="#fff8e1" />
      <ellipse cx="55" cy="140" rx="12" ry="7" fill="#d4a056" /><ellipse cx="85" cy="138" rx="14" ry="8" fill="#c68a3c" />
      <text x="75" y="95" textAnchor="middle" fontSize="13" fill="#5d4037" fontFamily="sans-serif">BAKERY</text>
      <rect x="160" y="150" width="4" height="45" fill="#455a64" /><rect x="150" y="140" width="30" height="12" fill="#1565c0" />
      <Person x={195} y={190} shirt="#795548" /><path d="M165 128 q30 -30 60 0z" fill="#8e24aa" /><line x1="195" y1="128" x2="195" y2="150" stroke="#333" />
      <ellipse cx="270" cy="205" rx="28" ry="6" fill="#78909c" />
      <Person x={270} y={198} shirt="#fdd835" />
      <rect x="300" y="135" width="95" height="50" rx="6" fill="#e53935" /><circle cx="320" cy="188" r="8" fill="#263238" /><circle cx="375" cy="188" r="8" fill="#263238" />
      <g transform="translate(345 210)"><ellipse cx="0" cy="0" rx="14" ry="7" fill="#a1887f" /><circle cx="13" cy="-5" r="6" fill="#a1887f" />{[-9, -3, 6, 10].map((x) => <rect key={x} x={x} y="5" width="4" height="6" fill="#d32f2f" />)}</g>
    </svg>
  )
}

export function Picture({ id }: { id: string }) {
  return id === 'party' ? <Party /> : id === 'rain' ? <Rain /> : <Park />
}
