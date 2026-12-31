import type { RoomGoal } from '@/api/room'

export const fruits = ['strawberry', 'grapes', 'watermelon'] as const
export type Fruit = (typeof fruits)[number]
export const foodNames = { strawberry: '草莓', grapes: '葡萄', watermelon: '西瓜' }
export const isFruit = (id: RoomGoal): id is Fruit => fruits.some((f) => f === id)

export const parcels = [
  {
    title: '莓果小箱',
    description: '，另有草莓 ×2',
    pose: 22,
    extras: { strawberry: 2, grapes: 0, watermelon: 0 },
    line: '草莓放在最上面，一颗都没压坏。',
  },
  {
    title: '夏日拼箱',
    description: '，另有葡萄和西瓜',
    pose: 23,
    extras: { strawberry: 0, grapes: 1, watermelon: 1 },
    line: '西瓜和葡萄，刚好够两顿。',
  },
  {
    title: '橘子小箱',
    description: '',
    pose: 15,
    extras: { strawberry: 0, grapes: 0, watermelon: 0 },
    line: '是橘子。连纸箱都有香味。',
  },
] as const

export const chapters = [
  {
    goal: 'door',
    title: '没有署名的信',
    hint: '纸箱底下好像藏着什么。',
    cta: '去拆包裹',
    discovery: '箱底有半张星图，背面写着「去年的秋天」。',
  },
  {
    goal: 'bookshelf',
    title: '相册里的秋天',
    hint: '在书架上找找去年的照片。',
    cta: '翻开相册',
    discovery: '另一半星图夹在旧照片里，两条线都指向窗边。',
  },
  {
    goal: 'window',
    title: '寄给明天的我',
    hint: '拿着拼好的星图，去窗边看看。',
    cta: '去窗边',
    discovery: '星图对准窗框，背面浮出一行字：「记得抬头。——去年的祁」',
  },
] as const

export function localDay(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

export function freshWorld() {
  return {
    stock: { strawberry: 0, grapes: 0, watermelon: 0 },
    delivery: 0,
    monitor: false,
    photo: false,
    dates: [] as string[],
    displayCard: false,
  }
}
export type World = ReturnType<typeof freshWorld>

export function restoreWorld(raw: unknown): World {
  const w = freshWorld()
  if (!raw || typeof raw !== 'object') return w
  const data = raw as Partial<World>
  for (const f of fruits) {
    const n = data.stock?.[f]
    if (typeof n === 'number' && Number.isInteger(n)) w.stock[f] = Math.min(3, Math.max(0, n))
  }
  if (typeof data.delivery === 'number' && parcels[data.delivery]) w.delivery = data.delivery
  w.monitor = data.monitor === true
  w.photo = data.photo === true
  if (Array.isArray(data.dates)) {
    for (const day of data.dates.slice(0, chapters.length)) {
      if (
        typeof day !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        day <= (w.dates[w.dates.length - 1] ?? '')
      )
        break
      w.dates.push(day)
    }
  }
  w.displayCard = w.dates.length === chapters.length && data.displayCard === true
  return w
}

export function availableChapter(w: World, day: string) {
  return day > (w.dates[w.dates.length - 1] ?? '') ? chapters[w.dates.length] : undefined
}

// Only call after the final animation completes. Walking and opening the
// fridge never change stock, and background activity cannot advance the story.
export function finishWorld(w: World, goal: RoomGoal, manual: boolean, day: string) {
  const chapter = availableChapter(w, day)
  if (goal === 'door') {
    const parcel = parcels[w.delivery]
    for (const f of fruits) w.stock[f] = Math.min(3, w.stock[f] + parcel.extras[f])
    w.delivery = (w.delivery + 1) % parcels.length
  }
  if (isFruit(goal)) w.stock[goal] = Math.max(0, w.stock[goal] - 1)
  if (goal === 'desk') w.monitor = true
  if (goal === 'bed') w.monitor = false
  if (goal === 'bookshelf') w.photo = true
  if (manual && chapter?.goal === goal) {
    w.dates.push(day)
    if (w.dates.length === chapters.length) w.displayCard = true
    return chapter
  }
}
