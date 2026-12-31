import { duration, readSleep, restAt, type Sleep } from './timing'
import { evening, checkpoint, type Plan } from './planner'
import { preferences, recallInvite, type Episode } from './cognition'
import {
  freshWorld,
  localDay,
  finishWorld,
  isFruit,
  foodNames,
  fruits,
  parcels,
  chapters,
  availableChapter,
  type Fruit,
} from './world'
import {
  moments,
  isMoment,
  readNote,
  interlude,
  type Story,
  type Moment,
  provision,
  routine,
  type DiaryEntry,
} from './routines'
import { advance, complete, decide, feeling, initialNeeds } from './brain'
import { onMounted, onUnmounted, reactive, ref } from 'vue'
import type { RoomSpotId, RoomGoal } from '@/api/room'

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
    action: '看窗外',
    line: '云也下班了，飘得真慢。',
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

// Cells 0–5 use qi.webp, 6–11 actions.webp, 12–17 moments.png.
const poses: Record<RoomSpotId, number> = {
  door: 15,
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
  finish?: RoomGoal
  manual?: boolean
  jump?: boolean
  scene?: RoomSpotId
  carry?: boolean
  fruit?: Fruit
}
export function goalName(goal: RoomGoal) {
  return isMoment(goal) ? moments[goal].name : places[goal].name
}

export function useLife(
  reward: (id: RoomSpotId | Fruit, detail: string) => void,
  follow: (x: number, force?: boolean) => void,
) {
  const initial = () => ({
    x: 46,
    y: 85,
    pose: 3,
    left: false,
    open: false,
    scene: undefined as RoomSpotId | undefined,
    target: undefined as RoomSpotId | undefined,
    parcel: false,
    carry: false,
    fruit: undefined as Fruit | undefined,
    petting: false,
    label: '晒着太阳',
  })
  const qi = reactive(initial())
  const needs = reactive(initialNeeds())
  const episodes = ref<Episode[]>([])
  const activeMemory = ref(false)
  const confirmed = ref<string[]>([])
  let sessionEvents: string[] = []
  let lastInvite = ''
  let motivation = ''
  function forgetContext() {
    lastInvite = ''
    motivation = ''
    sessionEvents = []
    invitation.value = undefined
    bubble.value = ''
  }
  const world = reactive(freshWorld())
  const today = ref(localDay())
  const discovery = ref('')
  let discoveryTime = 0
  const events = ref<string[]>([])
  const chatter = ref(true)
  const invitation = ref<RoomSpotId>()
  const diary = ref<DiaryEntry[]>([])
  const remaining = ref<RoomGoal[]>([])
  const plan = ref<Plan>()
  const sleep = ref<Sleep>()
  function applyRest() {
    if (!sleep.value) return
    const result = restAt(sleep.value, Date.now())
    needs.energy = result.energy
    needs.hunger = result.hunger
    return result.elapsed
  }
  function restoreSleep(raw: unknown) {
    const saved = readSleep(raw, Date.now())
    if (sleep.value) {
      queue = []
      elapsed = 0
      remaining.value = []
      Object.assign(qi, initial())
    }
    sleep.value = saved
    if (!saved) return
    const p = plan.value
    if (saved.scheduled && p?.state === 'waiting' && p.steps[p.index] === 'bed') {
      p.state = 'running'
      remaining.value = p.steps.slice(p.index + 1)
    }
    const { x, y } = places.bed
    const label = saved.ms >= 600000 ? '熟睡中' : '小睡中'
    Object.assign(qi, { x, y, pose: 11, label, scene: 'bed', target: 'bed' })
    origin = { x, y }
    queue = [{ x, y, ms: saved.ms, pose: 11, label, finish: 'bed', manual: saved.manual, scene: 'bed' }]
    elapsed = applyRest() ?? 0
    world.monitor = false
    follow(x, true)
  }
  function wake() {
    if (!sleep.value) return
    cancel()
    say('醒啦。先伸个懒腰。')
    queue.push({ x: qi.x, y: 76, ms: 2200, pose: 12, label: '伸懒腰' })
  }
  function interrupt() {
    if (plan.value?.state === 'running') plan.value.state = sleep.value ? 'paused' : 'waiting'
  }
  function resumePlan() {
    const p = plan.value
    if (!p || !['waiting', 'paused'].includes(p.state)) return
    revision++
    p.state = 'running'
    const [first, ...tail] = provision(p.steps.slice(p.index), needs.oranges)
    remaining.value = tail
    motivation = '接着完成之前的下班计划'
    begin(first, p.manual)
  }
  function pausePlan() {
    if (!plan.value) return
    const running = plan.value.state === 'running'
    plan.value.state = 'paused'
    if (running) cancel()
  }
  function discardPlan() {
    if (!plan.value) return
    const running = plan.value.state === 'running'
    plan.value.state = 'cancelled'
    if (running) cancel()
  }
  function startEvening() {
    run(evening(needs, night.value, rainy.value), false, '根据现在的精力、天气和时间安排下班后的活动', true)
  }
  const story = ref<Story>()
  let sinceIncident = 0
  let choiceTime = 0
  function clearStory() {
    story.value = undefined
    choiceTime = 0
  }
  const rainy = ref(false)
  let weatherTimer = 80
  let lastPet = -1
  function changeWeather() {
    rainy.value = !rainy.value
    weatherTimer = rainy.value ? 75 : 150
    if (qi.scene === 'window') {
      qi.label = rainy.value ? '听雨' : places.window.action
      if (queue[0]?.finish === 'window') queue[0].label = qi.label
      if (chatter.value) say(activityLine('window'))
    } else if (!story.value && !queue.length && chatter.value && qi.scene !== 'bed')
      say(rainy.value ? '下雨了。窗边的座位空着。' : '雨停了，玻璃还在滴答。')
  }
  function journal(detail: string) {
    const day = new Date().toLocaleDateString('zh-CN')
    if (diary.value[0]?.day !== day) diary.value.unshift({ day, lines: [] })
    diary.value = diary.value.slice(0, 7)
    const lines = diary.value[0].lines
    if (!lines.includes(detail)) lines.push(detail)
  }
  const recent: RoomSpotId[] = []
  let seconds = 0,
    cooldown = 45,
    revision = 0
  function reset() {
    revision++
    queue = []
    plan.value = undefined
    sleep.value = undefined
    remaining.value = []
    weatherTimer = 80
    rainy.value = false
    lastPet = -1
    clearStory()
    sinceIncident = 0
    lastLine.clear()
    recent.length = 0
    episodes.value = []
    forgetContext()
    events.value = []
    invitation.value = undefined
    diary.value = []
    awakeUntil = seconds = elapsed = affection = speech = 0
    cooldown = 45
    rest = 6500
    bubble.value = ''
    discovery.value = ''
    discoveryTime = 0
    Object.assign(world, freshWorld())
    Object.assign(qi, initial())
    Object.assign(needs, initialNeeds())
  }
  function context() {
    return {
      action: qi.label,
      motivation: queue.length ? motivation : '',
      energy: Math.round(needs.energy),
      hunger: Math.round(needs.hunger),
      weather: rainy.value ? 'rain' : 'clear',
      next: remaining.value,
      schedule: plan.value
        ? { state: plan.value.state, pending: plan.value.steps.slice(plan.value.index) }
        : undefined,
      note: story.value?.title,
      target: qi.target,
      location: qi.scene ?? (qi.pose === 14 ? 'fridge' : qi.pose === 16 ? 'desk' : 'floor'),
      night: night.value,
      emotion: sleep.value ? '睡着了' : feeling(needs),
      oranges: needs.oranges,
      pantry: world.stock,
      monitor: world.monitor || qi.scene === 'desk',
      photo: world.photo,
      postcard: world.displayCard,
      parcel: parcels[world.delivery].title,
      chapter: world.dates.length,
      clue: availableChapter(world, localDay())?.hint,
      events: sessionEvents.slice(0, 4),
    }
  }
  const paused = ref(false)
  const bubble = ref('')
  const night = ref(false)
  const light = ref<'自动' | '白天' | '夜晚'>('自动')
  function syncLight() {
    today.value = localDay()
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
  let awakeUntil = 0
  let elapsed = 0,
    affection = 0,
    rest = 6500,
    speech = 0,
    frame = 0,
    last = 0
  let origin = { x: 0, y: 0 }
  function say(line: string) {
    invitation.value = undefined
    bubble.value = line
    speech = 3400
  }
  function start(steps: Step[]) {
    if (sleep.value) {
      applyRest()
      awakeUntil = Date.now() + 60000
    }
    sleep.value = undefined
    clearStory()
    invitation.value = undefined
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
    interrupt()
    motivation = '玩家点了地面'
    revision++
    remaining.value = []
    start([walk(Math.min(94, Math.max(6, x)), Math.min(86, Math.max(77, y)))])
  }
  function run(
    goals: RoomGoal[],
    manual: boolean,
    reason = '自己选的休闲活动',
    schedule = manual && goals.length > 1,
  ) {
    motivation = manual ? '玩家刚安排的活动' : reason
    if (!goals.length || (sleep.value && goals[0] === 'bed' && goals.length === 1)) return
    if (manual) revision++
    interrupt()
    const steps = provision(goals, needs.oranges)
    if (schedule) {
      plan.value = { steps, index: 0, manual, state: 'running', day: localDay() }
      if (!manual) revision++
    }
    const [first, ...tail] = steps
    remaining.value = tail
    begin(first, manual)
  }
  function visit(id: RoomSpotId) {
    run([id], true)
  }
  function cancel() {
    if (plan.value?.state === 'running') plan.value.state = 'cancelled'
    motivation = ''
    revision++
    remaining.value = []
    start([])
    qi.pose = 0
    qi.label = '歇一会儿'
    rest = 8500
  }
  const lastLine = new Map<RoomSpotId, string>()
  function activityLine(id: RoomSpotId) {
    const extra = {
      fridge: needs.oranges === 1 ? '最后一颗，得慢慢吃。' : '橘子皮又断在最后一圈。',
      window: rainy.value ? '雨点在玻璃上跑接力。' : night.value ? '今天的星星值夜班。' : '这朵云长得像我。',
      door: remaining.value[0] === 'fridge' ? '橘子到货，今晚有着落了。' : '拆包裹比拆代码容易。',
      desk: remaining.value.length ? '写完这两行就收工。' : '这个分号怎么跑到这里了？',
      sofa: needs.energy < 45 ? '耳机戴好了，先闭会儿眼。' : '今天的低音听起来很软。',
      bookshelf: rainy.value ? '相册里倒是个晴天。' : '这张怎么只拍到了耳朵？',
      bed: needs.energy < 35 ? '剩余电量，够翻个身。' : '今天的待办只剩做梦。',
    }
    const fallback =
      id === 'window' && rainy.value
        ? '雨声比键盘声好听。'
        : id === 'window' && night.value
          ? '窗户上有两个月亮。'
          : id === 'fridge'
            ? '这一瓣，甜的。'
            : places[id].line
    const line = lastLine.get(id) === extra[id] ? fallback : extra[id]
    lastLine.set(id, line)
    return line
  }
  function playMoment(id: Moment, manual: boolean) {
    const { name, pose, ms, line, spot } = moments[id]
    const x = spot ? places[spot].x : qi.x
    const y = spot ? 77 : Math.max(76, qi.y)
    const steps: Step[] = []
    if (spot) steps.push(walk(x, y))
    else follow(x)
    if (isFruit(id)) {
      if (!world.stock[id]) {
        cancel()
        say(foodNames[id] + '吃完了。去小屋看看补给吧。')
        return
      }
      steps.push(
        { x, y, pose: 0, ms: 1500, open: true, label: '拿' + foodNames[id] },
        { ...walk(44, 76), carry: true, fruit: id },
        { x: 44, y: 58, pose: 0, ms: 380, jump: true, carry: true, fruit: id, label: '跳上去' },
        { x: 44, y: 58, pose, ms, line, label: name, scene: 'sofa', finish: id, manual, fruit: id },
      )
      start(steps)
      qi.target = 'fridge'
      return
    }
    if (id === 'water') steps.push({ x, y, pose: 0, open: true, ms: 1300, label: '取水杯' })
    if (id === 'note') steps.push({ x, y, pose: 17, ms: 1400, label: '找便签' })
    steps.push({ x, y, pose, ms, line, label: name, finish: id, manual })
    start(steps)
    qi.target = spot ?? undefined
  }
  function begin(id: RoomGoal, manual: boolean) {
    if (isMoment(id)) return playMoment(id, manual)
    const p = places[id]
    const steps = [walk(p.x, Math.max(76, p.y))]
    if (id === 'fridge') {
      steps.push(
        { x: p.x, y: p.y, ms: 1900, pose: 0, label: p.action, line: p.line, open: true },
        { ...walk(44, 76), carry: true },
      )
    }
    if (id === 'door')
      steps.push(
        { x: p.x, y: p.y, ms: 900, pose: 9, label: '取包裹' },
        { x: p.x, y: p.y, ms: 1900, pose: 6, scene: 'door', label: '解开绳结', line: '这个结有点固执。' },
      )
    if (id === 'bed' && qi.pose !== 13)
      steps.push({ x: p.x, y: 76, pose: 13, ms: 2200, label: '打哈欠', line: '困意到站了。' })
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
      ms: duration(id, needs, night.value, rainy.value),
      pose: poses[id],
      scene: id === 'fridge' ? 'sofa' : id,
      label:
        id === 'door'
          ? '拆快递'
          : id === 'fridge'
            ? '吃橘子'
            : id === 'window' && rainy.value
              ? '听雨'
              : p.action,
      finish: id,
      manual,
    })

    start(steps)
    qi.target = id
    qi.parcel = id === 'door'
  }
  function pet() {
    revision++
    needs.mood = Math.min(100, needs.mood + 8)
    const lines = ['耳机差点滑下去。', '嗯？刚才想到哪儿了？', '摸到一只下班的水豚。']
    lastPet = (lastPet + 1) % lines.length
    say(qi.pose === 5 || qi.pose === 11 ? '呼噜……' : lines[lastPet])
    affection = 1700
    qi.petting = true
    rest = 8000
  }
  function choose() {
    if (Date.now() < awakeUntil) {
      run([needs.hunger >= 60 && needs.oranges ? 'fridge' : 'window'], false, '刚醒，先清醒一下')
      return
    }
    const p = plan.value
    if (p?.state === 'waiting') {
      resumePlan()
      return
    }
    if (!p || (p.day !== localDay() && ['done', 'cancelled'].includes(p.state))) {
      startEvening()
      return
    }
    const snacks = fruits.filter((f) => world.stock[f] > 0)
    if (needs.hunger >= 60 && snacks.length && (needs.oranges === 0 || Math.random() < 0.5)) {
      run([snacks[Math.floor(Math.random() * snacks.length)]], false, '饿了，冰箱里还有水果')
      return
    }
    const event = interlude(needs, sinceIncident)
    if (event) sinceIncident = 0
    const bias = activeMemory.value ? preferences(confirmed.value, episodes.value, rainy.value) : {}
    // Compare the same roll with and without personalization to explain a real change.
    const rolls = Object.keys(places).map(() => Math.random())
    let i = 0
    const goal = decide(needs, night.value, recent, () => rolls[i++], bias)
    i = 0
    const baseline = decide(needs, night.value, recent, () => rolls[i++])
    const reason = event
      ? '忙了一会，换个活动'
      : baseline !== goal
        ? '参考了玩家确认的偏好和近期安排'
        : goal === 'bed'
          ? night.value
            ? '夜深了，准备休息'
            : '想补充精力'
          : goal === 'door'
            ? '橘子吃完了，去取补给'
            : goal === 'fridge'
              ? '想吃点东西'
              : '根据当前精力和心情选的活动'
    run(event ?? routine(goal, needs, night.value, rainy.value), false, reason)
  }
  function respond(goals: RoomGoal[]) {
    invitation.value = undefined
    needs.social = 0
    cooldown = 200
    if (goals.length) run(goals, true)
  }
  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const dt = Math.min(60, now - last)
    last = now
    if (paused.value || document.hidden) return
    if (discoveryTime > 0 && (discoveryTime -= dt) <= 0) discovery.value = ''
    seconds += dt
    if (seconds >= 1000) {
      if (sleep.value) applyRest()
      else advance(needs, 1, queue[0]?.finish)
      if (--weatherTimer <= 0) changeWeather()
      seconds -= 1000
      if (
        --cooldown <= 0 &&
        chatter.value &&
        !speech &&
        !queue.length &&
        !story.value &&
        needs.social >= 55 &&
        qi.scene !== 'bed'
      ) {
        const hungry = needs.hunger > 65 && needs.oranges > 0
        say(
          hungry
            ? '要不要去看看冰箱？'
            : rainy.value
              ? '一起去听雨吗？'
              : night.value
                ? '一起去窗边看星星吗？'
                : '想翻翻旧相册吗？',
        )
        invitation.value = hungry ? 'fridge' : rainy.value || night.value ? 'window' : 'bookshelf'
        if (!hungry && activeMemory.value) {
          const invite = recallInvite(
            episodes.value,
            rainy.value,
            lastInvite,
            preferences(confirmed.value, episodes.value, rainy.value),
          )
          if (invite) {
            say(invite.line)
            invitation.value = lastInvite = invite.goal
          }
        }
        speech = 7500
        rest = Math.max(rest, speech)
        cooldown = 190
        needs.social = 0
      }
    }
    if (speech > 0 && (speech -= dt) <= 0) {
      bubble.value = ''
      invitation.value = undefined
    }
    if (affection > 0) {
      affection -= dt
      if (affection <= 0) qi.petting = false
      return
    }
    if (story.value) {
      choiceTime -= dt
      if (choiceTime <= 0) {
        const [first, second] = story.value.options
        run([needs.energy < 28 || Math.random() < 0.5 ? first : second], false)
      }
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
      qi.fruit = step.fruit
      qi.scene = step.scene
      if (step.scene === 'door') qi.parcel = false
      if (step.finish && !isMoment(step.finish)) {
        if (step.finish === 'window') step.label = rainy.value ? '听雨' : places.window.action
        step.line = activityLine(step.finish)
        if (step.finish === 'door') {
          step.pose = parcels[world.delivery].pose
          step.line = parcels[world.delivery].line
        }
      }
      if (step.finish === 'bed') {
        if (!sleep.value) {
          step.ms = duration('bed', needs, night.value, rainy.value)
          sleep.value = {
            start: Date.now(),
            ms: step.ms,
            energy: needs.energy,
            hunger: needs.hunger,
            manual: !!step.manual,
            scheduled: plan.value?.state === 'running',
          }
          world.monitor = false
        } else step.line = undefined
        step.label = sleep.value.ms >= 600000 ? '熟睡中' : '小睡中'
      }
      qi.label = step.label
      if (step.line && (chatter.value || queue.some((s) => s.manual))) say(step.line)
    }
    elapsed = sleep.value ? Math.max(1, Date.now() - sleep.value.start) : elapsed + dt
    const t = Math.min(1, elapsed / step.ms)
    qi.pose = step.pose === 1 ? 1 + (Math.floor(elapsed / 200) % 2) : step.pose
    qi.x = origin.x + (step.x - origin.x) * t
    qi.y = origin.y + (step.y - origin.y) * t - (step.jump ? Math.sin(t * Math.PI) * 5 : 0)
    // Keep the open door and the character in the same portrait frame.
    if (step.open) follow(19)
    else if (step.pose === 1) follow(qi.x)
    if (t === 1) {
      if (step.finish) {
        const id = step.finish
        if (id === 'bed') {
          applyRest()
          sleep.value = undefined
        }
        checkpoint(plan.value, id)
        complete(needs, id)
        if (!isMoment(id)) {
          recent.unshift(id)
          recent.length = Math.min(3, recent.length)
          sinceIncident++
        } else sinceIncident = 0
        today.value = localDay()
        const parcel = parcels[world.delivery]
        const detail =
          id === 'fridge'
            ? '在沙发吃了橘子'
            : id === 'door'
              ? '拆开' + parcel.title
              : id === 'bed'
                ? places.bed.action
                : step.label
        const chapter = finishWorld(world, id, !!step.manual, today.value)
        if (chapter) {
          discovery.value = chapter.discovery
          discoveryTime = 7500
          if (world.dates.length === chapters.length) {
            queue.push({ x: qi.x, y: qi.y, pose: 21, ms: 6000, label: '找到星光明信片', manual: step.manual })
            journal('找到星光明信片')
          }
        }
        sessionEvents = [detail, ...sessionEvents].slice(0, 4)
        if (step.manual && activeMemory.value) {
          episodes.value = [
            { goal: id, day: today.value, rain: rainy.value },
            ...episodes.value.filter((e) => e.goal !== id || e.day !== today.value),
          ].slice(0, 30)
        }
        journal(detail)
        events.value = [detail, ...events.value].slice(0, 6)
        if (id === 'desk' && remaining.value.length) world.monitor = false
        if (step.manual && (!isMoment(id) || isFruit(id))) reward(id, detail)
        if (id === 'note' && !remaining.value.length) {
          story.value = readNote(rainy.value, needs.energy)
          choiceTime = 12000
          if (step.manual || chatter.value) {
            say('「' + story.value.title + '」')
            speech = choiceTime
          }
        }
      }
      queue.shift()
      elapsed = 0
      if (!queue.length) {
        const next = remaining.value.shift()
        if (step.finish === 'bed' && !next) {
          start([{ x: qi.x, y: 76, ms: 2600, pose: 12, label: '伸懒腰', line: '睡饱了，伸个懒腰。' }])
          return
        }
        if (next) {
          begin(next, !!step.manual)
          if (step.manual || chatter.value) {
            say(step.finish === 'desk' ? '保存，收起窗口。下班。' : '接下来，' + goalName(next) + '。')
          }
          return
        }
        if (step.finish && isMoment(step.finish) && !story.value) {
          qi.pose = 0
          qi.target = undefined
          qi.label = '歇一会儿'
        }
        if (step.pose === 21) {
          qi.pose = poses.window
          qi.scene = 'window'
          qi.label = rainy.value ? '听雨' : '看窗外'
        } else if (step.pose === 1 || !step.finish) {
          qi.pose = 0
          qi.label = '四处看看'
        }
        if (step.open) qi.open = false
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
  return {
    plan,
    resumePlan,
    sleep,
    restoreSleep,
    wake,
    pausePlan,
    discardPlan,
    startEvening,
    world,
    today,
    discovery,
    episodes,
    activeMemory,
    confirmed,
    forgetContext,
    story,
    invitation,
    rainy,
    changeWeather,
    remaining,
    cancel,
    diary,
    needs,
    events,
    chatter,
    reset,
    context,
    respond,
    revision: () => revision,
    qi,
    night,
    light,
    cycleLight,
    paused,
    bubble,
    floor,
    visit,
    pet,
  }
}
