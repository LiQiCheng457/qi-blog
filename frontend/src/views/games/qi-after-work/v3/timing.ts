import type { RoomSpotId } from '@/api/room'
import type { Needs } from './brain'

export function duration(id: RoomSpotId, needs: Needs, night: boolean, rain: boolean, random = Math.random) {
  const tired = 1 - needs.energy / 100
  const seconds: Record<RoomSpotId, number> = {
    bed: night ? 600 + 480 * tired : 180 + 180 * tired,
    desk: 55 + (45 * needs.focus) / 100,
    sofa: 50 + 35 * tired,
    bookshelf: 38,
    window: rain ? 60 : 30,
    door: 4,
    fridge: 6,
  }
  return Math.round(1000 * (seconds[id] + (id === 'bed' ? 0 : random() * (seconds[id] < 10 ? 1 : 15))))
}

export interface Sleep {
  start: number
  ms: number
  energy: number
  hunger: number
  manual: boolean
  scheduled: boolean
}

export function readSleep(raw: unknown, now: number): Sleep | undefined {
  const s = raw as Sleep
  if (
    !s ||
    !Number.isSafeInteger(s.start) ||
    s.start <= 0 ||
    s.start > now ||
    !Number.isSafeInteger(s.ms) ||
    s.ms < 180000 ||
    s.ms > 1080000 ||
    !Number.isFinite(s.energy) ||
    !Number.isFinite(s.hunger) ||
    s.energy < 0 ||
    s.energy > 100 ||
    s.hunger < 0 ||
    s.hunger > 100
  )
    return
  return {
    start: s.start,
    ms: s.ms,
    energy: s.energy,
    hunger: s.hunger,
    manual: s.manual === true,
    scheduled: s.scheduled === true,
  }
}

// Recompute from the original baseline, including after tab suspension or reload.
export function restAt(s: Sleep, now: number) {
  const elapsed = Math.min(s.ms, Math.max(0, now - s.start))
  const progress = elapsed / s.ms
  const target = s.ms >= 600000 ? 100 : Math.min(100, s.energy + 65)
  return {
    elapsed,
    energy: s.energy + (target - s.energy) * progress,
    hunger: Math.min(100, s.hunger + (elapsed / 60000) * 1.2),
  }
}
