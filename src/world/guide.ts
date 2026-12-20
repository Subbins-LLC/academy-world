// Wayfinding: where each role should go on the campus, and a spot to walk to for each place.
// Every point is on clear floor inside the place's "you're here" zone (see Proximity in Game.tsx).
import { STAFF, TEACHER_STATIONS, type RoomId, type TeacherId, type Vec2 } from './layout'

export type PlaceId = 'teacher' | 'desk' | 'ownerBoard' | 'teacherDesk' | 'missionBoard' | 'childWall'

export interface Place {
  id: PlaceId
  room: RoomId
  /** Where the avatar walks to. */
  walkTo: Vec2
  /** Where the beacon stands (the thing itself: the teacher, the counter, the board). */
  beacon: Vec2
  emoji: string
}

// Live wall screens on the library and parent lounge north walls (x centre, width), shared with Game.tsx.
export const MISSION_WALL = { x: -12.6, width: 4.6 }
export const CHILD_WALL = { x: 12.8, width: 4.4 }

/** The places, with "teacher" meaning this student's own AI teacher (each class has one, in their own room). */
export function placesFor(teacherId: TeacherId): Record<PlaceId, Place> {
  const t = TEACHER_STATIONS[teacherId]
  return {
    teacher: { id: 'teacher', room: t.room, walkTo: [t.pos[0], t.pos[1] + 3.1], beacon: [t.pos[0], t.pos[1] + 0.9], emoji: '🎤' },
    desk: { id: 'desk', room: 'office', walkTo: [16, -0.3], beacon: [STAFF.frontDesk.pos[0], STAFF.frontDesk.pos[1] + 1.6], emoji: '💬' },
    ownerBoard: { id: 'ownerBoard', room: 'owner', walkTo: [-15, -1.4], beacon: [-15, -2.7], emoji: '📋' },
    teacherDesk: { id: 'teacherDesk', room: 'teachers', walkTo: [0, 13.2], beacon: [-3.2, 15.2], emoji: '🧑‍🏫' },
    missionBoard: { id: 'missionBoard', room: 'library', walkTo: [MISSION_WALL.x, 12.0], beacon: [MISSION_WALL.x, 11.0], emoji: '🎯' },
    childWall: { id: 'childWall', room: 'lounge', walkTo: [CHILD_WALL.x, 12.0], beacon: [CHILD_WALL.x, 11.0], emoji: '👪' },
  }
}

/** Which place (if any) a point is at: the same zones the action buttons use. */
export function placeAt(room: RoomId, x: number, z: number, teacherId: TeacherId): PlaceId | null {
  const t = TEACHER_STATIONS[teacherId]
  if (room === t.room && Math.hypot(x - t.pos[0], z - t.pos[1]) < 4.2) return 'teacher'
  if (room === 'office' && Math.hypot(x - STAFF.frontDesk.pos[0], z - (STAFF.frontDesk.pos[1] + 2.4)) < 3.2) return 'desk' // in front of the counter
  if (room === 'owner' && z < 0.6 && x > -18.6 && x < -11.4) return 'ownerBoard' // in front of the live board
  if (room === 'teachers' && z > 12) return 'teacherDesk'
  if (room === 'library' && z < 13.4 && Math.abs(x - MISSION_WALL.x) < 3) return 'missionBoard'
  if (room === 'lounge' && z < 13.4 && Math.abs(x - CHILD_WALL.x) < 3) return 'childWall'
  return null
}

/** Another class's AI teacher the player is standing near (shown as "Ms. Luna teaches another class"). */
export function otherTeacherAt(room: RoomId, x: number, z: number, mine: TeacherId): TeacherId | null {
  for (const [id, t] of Object.entries(TEACHER_STATIONS) as [TeacherId, (typeof TEACHER_STATIONS)[TeacherId]][]) {
    if (id !== mine && room === t.room && Math.hypot(x - t.pos[0], z - t.pos[1]) < 4.2) return id
  }
  return null
}

/** The places that matter to each role, most important first. */
export const ROLE_PLACES: Record<string, PlaceId[]> = {
  student: ['teacher', 'missionBoard'],
  parent: ['desk', 'childWall'],
  // Owners and human teachers don't take lessons (only students do), so the guide doesn't send them to the teacher
  // with "Talk to Ms. Kim" and no action there; the owner can ask Sunny at the front desk and open the teacher's room.
  owner: ['ownerBoard', 'desk', 'teacherDesk'],
  'teacher-admin': ['teacherDesk'],
}
