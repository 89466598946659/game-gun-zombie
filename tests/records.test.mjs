import test from 'node:test'
import assert from 'node:assert/strict'
import { createRecords } from '../src/records.ts'
import { Game, medals } from '../src/game.ts'
import { maps } from '../src/config/maps.ts'

const score = 'outpost-07.high-score'
const wave = 'outpost-07.endless-wave'
const career = 'outpost-07.career-v1'

function memory(data = {}) {
  return {
    getItem: key => data[key] ?? null,
    setItem: (key, value) => { data[key] = value },
  }
}

function victory(map = 'quarry') {
  const game = new Game(Math.random, 'campaign', map)
  game.phase = 'won'
  game.wave = medals.length - 1
  game.results.push({ cleared: true, medal: true, bestStreak: 8 })
  return game
}

test('旧版通关次数只解锁森林，勋章按现有波数补齐', () => {
  const store = memory({ [career]: JSON.stringify({ wins: 18, earned: [true, 'true'] }) })
  const { career: stats } = createRecords(store)
  assert.equal(stats.cleared, 1)
  assert.equal(stats.wins, 18)
  assert.deepEqual(stats.earned, medals.map((_, i) => i === 0))
})

test('损坏的生涯、异常数字和有效的无尽纪录独立读取', () => {
  for (const value of ['-1', '1.25', 'NaN', 'Infinity', '9007199254740992', 'abc']) {
    const records = createRecords(memory({ [career]: '{', [score]: value, [wave]: '35' }))
    assert.equal(records.best, 0)
    assert.equal(records.bestWave, 35)
    assert.equal(records.career.cleared, 0)
  }
})

test('重复展示战报只结算一次，重玩可累计通关但不能跳图', () => {
  const store = memory()
  const records = createRecords(store)
  const game = victory()
  records.saveWave(game)
  records.saveWave(game)
  records.saveWave(victory())
  assert.equal(records.career.wins, 2)
  assert.equal(records.career.cleared, 1)
  for (const map of maps.slice(1)) records.saveWave(victory(map.id))
  const restored = createRecords(store)
  assert.equal(restored.career.cleared, maps.length)
  assert.equal(restored.career.earned.at(-1), true)
  assert.equal(restored.career.streak, 8)
})

test('无尽只记录守住的波次，不覆盖战役最高分和生涯', () => {
  const store = memory({ [score]: '120' })
  const records = createRecords(store)
  const game = new Game(Math.random, 'endless')
  game.score = 999
  records.saveScore(game)
  records.saveWave(game)
  for (const cleared of [true, false]) {
    game.results.push({ cleared })
    records.saveWave(game)
    game.wave++
  }
  assert.equal(createRecords(store).bestWave, 1)
  assert.equal(store.getItem(score), '120')
  assert.equal(store.getItem(career), null)
})

test('战役分数只升不降，重载后仍可读取', () => {
  const store = memory()
  const records = createRecords(store)
  const game = new Game()
  for (game.score of [15, 55, 25]) records.saveScore(game)
  assert.equal(createRecords(store).best, 55)
})

test('浏览器禁止读写时仍可在本次游戏中保存进度', () => {
  const denied = () => { throw new Error('storage denied') }
  const records = createRecords({ getItem: denied, setItem: denied })
  const game = victory()
  game.score = 300
  records.saveScore(game)
  records.saveWave(game)
  assert.equal(records.best, 300)
  assert.equal(records.career.cleared, 1)
})
