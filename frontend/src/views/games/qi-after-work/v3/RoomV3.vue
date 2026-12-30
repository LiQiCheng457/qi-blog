<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, defineAsyncComponent, type Component } from 'vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { assetUrl } from '@/utils/assets'
import { roomApi, type RoomSpotId } from '@/api/room'
import { useRoomState } from './useRoomState'
import { collectibleItems, achievementItems } from './collection'
import { places, useLife } from './life'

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
const icon = (id: string) => assetUrl('/games/qi-after-work/v3/collectibles/' + id + '.png')
const viewport = ref<HTMLElement>()
const stage = ref<HTMLElement>()
const tabs = ['装扮', '图鉴', '手记', '聊天'] as const
const panel = ref<(typeof tabs)[number]>()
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
function reward(id: RoomSpotId) {
  const p = places[id]
  const item = p.loot.find((key) => !discoveredItems.value.includes(key))
  if (item) state.unlockItem(item)
  state.unlockAchievement('first-action')
  state.addMemory(
    p.name,
    p.action + (item ? ' · 收到' + collectibleItems.find((c) => c[0] === item)?.[1] : ''),
  )
}
let touched = 0
function follow(x: number, force = false) {
  const el = viewport.value
  if (!el || (!force && Date.now() - touched < 3500)) return
  const pos = (el.scrollWidth * x) / 100
  const offset = pos - el.scrollLeft - el.clientWidth / 2
  if (force || Math.abs(offset) > el.clientWidth * 0.1) el.scrollLeft += force ? offset : offset * 0.13
}
const { qi, night, light, cycleLight, paused, bubble, floor, visit, pet } = useLife(reward, follow)
watch([panel, legacy], () => (paused.value = !!panel.value || legacy.value), { immediate: true })
watch(
  legacy,
  () => {
    state.load()
    center()
  },
  { flush: 'post' },
)
const walking = computed(() => qi.pose === 1 || qi.pose === 2)
const hatPos = [
  [51, 18],
  [61, 21],
  [62, 21],
  [51, 15],
  [46, 14],
  [32, 43],
]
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
  if (!question.value.trim() || busy.value) return
  const who = uid.value
  answer.value = ''
  busy.value = true
  try {
    await roomApi.chatStream({ spotId: qi.spot, message: question.value.trim() }, (chunk) => {
      if (uid.value === who) answer.value += chunk
    })
    if (uid.value === who) question.value = ''
  } catch {
    if (uid.value === who) answer.value = '暂时没接通信号，等一会儿再聊吧。'
  } finally {
    busy.value = false
  }
}
const center = () => follow(qi.x, true)
function escape(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    panel.value = undefined
    quiet.value = false
  }
}
let hintTimer: number
onMounted(() => {
  state.load()
  center()
  hintTimer = window.setTimeout(() => (hint.value = false), 6500)
  window.addEventListener('resize', center)
  window.addEventListener('keydown', escape)
})
onUnmounted(() => {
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
    :class="{ night, quiet }"
    :style="{ backgroundImage: 'url(' + image(night ? 'night' : 'room') + ')' }"
  >
    <div ref="viewport" class="viewport" @touchmove="touched = Date.now()" @wheel="touched = Date.now()">
      <div ref="stage" class="stage" @click="clickRoom">
        <img class="layer" :src="image('room')" alt="水豚祁的下班小屋" />
        <img class="layer dusk" :class="{ show: night }" :src="image('night')" alt="" />
        <img class="layer fridge" :class="{ show: qi.open }" :src="image('open')" alt="" />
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
          <span class="body" :class="{ walking, flip: walking && qi.left, eating: qi.pose === 4 }">
            <span
              class="sprite"
              :style="{
                backgroundImage: 'url(' + image('qi') + ')',
                backgroundPosition: (qi.pose % 3) * 50 + '% ' + (qi.pose > 2 ? 100 : 0) + '%',
              }"
            />
            <i
              v-if="hat"
              class="hat"
              :class="'h' + hat"
              :style="{ left: hatPos[qi.pose][0] + '%', top: hatPos[qi.pose][1] + '%' }"
            />
          </span>
          <span v-if="qi.pose === 5" class="zzz">z Z</span>
          <span
            v-if="bubble && !quiet"
            class="bubble"
            :class="{ right: qi.x > 80, left: qi.x < 20 }"
            aria-live="polite"
            >{{ bubble }}</span
          >
        </button>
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
    <footer v-if="!quiet">
      <p v-if="hint">轻点家具，摸摸祁祁<span> · 左右滑动看小屋</span></p>
      <nav>
        <button v-for="(tab, i) in tabs" :key="tab" @click="panel = tab">
          <img :src="icon(['backpack', 'mystery-box', 'notepad', 'headphones'][i])" alt="" />{{ tab }}
        </button>
      </nav>
    </footer>
    <div v-if="panel" class="veil" @click.self="panel = undefined">
      <section role="dialog" aria-modal="true" :aria-label="panel">
        <h2>{{ panel }}<button aria-label="关闭" @click="panel = undefined">×</button></h2>
        <template v-if="panel === '装扮'">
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
          <h3>成就</h3>
          <p v-for="a in achievementItems" :key="a.id">
            {{ achievements.includes(a.id) ? '✓' : '○' }} {{ a.title }} · {{ a.detail }}
          </p>
        </template>
        <template v-else-if="panel === '手记'">
          <p v-if="!memories.length">点一下冰箱，和祁祁分享第一颗橘子吧。</p>
          <p v-for="m in memories" :key="m.id">
            <small>{{ m.createdAt }} · {{ m.title }}</small
            ><br />{{ m.detail }}
          </p>
        </template>
        <template v-else>
          <p v-if="!user.isLoggedIn">登录博客后可以和祁祁聊天。现在也可以摸摸它，陪它吃颗橘子。</p>
          <form v-else @submit.prevent="chat">
            <p>{{ answer || (busy ? '祁祁在想……' : '今天过得怎么样？') }}</p>
            <input v-model="question" maxlength="500" placeholder="和祁祁说句话" :disabled="busy" /><button
              :disabled="busy"
            >
              发送
            </button>
          </form>
        </template>
      </section>
    </div>
  </div>
</template>
<style scoped src="./room.css"></style>
