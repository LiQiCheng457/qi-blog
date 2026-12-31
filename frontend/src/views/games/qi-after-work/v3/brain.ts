import type { RoomGoal, RoomSpotId } from '@/api/room'

export function initialNeeds() {
  return { energy: 68, hunger: 42, mood: 72, fun: 35, social: 45, focus: 65, oranges: 3 }
}
export type Needs = ReturnType<typeof initialNeeds>
const clamp = (n: number) => Math.min(100, Math.max(0, n))

export function advance(s: Needs, seconds: number, activity?: RoomGoal) {
  if (activity === 'bed') return
  if (activity === 'window' || activity === 'sofa' || activity === 'bookshelf') {
    s.energy = clamp(s.energy + seconds * 0.15)
    s.hunger = clamp(s.hunger + seconds * 0.16)
    s.fun = clamp(s.fun - seconds * 0.3)
    s.mood = clamp(s.mood + seconds * 0.1)
    s.social = clamp(s.social + seconds * 0.16)
    return
  }
  if (activity === 'desk') seconds *= 0.5
  s.energy = clamp(s.energy - seconds * 0.33)
  s.hunger = clamp(s.hunger + seconds * 0.52)
  s.fun = clamp(s.fun + seconds * 0.35)
  s.social = clamp(s.social + seconds * 0.24)
  s.focus = clamp(s.focus + seconds * 0.18)
  s.mood = clamp(s.mood - seconds * 0.12)
}

export function complete(s: Needs, id: RoomGoal) {
  if (id === 'fridge' && s.oranges) {
    s.oranges--
    s.hunger = clamp(s.hunger - 68)
  }
  if (id === 'strawberry' || id === 'grapes' || id === 'watermelon') {
    s.hunger = clamp(s.hunger - (id === 'watermelon' ? 55 : 42))
  }
  if (id === 'water') s.focus = clamp(s.focus + 18)
  if (id === 'stretch') s.energy = clamp(s.energy + 9)
  if (id === 'think') s.fun = clamp(s.fun - 12)
  if (id === 'door') s.oranges = 3
  if (id === 'desk') {
    s.energy = clamp(s.energy - 18)
    s.focus = clamp(s.focus - 46)
    s.hunger = clamp(s.hunger + 15)
  }
  if (id === 'sofa' || id === 'bookshelf') s.fun = clamp(s.fun - 48)
  s.mood = clamp(s.mood + 8)
}

export function decide(
  s: Needs,
  night: boolean,
  recent: RoomSpotId[],
  random = Math.random,
  bias: Partial<Record<RoomSpotId, number>> = {},
) {
  const scores: Record<RoomSpotId, number> = {
    fridge: s.oranges ? s.hunger : -200,
    door: s.oranges ? -200 : s.hunger + 25,
    desk: s.energy * 0.36 + s.focus * 0.48 - (night ? 25 : 0),
    sofa: s.fun * 0.6 + (100 - s.energy) * 0.35,
    bookshelf: s.fun * 0.55 + s.focus * 0.27,
    window: 24 + (100 - s.mood) * 0.55,
    bed: 86 - s.energy + (night ? 23 : 0),
  }
  const ids = Object.keys(scores) as RoomSpotId[]
  for (const id of ids) {
    if (s.energy >= 28 && s.hunger < 75) scores[id] += bias[id] ?? 0
    scores[id] += random() * 18 - (recent[0] === id ? 65 : recent.includes(id) ? 15 : 0)
  }
  return ids.sort((a, b) => scores[b] - scores[a])[0]
}

export function feeling(s: Needs) {
  if (s.energy < 30) return '困倦'
  if (s.hunger > 70) return '饿了'
  if (s.mood > 85) return '开心'
  return s.focus > 75 ? '专注' : '放松'
}
