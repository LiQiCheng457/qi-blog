import type { RoomGoal } from '@/api/room'
import type { Needs } from './brain'

export type Plan = {
  steps: RoomGoal[]
  index: number
  manual: boolean
  state: 'running' | 'waiting' | 'paused' | 'done' | 'cancelled'
  day: string
}

export function evening(s: Needs, night: boolean, rainy: boolean): RoomGoal[] {
  const breakTime = rainy ? 'window' : 'sofa'
  if (s.energy < 28) return ['water', 'bed']
  if (s.hunger >= 60) return ['fridge', breakTime, night ? 'bed' : 'bookshelf']
  if (night) return ['stretch', breakTime, 'bed']
  return ['desk', 'water', breakTime]
}

export function readPlan(raw: unknown, valid: (id: RoomGoal) => boolean): Plan | undefined {
  const plan = raw as Plan
  if (
    !plan ||
    !Array.isArray(plan.steps) ||
    !plan.steps.length ||
    plan.steps.length > 4 ||
    !plan.steps.every(valid) ||
    !Number.isInteger(plan.index) ||
    plan.index < 0 ||
    plan.index > plan.steps.length ||
    typeof plan.day !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(plan.day) ||
    !['running', 'waiting', 'paused', 'done', 'cancelled'].includes(plan.state)
  )
    return
  return {
    steps: [...plan.steps],
    index: plan.index,
    manual: plan.manual === true,
    day: plan.day,
    state:
      plan.state === 'cancelled'
        ? 'cancelled'
        : plan.index === plan.steps.length
          ? 'done'
          : plan.state === 'paused'
            ? 'paused'
            : 'waiting',
  }
}

export function checkpoint(plan: Plan | undefined, goal: RoomGoal) {
  if (!plan || !['running', 'waiting'].includes(plan.state) || plan.steps[plan.index] !== goal) return
  plan.index++
  if (plan.index === plan.steps.length) plan.state = 'done'
}
