import { describe, expect, it } from 'vitest'
import { moveWithCollision, planPath, roomAt, ROOM_CENTER, SPAWN, type RoomId, type Vec2 } from '../src/world/layout'

// Same stepping logic as the in-game player (src/world/Player.tsx): 60 fps, 5 units/s.
function walk(start: Vec2, target: Vec2, maxSteps = 2000): { pos: Vec2; visited: RoomId[] } {
  let pos = start
  const path = planPath(start, target)
  const visited: RoomId[] = []
  const step = 5 / 60
  for (let i = 0; i < maxSteps && path.length; i++) {
    const [tx, tz] = path[0]
    const dx = tx - pos[0]
    const dz = tz - pos[1]
    const d = Math.hypot(dx, dz)
    if (d < 0.1) {
      path.shift()
      continue
    }
    const s = Math.min(step, d)
    pos = moveWithCollision(pos, (dx / d) * s, (dz / d) * s)
    const r = roomAt(pos[0], pos[1])
    if (r && visited[visited.length - 1] !== r) visited.push(r)
  }
  return { pos, visited }
}

// WASD-style: hold one direction for n frames.
function hold(start: Vec2, dir: Vec2, frames: number): Vec2 {
  let pos = start
  for (let i = 0; i < frames; i++) pos = moveWithCollision(pos, (dir[0] * 5) / 60, (dir[1] * 5) / 60)
  return pos
}

describe('campus movement (click to move)', () => {
  for (const room of ['classroom', 'lunaRoom', 'maxRoom', 'library', 'lounge', 'office', 'owner', 'teachers'] as const) {
    it(`walks courtyard -> ${room} -> courtyard`, () => {
      const there = walk(SPAWN, ROOM_CENTER[room])
      expect(roomAt(...there.pos)).toBe(room)
      expect(Math.hypot(there.pos[0] - ROOM_CENTER[room][0], there.pos[1] - ROOM_CENTER[room][1])).toBeLessThan(0.2)
      const back = walk(there.pos, SPAWN)
      expect(roomAt(...back.pos)).toBe('courtyard')
      expect(back.visited).toEqual([room, 'courtyard'])
    })
  }

  it('walks between the new rooms (library -> Mr. Max)', () => {
    const start = walk(SPAWN, ROOM_CENTER.library).pos
    expect(walk(start, ROOM_CENTER.maxRoom).visited).toEqual(['library', 'courtyard', 'maxRoom'])
  })
  it('walks room to room through the courtyard (owner -> office)', () => {
    const start = walk(SPAWN, ROOM_CENTER.owner).pos
    const r = walk(start, ROOM_CENTER.office)
    expect(r.visited).toEqual(['owner', 'courtyard', 'office'])
  })
})

describe('campus movement (WASD)', () => {
  it('walks north into the classroom and back south', () => {
    const inClass = hold(SPAWN, [0, -1], 160)
    expect(roomAt(...inClass)).toBe('classroom')
    expect(roomAt(...hold(inClass, [0, 1], 160))).toBe('courtyard')
  })
  it('walks east into the office and back west', () => {
    const atDoor = hold(SPAWN, [0, -1], 60) // line up with the door (z = 1)
    const inOffice = hold(atDoor, [1, 0], 200)
    expect(roomAt(...inOffice)).toBe('office')
    expect(roomAt(...hold(inOffice, [-1, 0], 100))).toBe('courtyard')
  })
  it('walks west into the owner room and back east', () => {
    const atDoor = hold(SPAWN, [0, -1], 60)
    const inOwner = hold(atDoor, [-1, 0], 200)
    expect(roomAt(...inOwner)).toBe('owner')
    expect(roomAt(...hold(inOwner, [1, 0], 100))).toBe('courtyard')
  })
  it("walks south into the teacher's room and back north", () => {
    const inRoom = hold(SPAWN, [0, 1], 120)
    expect(roomAt(...inRoom)).toBe('teachers')
    expect(roomAt(...hold(inRoom, [0, -1], 90))).toBe('courtyard')
  })
  it("walls stop the player (no walking through the courtyard's south wall)", () => {
    expect(roomAt(...hold([4.5, 6], [0, 1], 300))).toBe('courtyard')
  })
})
