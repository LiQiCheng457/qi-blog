import { onMounted, onUnmounted, reactive, ref } from 'vue'
import type { RoomSpotId } from '@/api/room'

// Coordinates are percentages of the uncropped illustration. Seats have a separate floor approach.
export const places = {
  door: {
    name: '门口',
    box: [1, 18, 13, 48],
    x: 9,
    y: 77,
    action: '收快递',
    line: '包裹到了，先留着纸箱。',
    loot: ['parcel', 'backpack', 'mystery-box'],
  },
  fridge: {
    name: '冰箱',
    box: [14, 42, 11, 26],
    x: 26,
    y: 77,
    action: '拿橘子',
    line: '挑一个最圆的。',
    loot: ['orange', 'watermelon', 'strawberry', 'grapes'],
  },
  sofa: {
    name: '沙发',
    box: [25, 44, 37, 24],
    x: 44,
    y: 58,
    action: '戴上耳机',
    line: '这段旋律，像橘子汽水。',
    loot: ['headphones'],
  },
  window: {
    name: '窗边',
    box: [30, 7, 32, 36],
    x: 47,
    y: 58,
    action: '听窗外的雨',
    line: '雨点在玻璃上赛跑呢。',
    loot: ['star-fruit'],
  },
  desk: {
    name: '书桌',
    box: [62, 33, 23, 36],
    x: 73,
    y: 59,
    action: '写两行代码',
    line: '最后两行，真的。',
    loot: ['keyboard', 'notepad'],
  },
  bookshelf: {
    name: '书架',
    box: [64, 9, 18, 22],
    x: 67,
    y: 77,
    action: '翻相册',
    line: '找到了去年秋天的照片。',
    loot: ['photo', 'trophy'],
  },
  bed: {
    name: '小床',
    box: [85, 41, 15, 32],
    x: 93,
    y: 55,
    action: '睡一觉',
    line: '枕头说它想我了。',
    loot: ['sleep-pillow'],
  },
} satisfies Record<
  RoomSpotId,
  { name: string; box: number[]; x: number; y: number; action: string; line: string; loot: string[] }
>

// Cells 0–5 use qi.webp and 6–11 use actions.webp.
const poses: Record<RoomSpotId, number> = {
  door: 6,
  sofa: 7,
  bookshelf: 8,
  desk: 9,
  window: 9,
  bed: 11,
  fridge: 4,
}
type Step = {
  x: number
  y: number
  ms: number
  pose: number
  label: string
  line?: string
  open?: boolean
  finish?: RoomSpotId
  jump?: boolean
  scene?: RoomSpotId
  carry?: boolean
}
export function useLife(reward: (id: RoomSpotId) => void, follow: (x: number) => void) {
  const qi = reactive({
    x: 46,
    y: 85,
    pose: 3,
    left: false,
    open: false,
    scene: undefined as RoomSpotId | undefined,
    target: undefined as RoomSpotId | undefined,
    parcel: false,
    carry: false,
    petting: false,
    label: '晒着太阳',
    spot: 'sofa' as RoomSpotId,
  })
  const paused = ref(false)
  const bubble = ref('')
  const night = ref(false)
  const light = ref<'自动' | '白天' | '夜晚'>('自动')
  function syncLight() {
    const h = new Date().getHours()
    night.value = light.value === '自动' ? h >= 19 || h < 6 : light.value === '夜晚'
  }
  syncLight()
  qi.label = night.value ? '看星星' : '晒着太阳'
  function cycleLight() {
    light.value =
      light.value === '自动' ? (night.value ? '白天' : '夜晚') : light.value === '白天' ? '夜晚' : '自动'
    syncLight()
  }
  let queue: Step[] = []
  let elapsed = 0,
    affection = 0,
    rest = 6500,
    speech = 0,
    frame = 0,
    last = 0
  let origin = { x: 0, y: 0 }
  function say(line: string) {
    bubble.value = line
    speech = 3400
  }
  function start(steps: Step[]) {
    queue = steps
    elapsed = 0
    bubble.value = ''
    qi.open = false
    qi.scene = undefined
    qi.target = undefined
    qi.parcel = qi.carry = qi.petting = false
    affection = 0
    if (qi.y < 72) queue.unshift({ x: qi.x, y: 76, pose: 0, ms: 350, label: '起身' })
  }
  function walk(x: number, y: number): Step {
    return { x, y, pose: 1, ms: 0, label: '慢慢走' }
  }
  function floor(x: number, y: number) {
    start([walk(Math.min(94, Math.max(6, x)), Math.min(86, Math.max(77, y)))])
  }
  function visit(id: RoomSpotId, manual = true) {
    const p = places[id]
    const steps = [walk(p.x, Math.max(76, p.y))]
    if (id === 'fridge') {
      steps.push(
        { x: p.x, y: p.y, ms: 1900, pose: 0, label: p.action, line: p.line, open: true },
        { ...walk(44, 76), carry: true },
      )
    }
    if (id === 'door') steps.push({ x: p.x, y: p.y, ms: 900, pose: 9, label: '取包裹' })
    const seat = id === 'fridge' ? places.sofa : p
    if (seat.y < 72)
      steps.push({
        x: seat.x,
        y: seat.y,
        ms: 380,
        pose: 0,
        label: '跳上去',
        jump: true,
        carry: id === 'fridge',
      })
    if (id === 'bed') steps.push({ x: p.x, y: p.y, ms: 1200, pose: 5, label: '钻进被窝' })
    steps.push({
      x: seat.x,
      y: seat.y,
      ms: id === 'bed' ? 22000 : id === 'fridge' ? 5500 : 7700,
      pose: poses[id],
      scene: id,
      label: id === 'fridge' ? '吃橘子' : p.action,
      line: id === 'fridge' ? '这一瓣，甜的。' : p.line,
      finish: id,
    })
    qi.spot = id
    if (!manual) steps[steps.length - 1].finish = undefined
    start(steps)
    qi.target = id
    qi.parcel = id === 'door'
  }
  function pet() {
    say(qi.pose === 5 || qi.pose === 11 ? '呼噜…… ♡' : '再摸一下嘛。♡')
    affection = 1700
    qi.petting = true
    rest = 8000
  }
  function choose() {
    const pool: RoomSpotId[] = [
      'fridge',
      'sofa',
      'bed',
      'desk',
      'window',
      'bookshelf',
      'door',
      night.value ? 'bed' : 'fridge',
    ]
    const choices = pool.filter((id) => id !== qi.spot)
    visit(choices[Math.floor(Math.random() * choices.length)], false)
  }
  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const dt = Math.min(60, now - last)
    last = now
    if (paused.value || document.hidden) return
    if (speech > 0 && (speech -= dt) <= 0) bubble.value = ''
    if (affection > 0) {
      affection -= dt
      if (affection <= 0) qi.petting = false
      return
    }
    const step = queue[0]
    if (!step) {
      rest -= dt
      if (rest <= 0) choose()
      return
    }
    if (!elapsed) {
      origin = { x: qi.x, y: qi.y }
      if (step.pose === 1) {
        step.ms = Math.min(3100, Math.max(240, Math.hypot(step.x - qi.x, (step.y - qi.y) * 0.56) * 50))
        qi.left = step.x < qi.x
      }
      qi.open = !!step.open
      qi.carry = !!step.carry
      qi.scene = step.scene
      if (step.scene === 'door') qi.parcel = false
      qi.label = step.label
      if (step.line) say(step.line)
      if (step.finish) reward(step.finish)
    }
    elapsed += dt
    const t = Math.min(1, elapsed / step.ms)
    qi.pose = step.pose === 1 ? 1 + (Math.floor(elapsed / 200) % 2) : step.pose
    qi.x = origin.x + (step.x - origin.x) * t
    qi.y = origin.y + (step.y - origin.y) * t - (step.jump ? Math.sin(t * Math.PI) * 5 : 0)
    // Keep the open door and the character in the same portrait frame.
    if (step.open) follow(19)
    else if (step.pose === 1) follow(qi.x)
    if (t === 1) {
      queue.shift()
      elapsed = 0
      if (!queue.length) {
        if (step.pose === 1) {
          qi.pose = 0
          qi.label = '四处看看'
        }
        rest = 4500 + Math.random() * 6500
      }
    }
  }
  let timer: number
  onMounted(() => {
    frame = requestAnimationFrame(tick)
    timer = window.setInterval(syncLight, 60000)
  })
  onUnmounted(() => {
    cancelAnimationFrame(frame)
    clearInterval(timer)
  })
  return { qi, night, light, cycleLight, paused, bubble, floor, visit, pet }
}
