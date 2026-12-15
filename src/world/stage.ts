// Where the signed-in student's own AI teacher stands: each class has its teacher (Ms. Kim, Ms. Luna, Mr. Max),
// each in their own classroom. The lesson close-up camera and the teacher's gaze read this.
import { TEACHER_STATIONS, type RoomId, type TeacherId, type Vec2 } from './layout'

export const stage = {
  teacherId: 'ms-kim' as TeacherId,
  pos: TEACHER_STATIONS['ms-kim'].pos as Vec2,
  room: TEACHER_STATIONS['ms-kim'].room as RoomId,
}

export function setStageTeacher(id: TeacherId) {
  stage.teacherId = id
  stage.pos = TEACHER_STATIONS[id].pos
  stage.room = TEACHER_STATIONS[id].room
}
