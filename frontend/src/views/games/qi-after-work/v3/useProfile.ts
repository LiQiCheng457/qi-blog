import { ref, watch, onUnmounted, nextTick } from 'vue'
import { roomApi, type Profile } from '@/api/room'
import { useUserStore } from '@/stores/user'

export function useProfile(
  snapshot: () => Profile['snapshot'],
  restore: (data: Profile['snapshot']) => void,
) {
  const user = useUserStore()
  const loading = ref(false)
  const enabled = ref(false),
    notes = ref<string[]>([]),
    ready = ref(false)
  const status = ref(''),
    editing = ref(false)
  let generation = 0,
    version = 0
  let pending = Promise.resolve()
  function save(delta: Partial<Profile>) {
    const gen = generation,
      token = user.token
    if (!token || !ready.value) return
    const changes = JSON.parse(JSON.stringify(delta))
    pending = pending.then(async () => {
      if (gen !== generation || !ready.value) return
      try {
        const result = await roomApi.save(token, { ...changes, version })
        if (gen !== generation) return
        version = result.version
        if (changes.notes) notes.value = changes.notes
        if (changes.enabled !== undefined) enabled.value = changes.enabled
        status.value = '已同步'
      } catch (e) {
        if (gen !== generation) return
        status.value = e instanceof Error ? e.message : '同步失败，请刷新'
        ready.value = false
      }
    })
    return pending
  }
  async function update(delta: Pick<Partial<Profile>, 'enabled' | 'notes'>) {
    if (!ready.value || editing.value) return
    editing.value = true
    const gen = generation
    await save(delta)
    if (gen === generation) editing.value = false
  }
  const sync = () => save({ snapshot: snapshot() })
  watch(
    () => [user.profile?.id, user.token] as const,
    async ([id, token]) => {
      const gen = ++generation
      ready.value = editing.value = enabled.value = false
      notes.value = []
      loading.value = false
      status.value = ''
      if (!id || !token) return
      status.value = '同步中…'
      loading.value = true
      try {
        const data = await roomApi.load(token)
        if (generation !== gen || data.userId !== id) return
        version = data.version
        notes.value = data.notes
        enabled.value = data.enabled
        if (data.snapshot.needs) {
          restore(data.snapshot)
          await nextTick()
          if (generation !== gen) return
        }
        ready.value = true
        status.value = '已同步'
        if (!data.snapshot.needs) sync()
      } catch {
        if (generation === gen) status.value = '云端未连接，进度仅保存在本机'
      } finally {
        if (generation === gen) loading.value = false
      }
    },
    { immediate: true },
  )
  onUnmounted(() => {
    generation++
  })
  return { loading, status, ready, editing, enabled, notes, update, sync }
}
