import test from 'node:test'
import assert from 'node:assert/strict'
import { readPlan, evening, checkpoint } from '../src/views/games/qi-after-work/v3/planner.ts'

const plan = () => ({ steps: ['fridge', 'bed'], index: 0, manual: true, state: 'running', day: '2026-12-31' })
const valid = (id) => ['fridge', 'bed'].includes(id)

test('energy, hunger and weather shape the evening', () => {
  assert.deepEqual(evening({ energy: 8, hunger: 20 }, true, false), ['water', 'bed'])
  assert.deepEqual(evening({ energy: 90, hunger: 80 }, true, true), ['fridge', 'window', 'bed'])
  assert.deepEqual(evening({ energy: 90, hunger: 20 }, false, false), ['desk', 'water', 'sofa'])
})
test('restoring a running plan keeps the first unfinished action', () => {
  const p = plan()
  checkpoint(p, 'fridge')
  const restored = readPlan(p, valid)
  assert.equal(restored.state, 'waiting')
  checkpoint(restored, 'bookshelf')
  assert.equal(restored.index, 1)
  restored.state = 'running'
  checkpoint(restored, 'bed')
  assert.equal(restored.state, 'done')
  assert.equal(readPlan(restored, valid).state, 'done')
})
test('manual pause and cancellation survive refresh and unrelated actions', () => {
  for (const state of ['paused', 'cancelled']) {
    const p = readPlan({ ...plan(), state }, valid)
    checkpoint(p, 'fridge')
    assert.equal(p.state, state)
    assert.equal(p.index, 0)
  }
})
test('malformed and legacy saves cannot enqueue unrecognized actions', () => {
  for (const raw of [undefined, {}, { ...plan(), steps: ['unknown'] }, { ...plan(), index: -1 }])
    assert.equal(readPlan(raw, valid), undefined)
})
