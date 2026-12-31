import test from 'node:test'
import assert from 'node:assert/strict'
import { initialNeeds, advance, complete } from '../src/views/games/qi-after-work/v3/brain.ts'
import { duration, readSleep, restAt } from '../src/views/games/qi-after-work/v3/timing.ts'

test('疲劳程度与昼夜决定睡眠时长', () => {
  for (const [energy, day, night] of [
    [100, 180, 600],
    [50, 270, 840],
    [0, 360, 1080],
  ]) {
    const needs = { ...initialNeeds(), energy }
    assert.equal(duration('bed', needs, false, false), day * 1000)
    assert.equal(duration('bed', needs, true, false), night * 1000)
  }
})
test('取物快，休闲慢，雨天多听一会', () => {
  const time = (id, rain = false) => duration(id, initialNeeds(), false, rain, () => 0.5)
  assert.ok(time('door') < time('fridge') && time('fridge') < 10000)
  for (const id of ['desk', 'sofa', 'bookshelf', 'window'])
    assert.ok(time(id) >= 30000 && time(id) < time('bed'))
  assert.equal(time('window', true) - time('window'), 30000)
})
const sleep = { start: 10000, ms: 600000, energy: 20, hunger: 40, manual: true, scheduled: false }
test('睡眠按入睡时的数值计算，重复加载及完成不叠加恢复', () => {
  const needs = initialNeeds()
  advance(needs, 300, 'bed')
  assert.deepEqual(needs, initialNeeds())
  const halfway = restAt(sleep, 310000)
  assert.deepEqual(halfway, { elapsed: 300000, energy: 60, hunger: 46 })
  assert.deepEqual(restAt(readSleep({ ...sleep }, 310000), 310000), halfway)
  const end = restAt(sleep, 9999999)
  assert.deepEqual(end, { elapsed: 600000, energy: 100, hunger: 52 })
  needs.energy = restAt({ ...sleep, ms: 180000 }, 999999).energy
  complete(needs, 'bed')
  assert.equal(needs.energy, 85)
})
test('忽略异常睡眠存档', () => {
  for (const patch of [{ start: 50000 }, { ms: 0 }, { ms: Infinity }, { hunger: -1 }, { energy: NaN }])
    assert.equal(readSleep({ ...sleep, ...patch }, 20000), undefined)
})
