// Campus layout: four rooms, walls with doorways, and simple movement helpers.
// Pure functions (no React/three) so they can be unit-tested.

export type RoomId = 'courtyard' | 'classroom' | 'office' | 'owner' | 'teachers'

export interface Rect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export type Vec2 = [number, number] // [x, z]

export const WALL_THICKNESS = 0.3
export const WALL_HEIGHT = 2.6
export const AVATAR_RADIUS = 0.4
export const DOOR_WIDTH = 3

// Courtyard in the middle; classroom north, front office east, owner's room west.
export const ROOMS: Record<RoomId, { rect: Rect; floor: string }> = {
  courtyard: { rect: { minX: -10, maxX: 10, minZ: -6, maxZ: 10 }, floor: '#9fd38a' },
  teachers: { rect: { minX: -6, maxX: 6, minZ: 10, maxZ: 18 }, floor: '#d9e7d0' }, // the human teacher's room (Phase 8)
  classroom: { rect: { minX: -6, maxX: 6, minZ: -18, maxZ: -6 }, floor: '#f3d9a4' },
  office: { rect: { minX: 10, maxX: 20, minZ: -4, maxZ: 6 }, floor: '#c9dcf0' },
  owner: { rect: { minX: -20, maxX: -10, minZ: -4, maxZ: 6 }, floor: '#e6c9e8' },
}

export const ROOM_CENTER: Record<RoomId, Vec2> = Object.fromEntries(
  Object.entries(ROOMS).map(([id, r]) => [id, [(r.rect.minX + r.rect.maxX) / 2, (r.rect.minZ + r.rect.maxZ) / 2]]),
) as Record<RoomId, Vec2>

// Each indoor room has one door into the courtyard.
// `outside` is a point just inside the courtyard, `inside` a point just inside the room.
export const DOORS: Record<Exclude<RoomId, 'courtyard'>, { outside: Vec2; inside: Vec2 }> = {
  classroom: { outside: [0, -4.8], inside: [0, -7.2] },
  office: { outside: [8.8, 1], inside: [11.2, 1] },
  owner: { outside: [-8.8, 1], inside: [-11.2, 1] },
  teachers: { outside: [0, 8.8], inside: [0, 11.2] },
}

const T = WALL_THICKNESS

/** Wall along x at fixed z, from x1 to x2, with an optional door gap centred at `door`. */
function wallX(z: number, x1: number, x2: number, door?: number): Rect[] {
  const full = { minX: x1 - T / 2, maxX: x2 + T / 2, minZ: z - T / 2, maxZ: z + T / 2 }
  if (door === undefined) return [full]
  return [
    { ...full, maxX: door - DOOR_WIDTH / 2 },
    { ...full, minX: door + DOOR_WIDTH / 2 },
  ]
}

/** Wall along z at fixed x, from z1 to z2, with an optional door gap centred at `door`. */
function wallZ(x: number, z1: number, z2: number, door?: number): Rect[] {
  const full = { minX: x - T / 2, maxX: x + T / 2, minZ: z1 - T / 2, maxZ: z2 + T / 2 }
  if (door === undefined) return [full]
  return [
    { ...full, maxZ: door - DOOR_WIDTH / 2 },
    { ...full, minZ: door + DOOR_WIDTH / 2 },
  ]
}

export const WALLS: Rect[] = [
  // Courtyard boundary (shared with the rooms), doorways on three sides
  ...wallX(-6, -10, 10, 0),
  ...wallX(10, -10, 10, 0), // door to the teacher's room
  // Teacher's room
  ...wallZ(-6, 10, 18),
  ...wallZ(6, 10, 18),
  ...wallX(18, -6, 6),
  ...wallZ(10, -6, 10, 1),
  ...wallZ(-10, -6, 10, 1),
  // Classroom
  ...wallZ(-6, -18, -6),
  ...wallZ(6, -18, -6),
  ...wallX(-18, -6, 6),
  // Front office
  ...wallX(-4, 10, 20),
  ...wallX(6, 10, 20),
  ...wallZ(20, -4, 6),
  // Owner's room
  ...wallX(-4, -20, -10),
  ...wallX(6, -20, -10),
  ...wallZ(-20, -4, 6),
]

// Solid furniture blocks (also collide). Kept small: this is a blockout.
export const PROPS: { rect: Rect; height: number; color: string }[] = [
  { rect: { minX: -3, maxX: 3, minZ: -17.8, maxZ: -17.5 }, height: 2, color: '#2f5d50' }, // classroom board
  { rect: { minX: 14, maxX: 18, minZ: -2.5, maxZ: -1.5 }, height: 1, color: '#7a8fa6' }, // front desk counter
  { rect: { minX: -19.6, maxX: -19.3, minZ: -2, maxZ: 4 }, height: 2, color: '#333a44' }, // owner's board
]

// Kenney Furniture Kit pieces (CC0). `rect` is the floor footprint (also the collider when solid);
// the model is centred on it, rotated by rotY and scaled by `scale`.
export interface Furniture {
  model: string
  rect: Rect
  rotY?: number
  scale?: number
  y?: number
  solid?: boolean
}
const F = 2.2 // Kenney furniture units to our metres
const at = (x: number, z: number, w: number, d: number): Rect => ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 })

const studentDesks: Furniture[] = []
for (const z of [-11.6, -9.0]) {
  for (const x of [-4.3, -2.3, 2.3, 4.3]) {
    studentDesks.push({ model: 'desk', rect: at(x, z, 0.73 * F, 0.56 * F), rotY: Math.PI, scale: F, solid: true })
    studentDesks.push({ model: 'chairDesk', rect: at(x, z + 0.95, 0.5 * F, 0.45 * F), rotY: Math.PI, scale: F }) // facing the board
  }
}

export const FURNITURE: Furniture[] = [
  // Classroom
  ...studentDesks,
  { model: 'desk', rect: at(-2.5, -15.4, 0.73 * F, 0.56 * F), rotY: 0, scale: F, solid: true }, // teacher's desk, beside her
  { model: 'laptop', rect: at(-2.6, -15.45, 0.6 * 0.44 * F, 0.55 * 0.44 * F), rotY: 0.3, scale: F, y: 0.38 * F },
  { model: 'books', rect: at(-1.95, -15.3, 0.15 * F, 0.09 * F), rotY: -0.4, scale: F, y: 0.38 * F },
  { model: 'bookcaseOpen', rect: at(-5.5, -15.0, 0.25 * F, 0.4 * F), rotY: Math.PI / 2, scale: F, solid: true },
  { model: 'bookcaseOpen', rect: at(-5.5, -13.9, 0.25 * F, 0.4 * F), rotY: Math.PI / 2, scale: F, solid: true },
  { model: 'pottedPlant', rect: at(5.3, -17.2, 0.5, 0.5), scale: F, solid: true },
  { model: 'pottedPlant', rect: at(5.3, -6.8, 0.5, 0.5), scale: F, solid: true },
  { model: 'rugRectangle', rect: at(0, -10.3, 1.57 * F * 2.2, 0.92 * F * 2.2), scale: F * 2.2 },
  { model: 'trashcan', rect: at(-5.4, -7.0, 0.45, 0.45), scale: F, solid: true },

  // Front office: billing desk with a computer, plants, a coat rack
  // Ben's desk sits well in front of him, with the screen at the far edge, so his head never meets it.
  { model: 'desk', rect: at(17.9, 3.4, 0.56 * F, 0.73 * F), rotY: -Math.PI / 2, scale: F, solid: true },
  { model: 'computerScreen', rect: at(17.65, 3.4, 0.1 * F, 0.39 * F), rotY: -Math.PI / 2, scale: F, y: 0.38 * F },
  { model: 'pottedPlant', rect: at(19.3, -3.3, 0.5, 0.5), scale: F, solid: true },
  { model: 'pottedPlant', rect: at(10.9, 5.3, 0.5, 0.5), scale: F, solid: true },
  { model: 'coatRackStanding', rect: at(10.9, -3.2, 0.5, 0.5), scale: F, solid: true },
  { model: 'loungeSofa', rect: at(13.2, 5.3, 0.98 * F, 0.41 * F), rotY: Math.PI, scale: F, solid: true },

  // Teacher's room: a desk with a laptop, a bookcase, a plant
  { model: 'desk', rect: at(-3.2, 16.4, 0.73 * F, 0.56 * F), rotY: Math.PI, scale: F, solid: true },
  { model: 'laptop', rect: at(-3.2, 16.4, 0.6 * 0.44 * F, 0.55 * 0.44 * F), rotY: Math.PI, scale: F, y: 0.38 * F },
  { model: 'chairDesk', rect: at(-3.2, 15.2, 0.5 * F, 0.45 * F), rotY: Math.PI, scale: F },
  { model: 'bookcaseClosedWide', rect: at(3.4, 17.4, 0.8 * F, 0.25 * F), rotY: Math.PI, scale: F, solid: true },
  { model: 'pottedPlant', rect: at(5.3, 10.8, 0.5, 0.5), scale: F, solid: true },

  // Owner's room: corner desk, sofa, bookcase, plant
  { model: 'deskCorner', rect: at(-14.6, -2.6, 0.97 * F, 1.15 * F), rotY: 0, scale: F, solid: true },
  { model: 'computerScreen', rect: at(-14.4, -3.1, 0.39 * F, 0.1 * F), rotY: 0, scale: F, y: 0.38 * F },
  { model: 'loungeSofa', rect: at(-14.5, 5.2, 0.98 * F, 0.41 * F), rotY: Math.PI, scale: F, solid: true },
  { model: 'bookcaseClosedWide', rect: at(-11.6, -3.4, 0.8 * F, 0.25 * F), rotY: 0, scale: F, solid: true },
  { model: 'pottedPlant', rect: at(-19.2, 5.3, 0.5, 0.5), scale: F, solid: true },
  { model: 'lampSquareFloor', rect: at(-10.9, 5.3, 0.3, 0.3), scale: F, solid: true },
]

// AI office staff: where they stand and which way they face.
export const STAFF = {
  frontDesk: { pos: [16, -3.2] as Vec2, rotY: 0 },
  billing: { pos: [19.25, 3.4] as Vec2, rotY: -Math.PI / 2 },
}
const staffSpot = ([x, z]: Vec2): Rect => ({ minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4 })

// Where Ms. Kim stands (behind her desk): solid, but not drawn as a block.
export const TEACHER_SPOT: Rect = { minX: -0.45, maxX: 0.45, minZ: -16.5, maxZ: -15.7 }

export const COLLIDERS: Rect[] = [
  ...WALLS,
  ...PROPS.map((p) => p.rect),
  ...FURNITURE.filter((f) => f.solid).map((f) => f.rect),
  TEACHER_SPOT,
  staffSpot(STAFF.frontDesk.pos),
  staffSpot(STAFF.billing.pos),
]

const inRect = (r: Rect, x: number, z: number) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ

/** Which room a point is in, or null if outside the campus. */
export function roomAt(x: number, z: number): RoomId | null {
  for (const id of ['classroom', 'office', 'owner', 'teachers'] as const) {
    if (inRect(ROOMS[id].rect, x, z)) return id
  }
  return inRect(ROOMS.courtyard.rect, x, z) ? 'courtyard' : null
}

function circleHits(x: number, z: number, r: number, box: Rect): boolean {
  const cx = Math.max(box.minX, Math.min(x, box.maxX))
  const cz = Math.max(box.minZ, Math.min(z, box.maxZ))
  const dx = x - cx
  const dz = z - cz
  return dx * dx + dz * dz < r * r
}

export function collides(x: number, z: number, r = AVATAR_RADIUS): boolean {
  return COLLIDERS.some((b) => circleHits(x, z, r, b))
}

/** Move by (dx, dz), sliding along walls: each axis is tried separately. */
export function moveWithCollision(pos: Vec2, dx: number, dz: number): Vec2 {
  let [x, z] = pos
  if (!collides(x + dx, z)) x += dx
  if (!collides(x, z + dz)) z += dz
  return [x, z]
}

/** Waypoints from `from` to `to`, routed through doorways when changing rooms. */
export function planPath(from: Vec2, to: Vec2): Vec2[] {
  const a = roomAt(from[0], from[1])
  const b = roomAt(to[0], to[1])
  if (!b) return []
  if (a === b || !a) return [to]
  const pts: Vec2[] = []
  if (a !== 'courtyard') pts.push(DOORS[a].inside, DOORS[a].outside)
  if (b !== 'courtyard') pts.push(DOORS[b].outside, DOORS[b].inside)
  pts.push(to)
  return pts
}

export const SPAWN: Vec2 = [0, 6]
