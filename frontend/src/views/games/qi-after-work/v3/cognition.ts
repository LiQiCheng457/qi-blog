import type { RoomGoal, RoomSpotId } from '@/api/room'

export type Episode = { goal: RoomGoal; day: string; rain: boolean }
const familiar = {
  window: { phrase: '看窗外', topic: /窗边|看雨|听雨|看星星/ },
  sofa: { phrase: '听歌', topic: /音乐|听歌|听音乐/ },
  bookshelf: { phrase: '翻相册', topic: /摄影|照片|相册/ },
  desk: { phrase: '写代码', topic: /编程|写代码/ },
} as const

export function restoreEpisodes(raw: unknown, valid: (goal: RoomGoal) => boolean): Episode[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (e) =>
        e &&
        typeof e.goal === 'string' &&
        valid(e.goal) &&
        typeof e.day === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(e.day) &&
        typeof e.rain === 'boolean',
    )
    .slice(0, 30)
    .map(({ day, goal, rain }) => ({ day, goal, rain }))
}

export function preferences(notes: string[], episodes: Episode[], rain: boolean) {
  const result: Partial<Record<RoomSpotId, number>> = {}
  for (const key of Object.keys(familiar) as (keyof typeof familiar)[]) {
    const topic = familiar[key].topic
    const preference = [...notes]
      .reverse()
      .find(
        (note) =>
          /^我(?:最|很|不再|不|现在不)?喜欢/.test(note) &&
          (topic.test(note) || (key === 'window' && rain && /下雨|雨天/.test(note))),
      )
    const days = new Set(
      episodes
        .slice(0, 16)
        .filter((e) => e.goal === key)
        .map((e) => e.day),
    )
    if (preference && /不(?:再)?喜欢/.test(preference)) result[key] = -24
    else if (preference || days.size >= 2) result[key] = Math.min(24, (preference ? 15 : 0) + days.size * 5)
  }
  return result
}

export function recallInvite(
  episodes: Episode[],
  rain: boolean,
  avoid: string,
  bias: ReturnType<typeof preferences>,
) {
  for (const e of episodes.slice(0, 12)) {
    if (!Object.prototype.hasOwnProperty.call(familiar, e.goal) || e.goal === avoid) continue
    const goal = e.goal as keyof typeof familiar
    if ((bias[goal] ?? 0) < 0 || goal === 'desk') continue
    const phrase = familiar[goal].phrase
    return {
      goal,
      line:
        goal === 'window' && rain && e.rain
          ? '又下雨了，像上次那样去窗边？'
          : '上次一起' + phrase + '了。再来吗？',
    }
  }
}

export function noteKey(note: string) {
  if (/^(以后叫我|可以叫我|叫我|我的昵称是)/.test(note)) return 'nickname'
  const match = note.match(/^我(?:最|很|不再|不|现在不)?喜欢(.+?)了?[。！]?$/)
  return match ? 'like:' + match[1].trim().toLowerCase() : ''
}

export function reviseNotes(notes: string[], text: string, index: number) {
  const key = noteKey(text)
  return [...notes.filter((n, i) => i !== index && n !== text && !(key && noteKey(n) === key)), text]
}
