import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, weapons } from '../src/game.ts'
import { maps } from '../src/config/maps.ts'
import { createRecords } from '../src/records.ts'
import { bossBonus, rapidGrade, rapidMultiplier } from '../src/rapid.ts'

function start(map = 'quarry') {
  const game = new Game(() => .4, 'rapid', map)
  game.startWave()
  return game
}

function playUntil(game, seconds, skipBoss = false) {
  game.equip(1)
  for (let i = 0; i < 1801 && game.phase === 'playing' && game.rapid.time + 1e-8 < seconds; i++) {
    game.update(.05)
    assert.ok(game.livingEnemies <= 14)
    const target = game.enemies.find(e => e.death === null && (!skipBoss || e.kind !== 'boss') && game.visibility(e))
    if (!game.ammo) game.reload()
    else if (target) game.shoot(target, true)
  }
}

test('极速开局全武器、道具和两次时停，暂停停表，时停只冻结世界', () => {
  const game = start()
  assert.equal(game.rapid.seconds, 90)
  assert.ok(game.unlocked.every(Boolean))
  assert.deepEqual(game.magazines, weapons.map(w => w.capacity))
  assert.deepEqual(game.inventory, { grenade: 2, barrier: 1 })
  assert.ok(game.deployBarrier())
  assert.equal(game.barrier, 40)
  assert.ok(!game.deployBarrier())
  playUntil(game, 1)
  for (let i = 0; i < 20; i++) game.update(.05)
  assert.ok(game.freeze())
  assert.ok(!game.freeze())
  const world = game.elapsed
  const streak = game.streakFraction
  game.phase = 'paused'
  game.update(5)
  assert.equal(game.rapid.seconds, 88)
  game.phase = 'playing'
  game.update(3)
  assert.equal(game.elapsed, world)
  assert.equal(game.streakFraction, streak)
  assert.equal(game.rapid.seconds, 85)
  assert.ok(game.freeze())
  game.update(3)
  assert.ok(!game.freeze())
  assert.ok(game.grenade(game.enemies))
  assert.ok(game.grenade([]))
  assert.ok(!game.grenade([]))
})

test('五图连续 90 秒，不进商店，监工存活也可获胜', () => {
  for (const { id } of maps) {
    const game = start(id)
    if (id === 'city') assert.equal(game.barrels.length, 3)
    for (const [time, name] of [[15, '突袭'], [35, '变异'], [55, '尸潮'], [70, '决战']]) {
      playUntil(game, time, true)
      assert.equal(game.plan.name, name)
      assert.equal(game.phase, 'playing')
      assert.equal(game.results.length, 0)
      assert.equal(!!game.boss, time === 70)
    }
    playUntil(game, 90, true)
    assert.equal(game.phase, 'won', id)
    assert.equal(game.rapid.time, 90)
    assert.equal(game.rapid.seconds, 0)
    assert.ok(game.boss)
    assert.equal(game.results.length, 1)
    assert.equal(game.results[0].medal, false)
    assert.equal(game.credits, 0)
    assert.ok(game.totals.kills > 60)
    game.update(1)
    assert.equal(game.results.length, 1)
  }
})

test('满场和时停跨过第 70 秒，监工仍按时且只出现一次', () => {
  const game = start()
  game.barrier = 100000
  for (let i = 0; i < 1380; i++) game.update(.05)
  assert.equal(game.livingEnemies, 13)
  assert.ok(game.freeze())
  game.update(1)
  assert.equal(game.livingEnemies, 14)
  assert.equal(game.boss.progress, 0)
  for (let i = 0; i < 100; i++) game.update(.05)
  assert.equal(game.enemies.filter(e => e.kind === 'boss').length, 1)
  assert.equal(game.livingEnemies, 14)
})

test('实验室两次破舱沿用预警和左右路径', () => {
  const game = start('lab')
  for (const [time, progress] of [[35, .27], [55, .13]]) {
    playUntil(game, time)
    assert.ok(game.podWarning)
    assert.equal(game.warningSeconds, 2)
    playUntil(game, time + 2.1)
    assert.ok(!game.podWarning)
    const pair = game.enemies.filter(e => e.approach)
    assert.deepEqual(pair.map(e => e.side), [-1, 1])
    assert.equal(pair[0].approach[0][0], progress)
  }
})

test('连杀倍率从门槛当次生效，三秒断连，爆头与监工奖励独立统计', () => {
  assert.deepEqual([1,4,5,9,10,19,20,29,30,31].map(rapidMultiplier), [1,1,1.5,1.5,2,2,3,3,4,4])
  assert.deepEqual([1499,1500,2500,3500,4500,6000].map(rapidGrade), ['C','B','A','S','SS','SSS'])
  const game = start()
  for (let i = 0; i < 120; i++) game.update(.05)
  game.grenade(game.enemies)
  assert.equal(game.kills, 5)
  assert.equal(game.score, 58)
  assert.equal(game.multiplier, 1.5)
  for (let i = 0; i < 60; i++) game.update(.05)
  assert.equal(game.streak, 0)
  playUntil(game, 70, true)
  game.boss.hp = 1
  const before = game.score
  game.grenade([game.boss])
  assert.equal(game.score - before, 100 * game.multiplier + bossBonus)
  assert.ok(game.rapid.bossKilled)
  assert.equal(game.rapid.headKills, game.kills - 6)
})

test('失守立即结束，分图保存最高分，不影响战役、无尽或解锁', () => {
  const data = new Map()
  const store = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
  const records = createRecords(store)
  for (const id of ['city', 'forest']) {
    const game = start(id)
    playUntil(game, 10)
    records.saveScore(game)
    assert.equal(data.has('outpost-07.rapid-best.' + id), false)
    if (id === 'city') playUntil(game, 90)
    else for (let i = 0; i < 1800 && game.phase === 'playing'; i++) game.update(.05)
    assert.equal(game.phase, id === 'city' ? 'won' : 'lost')
    records.saveWave(game)
    assert.equal(createRecords(store).rapidBest(id), game.score)
  }
  assert.deepEqual([...data.keys()].sort(), ['outpost-07.rapid-best.city', 'outpost-07.rapid-best.forest', 'outpost-07.rapid-medals'])
  assert.ok(records.rapidBest('city') > records.rapidBest('forest'))
  assert.equal(records.career.cleared, 0)
  assert.equal(records.best, 0)
  assert.equal(records.bestWave, 0)
})

test('每日挑战按本地日期生成固定地图、空投、首领与敌人序列', () => {
  function replay(hour) {
    const game = new Game(Math.random, 'rapid', 'quarry', 'daily', new Date(2026, 11, 20, hour))
    game.startWave()
    const { date, supplies } = game.rapid
    const roster = []
    let last = -1
    for (let i = 0; i < 1800; i++) {
      game.update(.05)
      for (const enemy of game.enemies) {
        if (enemy.id > last) {
          roster.push([enemy.kind, enemy.route])
          last = enemy.id
        }
      }
      const target = game.enemies.find(e => e.death === null && game.visibility(e))
      if (!game.ammo) game.reload()
      else if (target) game.shoot(target, true)
    }
    return { date, supplies, roster, ability: game.plan.ability, map: game.map }
  }
  const morning = replay(0)
  assert.equal(morning.date, '2026-12-20')
  assert.equal(new Set(morning.supplies).size, 4)
  assert.deepEqual(replay(23), morning)
  const tomorrow = replay(24)
  assert.equal(tomorrow.date, '2026-12-21')
  assert.notEqual(tomorrow.map, morning.map)
  assert.notDeepEqual(tomorrow.supplies, morning.supplies)
})

test('空投随挑战时钟触发，暂停保留增益，时停期间照常过期，维修不会重复', () => {
  const game = start()
  game.rapid.supplies.splice(0, 4, 'ammo', 'fire', 'repair', 'score')
  game.barrier = 100000
  const until = time => { while (game.rapid.time + 1e-8 < time) game.update(.05) }
  until(19.95)
  assert.equal(game.rapid.boost, undefined)
  game.magazines[0] = 0
  game.reload()
  until(20)
  assert.equal(game.reloading, 0)
  assert.equal(game.rapid.boostSeconds, 8)
  game.shoot()
  assert.equal(game.ammo, game.weapon.capacity)
  game.phase = 'paused'
  game.update(10)
  assert.equal(game.rapid.boostSeconds, 8)
  game.phase = 'playing'
  until(26)
  assert.ok(game.freeze())
  until(28)
  assert.equal(game.rapid.boost, undefined)
  game.shoot()
  assert.equal(game.ammo, game.weapon.capacity - 1)
  until(40)
  game.shoot()
  assert.equal(game.recover, weapons[0].recover / 1.5)
  until(48)
  assert.equal(game.weapon.recover, weapons[0].recover)
  game.health = 60
  until(61)
  assert.equal(game.health, 80)
  until(80)
  assert.equal(game.rapid.boost, 'score')
  assert.equal(game.rapid.boostSeconds, 10)
})

test('穿甲弹绕过盾牌，冰冻弹减速，霰弹专场不能切换到其他武器', () => {
  const game = new Game(() => .2, 'rapid', 'quarry', 'shotgun')
  game.startWave()
  game.equip(0)
  assert.equal(game.weaponIndex, 3)
  assert.deepEqual(game.unlocked, [false, false, false, true])
  game.rapid.supplies.splice(0, 2, 'pierce', 'ice')
  for (let i = 0; i < 400; i++) game.update(.05)
  const target = game.enemies.find(e => e.death === null)
  target.shield = 4
  const hp = target.hp
  game.shoot(target)
  assert.equal(target.shield, 4)
  assert.equal(target.hp, hp - 1)
  game.barrier = 100000
  for (let i = 0; i < 400; i++) game.update(.05)
  const second = game.enemies.find(e => e.death === null && !e.shield)
  game.shoot(second)
  assert.equal(second.chilled, 2)
})

test('爆头双倍叠加空投与连杀，身体击杀不享受爆头奖励', () => {
  const game = new Game(() => .4, 'rapid', 'quarry', 'precision')
  game.startWave()
  game.rapid.supplies[0] = 'score'
  for (let i = 0; i < 400; i++) game.update(.05)
  game.streak = 9
  const walker = game.enemies.find(e => e.kind === 'walker')
  game.shoot(walker, true)
  assert.equal(game.score, (10 + 5) * 2 * 2 * 2)
  game.update(.3)
  const runner = game.enemies.find(e => e.kind === 'runner')
  game.shoot(runner)
  assert.equal(game.score, 120 + 13 * 2 * 2)
})

test('特殊挑战分开记分，极速勋章跨局累积且只提示首次获得', () => {
  const data = new Map([['outpost-07.rapid-best.quarry', '999']])
  const store = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
  for (const challenge of ['precision', 'precision', 'daily', 'shotgun']) {
    const records = createRecords(store)
    const game = new Game(() => .35, 'rapid', 'quarry', challenge, new Date(2026, 11, 20))
    game.startWave()
    game.barrier = 100000
    playUntil(game, 90)
    const prior = records.rapidBest(game.map, challenge, game.rapid.date)
    records.saveWave(game)
    records.saveWave(game)
    assert.equal(game.phase, 'won')
    assert.equal(game.rapid.newMedals.length === 0, prior > 0)
    assert.equal(createRecords(store).rapidBest(game.map, challenge, game.rapid.date), game.score)
    assert.equal(records.rapidBest('quarry'), 999)
    assert.equal(records.career.cleared, 0)
  }
  const saved = createRecords(store)
  assert.ok(['survive','chain','boss','daily','shotgun','precision'].every(saved.hasRapidMedal))
  assert.equal(saved.rapidBest('city', 'daily', '2026-12-21'), 0)
})
