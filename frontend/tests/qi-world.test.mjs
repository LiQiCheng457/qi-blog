import test from 'node:test'
import assert from 'node:assert/strict'
import {
  availableChapter,
  finishWorld,
  freshWorld,
  localDay,
  restoreWorld,
} from '../src/views/games/qi-after-work/v3/world.ts'

test('parcels rotate, fruit is capped and spending one serving survives reload', () => {
  const w = freshWorld()
  finishWorld(w, 'door', false, '2026-12-30')
  assert.deepEqual(w.stock, { strawberry: 2, grapes: 0, watermelon: 0 })
  finishWorld(w, 'strawberry', true, '2026-12-30')
  const restored = restoreWorld(JSON.parse(JSON.stringify(w)))
  assert.equal(restored.stock.strawberry, 1)
  finishWorld(restored, 'door', true, '2026-12-30')
  assert.deepEqual(restored.stock, { strawberry: 1, grapes: 1, watermelon: 1 })
  for (let i = 0; i < 12; i++) finishWorld(restored, 'door', false, '2026-12-30')
  assert.deepEqual(restored.stock, { strawberry: 3, grapes: 3, watermelon: 3 })
})

test('three calendar dates, no missed-day penalty, no autonomous or duplicate discovery', () => {
  const w = freshWorld()
  const day = localDay(new Date(2026, 11, 30, 23, 59))
  assert.equal(day, '2026-12-30')
  finishWorld(w, 'door', false, day)
  assert.equal(w.dates.length, 0)
  finishWorld(w, 'door', true, day)
  finishWorld(w, 'bookshelf', true, day)
  assert.equal(w.dates.length, 1)
  assert.equal(availableChapter(w, '2026-12-28'), undefined)
  const saved = restoreWorld(w)
  assert.equal(availableChapter(saved, '2027-01-02').goal, 'bookshelf')
  finishWorld(saved, 'bookshelf', true, '2027-01-02')
  finishWorld(saved, 'window', true, '2027-01-03')
  assert.equal(saved.displayCard, true)
  assert.equal(availableChapter(saved, '2027-01-04'), undefined)
  assert.deepEqual(restoreWorld(saved).dates, [day, '2027-01-02', '2027-01-03'])
})

test('old saves start empty, furniture persists and malformed saves stay bounded', () => {
  assert.deepEqual(restoreWorld(undefined), freshWorld())
  const w = restoreWorld({
    stock: { strawberry: -6, watermelon: 90 },
    displayCard: true,
    delivery: 7,
    dates: ['x'],
  })
  assert.equal(w.displayCard, false)
  assert.equal(w.stock.strawberry, 0)
  assert.equal(w.stock.watermelon, 3)
  assert.equal(w.delivery, 0)
  finishWorld(w, 'desk', true, '2026-12-30')
  finishWorld(w, 'bookshelf', true, '2026-12-30')
  assert.equal(restoreWorld(w).monitor, true)
  assert.equal(restoreWorld(w).photo, true)
  finishWorld(w, 'bed', true, '2026-12-30')
  assert.equal(w.monitor, false)
})
