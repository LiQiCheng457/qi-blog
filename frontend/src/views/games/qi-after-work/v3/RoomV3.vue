<script setup lang="ts">
import { readPlan } from './planner'
import { restoreEpisodes, noteKey, reviseNotes, preferences } from './cognition'
import {
  chapters,
  localDay,
  availableChapter,
  restoreWorld,
  fruits,
  foodNames,
  isFruit,
  parcels,
  type Fruit,
} from './world'
import { isMoment, candidate, type DiaryEntry } from './routines'
import { computed, ref, watch, onMounted, onUnmounted, defineAsyncComponent, type Component } from 'vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { assetUrl } from '@/utils/assets'
import { useProfile } from './useProfile'
import { feeling, initialNeeds } from './brain'
import { roomApi, type Turn, type RoomGoal, type RoomSpotId } from '@/api/room'
import { useRoomState } from './useRoomState'
import { collectibleItems, achievementItems } from './collection'
import { places, useLife, goalName } from './life'

const route = useRoute()
// Optional local archive. A fresh checkout contains only V3.
const archive = import.meta.env.DEV
  ? Object.values(import.meta.glob<Component>('../../QiAfterWorkRoomView.vue', { import: 'default' }))[0]
  : undefined
const Legacy = archive && defineAsyncComponent(archive)
const legacy = computed(() => !!Legacy && route.query.version === '2')
const user = useUserStore()
const uid = computed(() => user.profile?.id)
const state = useRoomState(uid)
const { memories, discoveredItems, achievements } = state
const image = (file: string) => assetUrl('/games/qi-after-work/v3/' + file + '.webp')
const pantrySheet = assetUrl('/games/qi-after-work/v3/pantry.png')
const momentSheet = assetUrl('/games/qi-after-work/v3/moments.png')
const icon = (id: string) => assetUrl('/games/qi-after-work/v3/collectibles/' + id + '.png')
const viewport = ref<HTMLElement>()
const stage = ref<HTMLElement>()
const tabs = ['小屋', '装扮', '图鉴', '手记', '聊天'] as const
const panel = ref<(typeof tabs)[number]>()
const pages = ['计划', '记忆', '日记'] as const
const page = ref<(typeof pages)[number]>('计划')
const planStates = {
  running: '进行中',
  paused: '已暂停',
  waiting: '稍后继续',
  done: '已完成',
  cancelled: '已取消',
}
const shortcuts: [string, string, RoomGoal[]][] = [
  ['notepad', '看看便签', ['note']],
  ['parcel', '拆快递', ['door']],
  ['star-fruit', '伸懒腰，喝水', ['stretch', 'water']],
  ['headphones', '写完代码听歌', ['desk', 'sofa']],
  ['orange', '吃颗橘子再睡', ['fridge', 'bed']],
  ['photo', '翻相册，看窗外', ['bookshelf', 'window']],
]
const hats = ['原味', '橘子', '小草', '蝴蝶结']
const hat = ref(0)
const quiet = ref(false)
const hint = ref(true)
const question = ref(''),
  answer = ref(''),
  busy = ref(false)
const hatKey = computed(() => 'qi-hat:' + (uid.value ?? 'guest'))
watch(
  hatKey,
  () => {
    hat.value = Number(localStorage.getItem(hatKey.value)) || 0
    answer.value = question.value = ''
  },
  { immediate: true },
)
function wear(i: number) {
  hat.value = i
  localStorage.setItem(hatKey.value, String(i))
}
const found = ref<(typeof collectibleItems)[number]>()
let foundTimer: number
function reward(id: RoomSpotId | Fruit, detail: string) {
  const p = isFruit(id) ? places.fridge : places[id]
  const loot = isFruit(id) ? [id] : id === 'fridge' ? ['orange'] : p.loot
  const item = loot.find((key) => !discoveredItems.value.includes(key))
  if (item) {
    state.unlockItem(item)
    found.value = collectibleItems.find(([key]) => key === item)
    clearTimeout(foundTimer)
    foundTimer = window.setTimeout(() => {
      found.value = undefined
    }, 2800)
  }
  state.unlockAchievement('first-action')
  state.addMemory(p.name, detail + (item ? ' · 收到' + collectibleItems.find((c) => c[0] === item)?.[1] : ''))
}
let touched = 0
function follow(x: number, force = false) {
  const el = viewport.value
  if (!el || (!force && Date.now() - touched < 3500)) return
  const pos = (el.scrollWidth * x) / 100
  const offset = pos - el.scrollLeft - el.clientWidth / 2
  if (force || Math.abs(offset) > 2) el.scrollLeft += force ? offset : offset * 0.16
}
const life = useLife(reward, follow)
const {
  qi,
  night,
  light,
  cycleLight,
  paused,
  bubble,
  floor,
  visit,
  pet,
  needs,
  events,
  chatter,
  invitation,
  diary,
  rainy,
  world,
  today,
  discovery,
  remaining,
  story,
} = life
const chapter = computed(() => availableChapter(world, today.value))
const finished = computed(() => world.dates.length === chapters.length)
const talking = ref(false),
  note = ref(''),
  history = ref<Turn[]>([])
const suggestion = ref('')
const editIndex = ref(-1)
const { episodes, activeMemory, confirmed, plan } = life
function planAction(action: () => void) {
  action()
  panel.value = undefined
}
function goalLabel(goal: RoomGoal) {
  return goal === 'fridge' ? '吃橘子' : isMoment(goal) ? goalName(goal) : places[goal].action
}
function validGoal(id: RoomGoal) {
  return typeof id === 'string' && (isMoment(id) || Object.prototype.hasOwnProperty.call(places, id))
}
const writing = ref('')
const diaryError = ref('')
let diaryRequest: AbortController | undefined
let controller: AbortController | undefined
const lifeKey = computed(() => 'qi-life:' + (uid.value ?? 'guest'))
function snapshot() {
  return {
    sleep: life.sleep.value,
    plan: plan.value,
    episodes: episodes.value,
    savedAt: Date.now(),
    world,
    diary: diary.value,
    hat: hat.value,
    chatter: chatter.value,
    needs: { ...needs },
    events: events.value,
    discoveredItems: discoveredItems.value,
    achievements: achievements.value,
    memories: memories.value,
  }
}
function restore(data: Record<string, unknown>) {
  plan.value = readPlan(data.plan, validGoal)
  episodes.value = restoreEpisodes(data.episodes, validGoal)
  Object.assign(world, restoreWorld(data.world))
  const values = data.needs as ReturnType<typeof initialNeeds>
  for (const key of Object.keys(needs) as (keyof typeof needs)[]) {
    const n = values?.[key]
    if (Number.isFinite(n)) needs[key] = Math.max(0, Math.min(key === 'oranges' ? 3 : 100, Math.floor(n)))
  }
  if (Array.isArray(data.events))
    events.value = data.events.filter((e) => typeof e === 'string' && e.length <= 60).slice(0, 6)
  if (Array.isArray(data.diary))
    diary.value = data.diary
      .filter(
        (d) =>
          d &&
          typeof d.day === 'string' &&
          Array.isArray(d.lines) &&
          d.lines.every((line: unknown) => typeof line === 'string'),
      )
      .slice(0, 7)
  life.restoreSleep(data.sleep)
  if (!life.sleep.value && typeof data.savedAt === 'number') {
    const hours = Math.max(0, Math.min(8, (Date.now() - data.savedAt) / 3600000))
    needs.energy = Math.min(100, needs.energy + hours * 10)
    needs.hunger = Math.min(100, needs.hunger + hours * 4)
  }
  chatter.value = data.chatter !== false
  if (typeof data.hat === 'number' && hats[data.hat]) wear(data.hat)
  state.restore(data)
}
watch(
  lifeKey,
  () => {
    controller?.abort()
    controller = undefined
    diaryRequest?.abort()
    suggestion.value = writing.value = diaryError.value = ''
    editIndex.value = -1
    page.value = '计划'
    life.reset()
    busy.value = talking.value = false
    panel.value = found.value = undefined
    history.value = []
    note.value = ''
    state.load()
    try {
      restore(JSON.parse(localStorage.getItem(lifeKey.value) ?? '{}'))
    } catch {
      /* use defaults */
    }
  },
  { immediate: true },
)
const { loading, status, ready, editing, enabled, notes, update, sync } = useProfile(snapshot, restore)
watch(
  [enabled, ready, notes],
  () => {
    activeMemory.value = enabled.value && ready.value
    confirmed.value = activeMemory.value ? notes.value : []
  },
  { immediate: true },
)
const habit = computed(() =>
  activeMemory.value
    ? Object.entries(preferences(notes.value, episodes.value, rainy.value))
        .filter(([, score]) => score > 0)
        .map(([key]) => places[key as RoomSpotId].name)
        .join('、')
    : '',
)
const replaces = computed(() =>
  notes.value.findIndex((n) => !!noteKey(note.value.trim()) && noteKey(n) === noteKey(note.value.trim())),
)
function clearRecall() {
  life.forgetContext()
  history.value = []
  answer.value = suggestion.value = ''
}
async function forgetEpisode(i: number) {
  clearRecall()
  editing.value = true
  const owner = uid.value
  const previous = episodes.value
  episodes.value = previous.filter((_, index) => index !== i)
  await sync()
  if (owner === uid.value) {
    if (!ready.value) episodes.value = previous
    editing.value = false
  }
}
function editNote(index: number) {
  editIndex.value = index
  note.value = notes.value[index] ?? ''
  focusNote()
}
function saveNote() {
  const text = note.value.trim()
  if (!text || !ready.value || editing.value || busy.value) return
  const next = reviseNotes(notes.value, text, editIndex.value)
  if (next.length <= 12) changeNotes(next)
}
watch([life.sleep, events, hat, chatter, diary, world, () => JSON.stringify(plan.value)], () => {
  localStorage.setItem(
    lifeKey.value,
    JSON.stringify({
      needs,
      sleep: life.sleep.value,
      plan: plan.value,
      world,
      savedAt: Date.now(),
      diary: diary.value,
      events: events.value,
      chatter: chatter.value,
    }),
  )
  sync()
})
async function writeDiary(entry: DiaryEntry) {
  if (!user.token || writing.value || entry.prose) return
  const request = new AbortController()
  diaryRequest = request
  writing.value = entry.day
  diaryError.value = ''
  try {
    const { prose } = await roomApi.diary(user.token, [...entry.lines], request.signal)
    if (request.signal.aborted) return
    entry.prose = prose
    diary.value = [...diary.value]
  } catch (error) {
    if (!request.signal.aborted) diaryError.value = error instanceof Error ? error.message : '暂时写不成日记'
  } finally {
    if (diaryRequest === request) writing.value = ''
  }
}
function toggleMemory() {
  clearRecall()
  editIndex.value = -1
  note.value = ''
  update({ enabled: !enabled.value })
}
function changeNotes(next: string[]) {
  clearRecall()
  editIndex.value = -1
  note.value = ''
  update({ notes: next })
}
function reviewSuggestion() {
  editIndex.value = -1
  note.value = suggestion.value
  suggestion.value = ''
  panel.value = '手记'
  focusNote()
}
function focusNote() {
  page.value = '记忆'
  requestAnimationFrame(() => noteField.value?.focus())
}
const noteField = ref<HTMLInputElement>()
function openTab(tab: (typeof tabs)[number]) {
  today.value = localDay()
  if (tab === '聊天' && user.isLoggedIn) {
    talking.value = true
    hint.value = false
  } else panel.value = tab
}
watch(
  () => qi.target,
  () => {
    found.value = undefined
  },
)
watch([panel, legacy, loading], () => (paused.value = loading.value || !!panel.value || legacy.value), {
  immediate: true,
})
watch(
  legacy,
  () => {
    state.load()
    center()
  },
  { flush: 'post' },
)
const sleeping = computed(() => qi.pose === 5 || qi.pose === 11)
const pose = computed(() => (qi.petting && !sleeping.value ? 10 : qi.pose))
const walking = computed(() => pose.value === 1 || pose.value === 2)
const hatPos = [
  [51, 18],
  [61, 21],
  [62, 21],
  [51, 15],
  [46, 14],
  [32, 43],
  [51, 18],
  [49, 11],
  [49, 18],
  [51, 16],
  [46, 15],
  [31, 37],
  [52, 13],
  [52, 13],
  [49, 13],
  [51, 12],
  [51, 12],
  [42, 15],
  [51, 12],
  [51, 12],
  [50, 12],
  [51, 12],
  [51, 12],
  [50, 12],
]
function startRoutine(plan: RoomGoal[]) {
  panel.value = undefined
  hint.value = false
  touched = 0
  life.respond(plan)
}
function interact(id?: RoomSpotId) {
  hint.value = false
  touched = 0
  if (id) visit(id)
  else pet()
}
function clickRoom(event: MouseEvent) {
  const r = stage.value!.getBoundingClientRect()
  const y = ((event.clientY - r.top) / r.height) * 100
  if (y > 68) floor(((event.clientX - r.left) / r.width) * 100, y)
}
async function chat() {
  if (!question.value.trim() || busy.value || editing.value || !user.token || !uid.value) return
  suggestion.value = ''
  const message = question.value.trim()
  if (life.sleep.value && /^(?:祁祁[，, ]*)?(?:醒醒|起床|起床啦|醒来|起来吧|别睡了)[！!。]?$/.test(message)) {
    life.wake()
    answer.value = '醒啦。先伸个懒腰。'
    question.value = ''
    return
  }
  if (plan.value && /^(暂停|继续|恢复|取消)(下班)?计划[。！!]?$/.test(message)) {
    const p = plan.value
    if (['done', 'cancelled'].includes(p.state)) answer.value = '这份计划已经结束啦。'
    else if (message.startsWith('暂停')) {
      life.pausePlan()
      answer.value = '先歇会儿，剩下的记下了。'
    } else if (message.startsWith('取消')) {
      life.discardPlan()
      answer.value = '好，这份计划划掉了。'
    } else if (p.state === 'running') answer.value = '已经在做了。'
    else {
      life.resumePlan()
      answer.value = '好，接着' + goalLabel(p.steps[p.index]) + '。'
    }
    question.value = ''
    return
  }
  if (enabled.value && ready.value && /^(请)?记住[：:，, ]?/.test(message)) {
    editIndex.value = -1
    note.value = message.replace(/^(请)?记住[：:，, ]?/, '').slice(0, 80)
    if (notes.value.length === 12 && replaces.value === -1) {
      answer.value = '记忆已满，可以先在手记里编辑或删除一条。'
      note.value = ''
      return
    }
    panel.value = '手记'
    focusNote()
    question.value = ''
    return
  }
  const rev = life.revision()
  const request = new AbortController()
  controller = request
  answer.value = ''
  busy.value = true
  try {
    const { goals, stop } = await roomApi.talk(
      user.token,
      { message, context: life.context(), history: history.value, use_memory: activeMemory.value },
      request.signal,
      (chunk) => {
        if (!request.signal.aborted) answer.value += chunk
      },
    )
    if (request.signal.aborted || !answer.value) return
    const fresh = rev === life.revision()
    if (activeMemory.value && fresh) {
      const proposal = candidate(message, notes.value)
      if (proposal && reviseNotes(notes.value, proposal, -1).length <= 12) suggestion.value = proposal
    }
    const unavailable = goals.find((goal) => isFruit(goal) && !world.stock[goal])
    if (fresh && unavailable && isFruit(unavailable)) {
      answer.value = foodNames[unavailable] + '吃完了，下一箱是' + parcels[world.delivery].title + '。'
    }
    if ((goals.length || stop) && !fresh) answer.value = '好，先按你刚才点的来。'
    history.value.push({ role: 'user', content: message }, { role: 'assistant', content: answer.value })
    history.value = history.value.slice(-10)
    question.value = ''
    if (fresh && stop) {
      if (plan.value?.state === 'waiting') life.pausePlan()
      life.cancel()
    }
    const valid = goals.length <= 3 && new Set(goals).size === goals.length && goals.every(validGoal)
    life.respond(fresh && !stop && !unavailable && valid ? goals : [])
  } catch (e) {
    if (!request.signal.aborted) answer.value = e instanceof Error ? e.message : '信号断了，稍后再试吧。'
  } finally {
    if (controller === request) busy.value = false
  }
}
const center = () => follow(qi.x, true)
function escape(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    panel.value = undefined
    talking.value = false
    quiet.value = false
  }
}
let hintTimer: number
onMounted(() => {
  state.load()
  new Image().src = momentSheet
  new Image().src = pantrySheet
  center()
  hintTimer = window.setTimeout(() => (hint.value = false), 6500)
  window.addEventListener('resize', center)
  window.addEventListener('keydown', escape)
})
onUnmounted(() => {
  clearTimeout(foundTimer)
  diaryRequest?.abort()
  controller?.abort()
  clearTimeout(hintTimer)
  window.removeEventListener('resize', center)
  window.removeEventListener('keydown', escape)
})
</script>

<template>
  <Legacy v-if="legacy" />
  <div
    v-else
    class="home"
    :class="{ night, quiet, paused }"
    :style="{ backgroundImage: 'url(' + image(night ? 'night' : 'room') + ')' }"
  >
    <div
      :inert="loading"
      ref="viewport"
      class="viewport"
      @touchmove="touched = Date.now()"
      @wheel="touched = Date.now()"
    >
      <div
        ref="stage"
        class="stage"
        :class="{ rain: rainy, speaking: !!bubble || busy, powered: world.monitor }"
        :data-target="qi.target"
        :data-scene="qi.scene"
        @click="clickRoom"
      >
        <img class="layer" :src="image('room')" alt="水豚祁的下班小屋" />
        <img class="layer dusk" :class="{ show: night }" :src="image('night')" alt="" />
        <img class="layer fridge" :class="{ show: qi.open }" :src="image('open')" alt="" />
        <img class="layer delivery" :class="{ show: qi.parcel }" :src="image('events')" alt="" />
        <img class="layer rainy" :src="image('events')" alt="" />
        <img class="layer wet-door" :src="image('events')" alt="" />
        <img v-if="world.photo" class="pinned-photo" :src="icon('photo')" alt="书架上的旧照片" />
        <span v-if="world.displayCard && !qi.open" class="postcard pinned" role="img" aria-label="星光明信片"
          >★</span
        >
        <img class="layer editor" :src="image('events')" alt="" />
        <div v-if="rainy" class="shower" aria-hidden="true">
          <i
            v-for="i in 36"
            :key="i"
            :style="{
              left: 35 + ((i * 37) % 99) * 0.226 + '%',
              animationDelay: -i * 0.17 + 's',
              animationDuration: 1 + (i % 5) * 0.27 + 's',
            }"
          />
        </div>
        <i
          v-for="n in 12"
          :key="n"
          class="dust"
          :style="{
            left: ((n * 37) % 96) + '%',
            top: ((n * 17) % 60) + 15 + '%',
            animationDelay: -n * 0.73 + 's',
          }"
        />
        <button
          v-for="(p, id) in places"
          :key="id"
          class="spot"
          :aria-label="p.name + ' · ' + p.action"
          :style="{
            left: p.box[0] + '%',
            top: p.box[1] + '%',
            width: p.box[2] + '%',
            height: p.box[3] + '%',
          }"
          @click.stop="interact(id)"
        >
          <span>{{ p.action }}</span>
        </button>
        <button
          class="actor"
          aria-label="摸摸水豚祁"
          :style="{ left: qi.x + '%', top: qi.y + '%' }"
          @click.stop="interact()"
        >
          <span
            class="body"
            :class="{
              walking,
              flip: walking && qi.left,
              eating: pose === 4 || (pose >= 18 && pose <= 20),
              sip: pose === 14,
              stretch: pose === 12,
              pondering: pose === 17,
              nuzzle: qi.petting && !sleeping,
              drowsy: !walking && !sleeping && !qi.petting && needs.energy < 30 && pose !== 4,
            }"
          >
            <span
              class="sprite"
              :style="{
                backgroundImage:
                  'url(' +
                  (pose >= 18
                    ? pantrySheet
                    : pose >= 12
                      ? momentSheet
                      : image(pose >= 6 ? 'actions' : 'qi')) +
                  ')',
                backgroundPosition: (pose % 3) * 50 + '% ' + (pose % 6 > 2 ? 100 : 0) + '%',
              }"
            />
            <i
              v-if="hat"
              class="hat"
              :class="'h' + hat"
              :style="{ left: hatPos[pose][0] + '%', top: hatPos[pose][1] + '%' }"
            />
            <img v-if="qi.carry && !qi.petting" class="fruit" :src="icon(qi.fruit ?? 'orange')" alt="" />
          </span>
          <span v-if="busy && !quiet && !bubble" class="thinking" aria-label="思考中"><i /><i /><i /></span>
          <span v-if="sleeping" class="zzz">z Z</span>
          <span v-if="qi.petting || (qi.scene === 'sofa' && pose === 7)" class="mood" aria-hidden="true">
            <i v-for="n in 3" :key="n">{{ qi.petting ? '♥' : n === 2 ? '♫' : '♪' }}</i>
          </span>
          <span v-if="qi.scene === 'bookshelf' && !qi.petting" class="photos" aria-hidden="true">
            <img v-for="name in ['room', 'night']" :key="name" :src="image(name)" alt="" />
          </span>
          <span
            v-if="bubble && !quiet"
            class="bubble"
            :class="{ right: qi.x > 80, left: qi.x < 20 }"
            aria-live="polite"
            >{{ bubble }}</span
          >
        </button>
        <img v-if="qi.scene === 'desk'" class="layer chair" :src="image(night ? 'night' : 'room')" alt="" />
      </div>
    </div>
    <header v-if="!quiet">
      <RouterLink to="/games" aria-label="返回游戏区">‹</RouterLink>
      <button class="status" @click="center"><b>水豚祁</b> · {{ qi.label }}</button>
      <button class="clock" @click="cycleLight">{{ night ? '☾' : '☀' }} {{ light }}</button>
    </header>
    <button class="eye" :aria-label="quiet ? '恢复界面' : '观赏模式'" @click="quiet = !quiet">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
        <circle cx="12" cy="12" r="3" />
        <path v-if="quiet" d="M3 3L21 21" />
      </svg>
    </button>
    <button v-if="life.sleep.value && !quiet && !panel" class="itinerary" @click="life.wake()">
      轻轻叫醒
    </button>
    <button
      v-else-if="remaining.length && !quiet && !panel && !found && !discovery"
      class="itinerary"
      @click="life.cancel()"
      aria-label="取消计划"
    >
      接着 · {{ remaining.map(goalName).join(' → ') }} <b>×</b>
    </button>
    <button
      v-if="!quiet && discovery && !panel"
      class="discovery"
      aria-live="polite"
      @click="openTab('小屋')"
    >
      <b>星图来信 · {{ world.dates.length }} / 3</b>{{ discovery }}
    </button>
    <footer v-if="!quiet">
      <div v-if="story && !talking && !panel && bubble" class="choices" aria-label="便签上的安排">
        <button v-for="goal in story.options" :key="goal" @click="startRoutine([goal])">
          {{ goalName(goal) }}
        </button>
        <button aria-label="收起便签" @click="life.cancel()">算啦</button>
      </div>
      <button v-else-if="invitation && chatter && !talking" class="invite" @click="interact(invitation)">
        好呀，去{{ places[invitation].name }} ›
      </button>
      <p v-if="found && !discovery" class="found" role="status">
        <img :src="icon(found[0])" alt="" />图鉴新增 · {{ found[1] }}
      </p>
      <p v-else-if="hint && !remaining.length && !discovery">
        轻点家具，摸摸祁祁<span> · 左右滑动看小屋</span>
      </p>
      <form v-if="talking" class="talk" @submit.prevent="chat">
        <div class="reply" aria-live="polite">
          <strong>祁祁 · {{ life.sleep.value ? '睡着了' : feeling(needs) }}</strong>
          {{ answer || (busy ? '想一想…' : '今天过得怎么样？') }}
        </div>
        <div class="suggest" v-if="suggestion && enabled">
          <span>要记下「{{ suggestion }}」吗？</span>
          <button type="button" @click="reviewSuggestion">查看</button>
          <button type="button" @click="suggestion = ''">不用</button>
        </div>
        <div class="compose">
          <input
            v-model="question"
            aria-label="和祁祁聊天"
            maxlength="500"
            placeholder="试试「先吃橘子，再睡觉」"
            :disabled="busy"
          />
          <button :disabled="busy || editing || !question.trim()">发送</button>
          <button type="button" aria-label="收起聊天" @click="talking = false">×</button>
        </div>
      </form>
      <nav v-else-if="!loading">
        <button v-for="(tab, i) in tabs" :key="tab" @click="openTab(tab)">
          <img :src="icon(['parcel', 'backpack', 'mystery-box', 'notepad', 'headphones'][i])" alt="" />{{
            tab
          }}
        </button>
      </nav>
      <nav v-else>正在整理小屋…</nav>
    </footer>
    <div v-if="panel" class="veil" @click.self="panel = undefined">
      <section :class="{ notebook: panel === '手记' }" role="dialog" aria-modal="true" :aria-label="panel">
        <h2>{{ panel }}<button aria-label="关闭" @click="panel = undefined">×</button></h2>
        <div v-if="panel === '手记'" class="switcher" role="group" aria-label="手记分类">
          <button v-for="name in pages" :key="name" :aria-pressed="page === name" @click="page = name">
            {{ name }}
          </button>
        </div>
        <div
          :key="panel === '手记' ? page : panel"
          class="sheet-scroll"
          tabindex="0"
          :aria-label="panel === '手记' ? page : panel"
        >
          <template v-if="panel === '小屋'">
            <article class="letter">
              <svg viewBox="0 0 100 70" class="star-map" aria-hidden="true">
                <path
                  d="M10 40 33 21 53 34 72 14 87 29"
                  fill="none"
                  stroke="#ffe4ad"
                  stroke-dasharray="2 3"
                />
                <g fill="#ffdf92">
                  <circle cx="10" cy="40" r="2" />
                  <circle cx="33" cy="21" r="2" />
                  <circle cx="53" cy="34" r="2" />
                  <circle cx="87" cy="29" r="2" />
                  <path d="M72 5 74 12 81 14 74 16 72 23 70 16 63 14 70 12Z" />
                </g>
              </svg>
              <small>星图来信　{{ world.dates.length }} / 3</small>
              <h3>{{ (chapter ?? chapters[Math.max(0, world.dates.length - 1)])?.title }}</h3>
              <p v-if="world.dates.length && !chapter">{{ chapters[world.dates.length - 1]?.discovery }}</p>
              <p v-if="chapter">{{ chapter.hint }}</p>
              <button v-if="chapter" @click="startRoutine([chapter.goal])">{{ chapter.cta }}　›</button>
              <button
                v-else-if="finished"
                :aria-pressed="world.displayCard"
                @click="world.displayCard = !world.displayCard"
              >
                {{ world.displayCard ? '收起明信片' : '贴到冰箱上' }}
              </button>
              <small v-else>今天的线索已收好，明天起可继续。</small>
              <details v-if="world.dates.length" class="letters">
                <summary>回看已读来信</summary>
                <div v-for="(date, index) in world.dates" :key="date">
                  <small>{{ date }} · {{ chapters[index]?.title }}</small>
                  <p>{{ chapters[index]?.discovery }}</p>
                </div>
              </details>
            </article>
            <h3>冰箱 <small>每种最多 3 份</small></h3>
            <div class="pantry">
              <button @click="startRoutine(['fridge'])" :disabled="!needs.oranges">
                <img :src="icon('orange')" alt="" />橘子 ×{{ needs.oranges }}
              </button>
              <button
                v-for="fruit in fruits"
                :key="fruit"
                :disabled="!world.stock[fruit]"
                @click="startRoutine([fruit])"
              >
                <img :src="icon(fruit)" alt="" />{{ foodNames[fruit] }} ×{{ world.stock[fruit] }}
              </button>
            </div>
            <div class="shipment">
              <img :src="icon('parcel')" alt="" />
              <div>
                <b>{{ parcels[world.delivery].title }}</b
                ><br /><small>补满橘子{{ parcels[world.delivery].description }}</small>
              </div>
              <button @click="startRoutine(['door'])">取件</button>
            </div>
            <h3>环境与布置</h3>
            <div class="routines">
              <button :aria-pressed="chatter" @click="chatter = !chatter">
                主动气泡 {{ chatter ? '开' : '关' }}
              </button>
              <button :aria-pressed="rainy" @click="life.changeWeather()">
                下雨 {{ rainy ? '开' : '关' }}
              </button>
            </div>
            <div class="routines">
              <button :aria-pressed="world.monitor" @click="world.monitor = !world.monitor">
                {{ world.monitor ? '切换到壁纸' : '显示代码' }}
              </button>
              <button :aria-pressed="world.photo" @click="world.photo = !world.photo">
                {{ world.photo ? '收起照片' : '摆上照片' }}
              </button>
            </div>
            <small>点水果让祁开吃 · {{ status || '本机存档' }}</small>
          </template>
          <template v-else-if="panel === '装扮'">
            <div class="preview">
              <div class="sprite" :style="{ backgroundImage: 'url(' + image('qi') + ')' }" />
              <i v-if="hat" class="hat" :class="'h' + hat" />
            </div>
            <div class="options">
              <button v-for="(h, i) in hats" :key="h" :aria-pressed="hat === i" @click="wear(i)">
                {{ h }}
              </button>
            </div>
          </template>
          <template v-else-if="panel === '图鉴'">
            <p>探索家具，收集小物 · {{ discoveredItems.length }} / {{ collectibleItems.length }}</p>
            <div class="grid">
              <div v-for="[key, name] in collectibleItems" :key="key">
                <img :src="icon(key)" :class="{ locked: !discoveredItems.includes(key) }" alt="" />{{ name }}
              </div>
            </div>
            <article class="souvenir">
              <span class="postcard" :class="{ locked: !finished }">★</span>
              <div>
                <b>{{ finished ? '星光明信片' : '隐藏收藏 · ？' }}</b> <br /><small>{{
                  finished ? '记得抬头。——去年的祁' : '在小屋里读完三封星图来信'
                }}</small>
              </div>
            </article>
            <h3>成就</h3>
            <p v-for="a in achievementItems" :key="a.id">
              {{ achievements.includes(a.id) ? '✓' : '○' }} {{ a.title }} · {{ a.detail }}
            </p>
          </template>
          <template v-else-if="panel === '手记'">
            <template v-if="page === '计划'">
              <article class="agenda">
                <h3>
                  下班计划 <small>{{ plan ? planStates[plan.state] : '待安排' }}</small>
                </h3>
                <template v-if="plan && plan.state !== 'cancelled'">
                  <ol>
                    <li
                      v-for="(goal, i) in plan.steps"
                      :key="i"
                      :class="{ complete: i < plan.index, current: i === plan.index }"
                    >
                      <i>{{ i < plan.index ? '✓' : i + 1 }}</i
                      >{{ goalLabel(goal) }}
                      <small v-if="i === plan.index">{{
                        plan.state === 'running' ? '正在做' : '下一步'
                      }}</small>
                    </li>
                  </ol>
                  <div class="actions" v-if="plan.state !== 'done'">
                    <button v-if="plan.state !== 'paused'" @click="life.pausePlan()">暂停</button>
                    <button
                      v-if="plan.state !== 'running'"
                      class="primary"
                      @click="planAction(life.resumePlan)"
                    >
                      继续计划
                    </button>
                    <button @click="life.discardPlan()">取消计划</button>
                  </div>
                </template>
                <template v-else>
                  <p>让祁根据精力、天气和时间安排接下来的活动。</p>
                  <button class="primary" @click="planAction(life.startEvening)">让祁来安排</button>
                </template>
              </article>
              <h3>快捷安排</h3>
              <div class="quick">
                <button v-for="[key, label, goals] in shortcuts" :key="key" @click="startRoutine(goals)">
                  <img :src="icon(key)" alt="" />{{ label }}
                </button>
              </div>
              <small class="guide">单个活动结束后会接着原计划。选择组合活动会替换原计划。</small>
            </template>
            <template v-else-if="page === '记忆'">
              <div v-if="!uid" class="blank-page">
                <img :src="icon('photo')" alt="" />
                <h3>祁祁的记忆</h3>
                <p>登录后可以开启长期记忆，查看和管理共同经历。</p>
              </div>
              <template v-if="uid">
                <div class="memory-heading">
                  <h3>长期记忆</h3>
                  <button :disabled="!ready || editing || busy" :aria-pressed="enabled" @click="toggleMemory">
                    {{ enabled ? '已开启' : '已关闭' }}
                  </button>
                </div>
                <details class="about-memory">
                  <summary>祁会记住什么？</summary>
                  <p>
                    本页保留最近 10 条消息。开启后，祁会记下你安排并完成的活动，最多 30 条。聊天时最多选 3
                    条相关记忆、2 段经历发给 AI。关闭后暂停记录和使用，已有内容保留。
                  </p>
                </details>
                <p v-if="habit" class="habit">根据你的偏好和多天的互动，祁有空时会更常去{{ habit }}。</p>
                <p v-for="(item, i) in notes" :key="i" class="note">
                  <span>{{ item }}</span>
                  <button v-if="enabled" :disabled="!ready || editing || busy" @click="editNote(i)">
                    编辑
                  </button>
                  <button
                    :disabled="!ready || editing || busy"
                    @click="changeNotes(notes.filter((_, j) => j !== i))"
                  >
                    删除
                  </button>
                </p>
                <form
                  v-if="enabled && (notes.length < 12 || editIndex >= 0 || replaces >= 0)"
                  class="compose"
                  @submit.prevent="saveNote"
                >
                  <input
                    ref="noteField"
                    v-model="note"
                    maxlength="80"
                    placeholder="如：我喜欢雨天"
                    aria-label="新记忆"
                  />
                  <button class="primary" :disabled="!ready || editing || busy || !note.trim()">
                    {{ editIndex >= 0 || replaces >= 0 ? '更新' : '记住' }}
                  </button>
                  <button type="button" v-if="editIndex >= 0" @click="editNote(-1)">取消</button>
                </form>
                <small v-if="enabled && replaces >= 0 && replaces !== editIndex"
                  >更新将替换「{{ notes[replaces] }}」</small
                >
                <details class="recall" v-if="episodes.length">
                  <summary>共同经历 · {{ episodes.length }} / 30</summary>
                  <small>同一天的相同活动只记一次。忘记后不再用于回忆，游戏手记仍保留。</small>
                  <p v-for="(event, i) in episodes" :key="event.day + event.goal">
                    <span>{{ event.day }} · {{ goalName(event.goal) }}{{ event.rain ? ' · 雨天' : '' }}</span>
                    <button :disabled="busy || editing || !ready" @click="forgetEpisode(i)">忘记</button>
                  </p>
                </details>
              </template>
            </template>
            <template v-else>
              <h3>小屋日记 <small>近七个活动日</small></h3>
              <div class="blank-page" v-if="!diary.length">
                <img :src="icon('notepad')" alt="" />
                <p>祁完成第一件小事后，就会记在这里。</p>
              </div>
              <small v-if="diaryError" role="alert">{{ diaryError }}</small>
              <article v-for="entry in diary" :key="entry.day" class="page">
                <small
                  >{{ entry.day }} · {{ entry.lines.length }} 件小事{{
                    entry.prose ? ' · AI 日记' : ''
                  }}</small
                >
                <p v-if="entry.prose">{{ entry.prose }}</p>
                <p>{{ entry.lines.join(' · ') }}</p>
                <button v-if="uid && !entry.prose" :disabled="!!writing" @click="writeDiary(entry)">
                  {{ writing === entry.day ? '祁祁在写…' : '用当天活动写 AI 日记' }}
                </button>
              </article>
              <details class="recall">
                <summary>一起发现 · {{ memories.length }}</summary>
                <p v-if="!memories.length">点一下冰箱，和祁祁分享第一颗橘子吧。</p>
                <p v-for="m in memories" :key="m.id">
                  <small>{{ m.createdAt }} · {{ m.title }}</small
                  ><br />{{ m.detail }}
                </p>
              </details>
            </template>
          </template>
          <template v-else>
            <p v-if="!user.isLoggedIn">登录博客后可以和祁祁聊天。现在也可以摸摸它，陪它吃颗橘子。</p>
          </template>
        </div>
        <small v-if="panel === '手记'" class="save-state">{{ status || '本机存档' }}</small>
      </section>
    </div>
  </div>
</template>
<style scoped src="./room.css"></style>
