import test from 'node:test'
import assert from 'node:assert/strict'
import {
  preferences,
  recallInvite,
  restoreEpisodes,
  reviseNotes,
} from '../src/views/games/qi-after-work/v3/cognition.ts'
import { decide, initialNeeds } from '../src/views/games/qi-after-work/v3/brain.ts'

const visits = [1, 2].map((d) => ({ goal: 'window', day: '2026-12-0' + d, rain: true }))

test('habit needs distinct dates and explicit dislike takes precedence', () => {
  assert.deepEqual(preferences([], [visits[0], visits[0]], true), {})
  assert.ok(preferences([], visits, true).window > 0)
  const avoid = preferences(['我不喜欢窗边'], visits, true)
  assert.ok(avoid.window < 0)
  assert.equal(recallInvite(visits, true, '', avoid), undefined)
  assert.match(recallInvite(visits, true, '', {}).line, /上次/)
  assert.equal(recallInvite(visits, true, 'window', {}), undefined)
})

test('a rainy preference influences choices only when the needs allow it', () => {
  const state = initialNeeds()
  const rain = preferences(['我喜欢雨天'], visits, true)
  const pick = (s, b) => decide(s, false, [], () => 0, b)
  assert.notEqual(pick(state, {}), 'window')
  assert.equal(pick(state, rain), 'window')
  assert.equal(pick({ ...state, hunger: 90 }, rain), 'fridge')
  assert.equal(pick({ ...state, energy: 5 }, rain), 'bed')
})

test('correcting a preference or nickname replaces the old statement', () => {
  assert.deepEqual(reviseNotes(['我喜欢雨天', '我喜欢葡萄'], '我不再喜欢雨天了', -1), [
    '我喜欢葡萄',
    '我不再喜欢雨天了',
  ])
  assert.deepEqual(reviseNotes(['叫我小林'], '以后叫我小花', -1), ['以后叫我小花'])
  assert.deepEqual(
    restoreEpisodes([null, {}, ...visits], (x) => x === 'window'),
    visits,
  )
})
