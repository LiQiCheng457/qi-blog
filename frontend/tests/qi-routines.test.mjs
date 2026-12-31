// node --experimental-strip-types --test tests/qi-routines.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { candidate, provision, routine, readNote, interlude, moments } from '../src/views/games/qi-after-work/v3/routines.ts'
import { initialNeeds, complete } from '../src/views/games/qi-after-work/v3/brain.ts'

test('empty fridge adds a single delivery, followed by food and sleep', () => {
  const s = { ...initialNeeds(), oranges: 0 }
  const plan = provision(['fridge', 'bed'], s.oranges)
  assert.deepEqual(plan, ['door', 'fridge', 'bed'])
  assert.deepEqual(provision(plan, 0), plan)
  for (const goal of plan) complete(s, goal)
  assert.equal(s.oranges, 2)
})

test('after-work plans respect hunger, rain, and time of day', () => {
  const s = initialNeeds()
  assert.deepEqual(routine('desk', s, false, true), ['desk', 'window'])
  assert.deepEqual(routine('desk', { ...s, hunger: 72 }, false, true), ['desk', 'fridge'])
  assert.deepEqual(routine('fridge', { ...s, energy: 18 }, true, false), ['fridge', 'bed'])
})

test('suggestions retain exact words and skip questions, duplicates and contact details', () => {
  assert.equal(candidate('我喜欢雨天，去听雨吧', []), '我喜欢雨天')
  for (const input of ['我喜欢雨天吗？', '我喜欢雨天', '我喜欢这所学校', '以后叫我123456', '他喜欢橘子']) {
    assert.equal(candidate(input, ['我喜欢雨天']), '')
  }
})

test('reading a note adapts to energy and rain, with two fair-weather branches', () => {
  assert.deepEqual(readNote(true, 12).options, ['bed', 'sofa'])
  assert.deepEqual(readNote(true, 65).options, ['window', 'bookshelf'])
  assert.deepEqual(readNote(false, 65, () => 0).options, ['water', 'stretch'])
  assert.deepEqual(readNote(false, 65, () => 0.9).options, ['think', 'sofa'])
})

test('incidents respect basic needs and cannot interrupt an explicit plan', () => {
  const s = initialNeeds()
  assert.equal(interlude(s, 1), undefined)
  assert.equal(interlude({ ...s, hunger: 80 }, 6), undefined)
  assert.equal(interlude({ ...s, energy: 12 }, 6), undefined)
  assert.deepEqual(interlude(s, 4, () => 0.6), ['stretch', 'water'])
  assert.deepEqual(provision(['note', 'water', 'bed'], 0), ['note', 'water', 'bed'])
})

test('drinking water restores focus without spending an orange', () => {
  const s = initialNeeds()
  const before = { ...s }
  complete(s, 'water')
  assert.equal(s.oranges, before.oranges)
  assert.ok(s.focus > before.focus)
  assert.equal(moments.water.pose, 14)
  complete(s, 'stretch')
  assert.ok(s.energy > before.energy)
})
