import type { RoomGoal, RoomSpotId } from '@/api/room'
import type { Needs } from './brain'

export interface DiaryEntry {
  day: string
  lines: string[]
  prose?: string
}

// Only the first goal comes from utility scoring. Each follow-up has a reason.
export function routine(first: RoomSpotId, s: Needs, night: boolean, rainy: boolean): RoomSpotId[] {
  if (first === 'door' && !s.oranges) return ['door', 'fridge']
  if (first === 'desk') {
    if (s.hunger >= 45) return ['desk', 'fridge']
    return ['desk', rainy ? 'window' : 'sofa']
  }
  if (first === 'fridge' && night && s.energy < 45) return ['fridge', 'bed']
  if (first === 'bookshelf' && rainy) return ['bookshelf', 'window']
  return [first]
}

export function provision(goals: RoomGoal[], oranges: number) {
  const steps: RoomGoal[] = []
  for (const goal of goals) {
    if (goal === 'fridge' && !oranges) {
      steps.push('door')
      oranges = 3
    }
    if (goal === 'door') oranges = 3
    if (goal === 'fridge') oranges--
    steps.push(goal)
  }
  return steps
}

// Keep candidates verbatim, local and editable. Never infer a personal fact
// from another speaker, a question, or a transient mood.
export function candidate(message: string, notes: string[]) {
  if (/[？?]|电话|地址|密码|账号|邮箱|学校|住在|身份证|手机号|@|\d{5}/.test(message)) return ''
  const fact = message
    .split(/[。！!；;，,]/)
    .map((s) => s.trim())
    .find((s) =>
      /^(?:我(?:很喜欢|喜欢|不再喜欢|现在不喜欢|不喜欢|最喜欢|最近在学|正在学|最近在做)|以后叫我|可以叫我).{1,32}$/.test(
        s,
      ),
    )
  return fact && !notes.includes(fact) ? fact : ''
}

export const moments = {
  strawberry: { name: '吃草莓', pose: 18, ms: 5200, line: '这一颗长得像颗心。', spot: 'fridge' },
  grapes: { name: '吃葡萄', pose: 19, ms: 5200, line: '一颗一颗，慢慢吃。', spot: 'fridge' },
  watermelon: { name: '吃西瓜', pose: 20, ms: 5200, line: '冰过的夏天，咔嚓。', spot: 'fridge' },
  stretch: { name: '伸懒腰', pose: 12, ms: 3400, line: '把自己拉长两厘米。', spot: null },
  yawn: { name: '打哈欠', pose: 13, ms: 3100, line: '啊——刚才说到哪了？', spot: null },
  water: { name: '喝水', pose: 14, ms: 5200, line: '给脑子加点水。', spot: 'fridge' },
  note: { name: '看便签', pose: 16, ms: 3900, line: '昨天的我留了张便签。', spot: 'desk' },
  think: { name: '想事情', pose: 17, ms: 4300, line: '想起来了。我刚才在发呆。', spot: null },
} as const
export type Moment = keyof typeof moments
export function isMoment(goal: RoomGoal): goal is Moment {
  return Object.prototype.hasOwnProperty.call(moments, goal)
}

export interface Story {
  title: string
  options: [RoomGoal, RoomGoal]
}
export function readNote(rainy: boolean, energy: number, random = Math.random): Story {
  if (energy < 28) return { title: '今天早点收工。', options: ['bed', 'sofa'] }
  if (rainy) return { title: '下雨天，找点安静的事。', options: ['window', 'bookshelf'] }
  if (random() < 0.5) return { title: '别忘了照顾一下自己。', options: ['water', 'stretch'] }
  return { title: '今晚给自己留十分钟。', options: ['think', 'sofa'] }
}

// Interleave small incidents with utility decisions without delaying urgent needs.
export function interlude(s: Needs, since: number, random = Math.random): RoomGoal[] | undefined {
  if (s.hunger >= 78 || s.energy < 25 || since < 2) return
  if (since < 4 && random() > 0.5) return
  const roll = random()
  if (roll < 0.45) return ['note']
  if (roll < 0.75) return ['stretch', 'water']
  return ['think', 'bookshelf']
}
