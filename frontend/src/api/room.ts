import { getToken } from './client'
export type RoomSpotId = 'window' | 'fridge' | 'sofa' | 'desk' | 'bookshelf' | 'bed' | 'door'
export type RoomGoal =
  | 'strawberry'
  | 'grapes'
  | 'watermelon'
  | RoomSpotId
  | 'water'
  | 'note'
  | 'stretch'
  | 'yawn'
  | 'think'
export type Turn = { role: 'user' | 'assistant'; content: string }
export type Profile = {
  userId: number
  version: number
  enabled: boolean
  notes: string[]
  snapshot: Record<string, unknown>
}

const base = (import.meta.env.VITE_API_BASE ?? 'http://localhost:8000') + '/api/room/'

// Bind each request to the same Pinia session as the rendered room, even if
// another tab replaces localStorage while we are playing.
async function request(path: string, token: string, data?: object, signal?: AbortSignal) {
  const res = await fetch(base + path, {
    method: data ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: data ? JSON.stringify(data) : undefined,
    signal,
    cache: 'no-store',
  })
  if (!res.ok) {
    const error = await res.json().catch(() => ({}))
    throw new Error(typeof error.detail === 'string' ? error.detail : '暂时没接通信号')
  }
  return res
}

export const roomApi = {
  async chatStream(
    data: { spotId: RoomSpotId; actionId?: string; message?: string },
    onChunk: (chunk: string) => void,
  ) {
    const token = getToken()
    const response = await fetch(base + 'chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        scene_id: 'after-work',
        spot_id: data.spotId,
        action_id: data.actionId,
        message: data.message ?? '',
      }),
    })

    if (!response.ok || !response.body) {
      const error = await response.json().catch(() => ({ detail: response.statusText }))
      throw new Error(error.detail ?? '请求失败')
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      onChunk(decoder.decode(value, { stream: true }))
    }
  },

  async load(token: string): Promise<Profile> {
    return (await request('profile', token, undefined, AbortSignal.timeout(5000))).json()
  },
  async save(token: string, data: Partial<Profile>): Promise<{ version: number }> {
    return (await request('profile', token, data)).json()
  },
  async diary(token: string, lines: string[], signal: AbortSignal): Promise<{ prose: string }> {
    return (await request('diary', token, { lines }, signal)).json()
  },
  async talk(
    token: string,
    data: { message: string; context: object; history: Turn[]; use_memory: boolean },
    signal: AbortSignal,
    onText: (text: string) => void,
  ) {
    const res = await request('talk', token, data, signal)
    if (!res.body) throw new Error('没有收到回复')
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    let pending = ''
    let goals: RoomGoal[] = []
    let stop = false
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      const lines = (pending + value).split('\n')
      pending = lines.pop()!
      for (const line of lines) {
        const item = JSON.parse(line)
        if (item.error) throw new Error(item.error)
        if (item.action) goals = [item.action]
        if (Array.isArray(item.plan)) goals = item.plan
        if (item.stop === true) stop = true
        if (item.text) onText(item.text)
      }
    }
    if (pending) throw new Error('回复中断了')
    return { goals, stop }
  },
}
