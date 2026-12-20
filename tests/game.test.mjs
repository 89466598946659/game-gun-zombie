import { lighting } from '../src/lighting.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { pump, pumpPosition, recoilAt, reloadMotion } from '../src/weapon-motion.ts'
import { Game } from '../src/game.ts'
import { planWave } from '../src/endless.ts'
import { perks } from '../src/config/perks.ts'
import { upgradeEffect } from '../src/config/upgrades.ts'

function seeded() {
  let seed = 7
  return () => (seed = seed * 16807 % 2147483647) / 2147483647
}

// 固定步长，始终瞄准最近敌人的头部。
function clear(game) {
  for (let i = 0; i < 6000 && game.phase === 'playing'; i++) {
    game.update(.05)
    const target = game.enemies.filter(e => e.death === null).sort((a, b) => b.progress - a.progress)[0]
    if (!game.ammo) game.reload()
    else if (target) game.shoot(target, true)
  }
  assert.ok(['shop', 'won'].includes(game.phase), `第 ${game.wave + 1} 波：${game.phase}`)
}

test('战役仍有 86 个敌人，五波通关，无随机强化', () => {
  const game = new Game(seeded())
  game.startWave()
  for (const count of [11, 14, 17, 20, 24]) {
    assert.equal(game.remainingEnemies, count)
    clear(game)
    assert.equal(game.choices.length, 0)
    game.buy(2)
    game.nextWave()
  }
  assert.equal(game.phase, 'won')
  assert.equal(game.totals.kills, 86)
  assert.equal(game.results.length, 5)
})

test('无尽长局保持预告一致，强化不超上限，战报滚动，累计击杀完整', () => {
  const game = new Game(seeded(), 'endless')
  game.startWave()
  let kills = 0
  for (let i = 0; i < 60; i++) {
    kills += game.remainingEnemies
    clear(game)
    const plan = game.nextPlan
    assert.equal(game.phase, 'shop')
    assert.equal(new Set(game.choices).size, 3)
    game.nextWave()
    assert.equal(game.wave, i)
    if (game.canReroll) {
      const credits = game.credits
      game.reroll()
      assert.equal(game.credits, credits - 50)
    }
    game.choose(game.choices.find(key => perks[key][2] !== Infinity) ?? 'cover')
    game.buy(2)
    game.nextWave()
    assert.equal(game.plan, plan)
    assert.equal(game.ammo, game.weapon.capacity)
    assert.equal(game.totals.kills, kills)
    assert.equal(game.results.length, Math.min(i + 1, 5))
    for (const key in perks) assert.ok(game.rank(key) <= perks[key][2])
  }
  assert.equal(game.wave, 60)
})

test('极高波次速度、间隔、人数、首领和事件有界', () => {
  const random = seeded()
  const events = new Set()
  for (let i = 0; i < 1000; i++) {
    const plan = planWave('endless', i, random)
    events.add(plan.event)
    assert.equal(plan.roster.includes('boss'), i % 5 === 4)
    assert.ok(plan.speed <= 1.65 && plan.limit <= 14 && plan.roster.length <= 60)
    assert.ok(plan.roster.every((_, j) => plan.gap(j + 1) > 0))
  }
  assert.equal(events.size, 6)
})

test('路障、手雷、持盾者和维修计价独立结算', () => {
  const game = new Game(seeded(), 'endless')
  game.startWave()
  clear(game)
  game.choose(game.choices[0])
  game.credits = 500
  const score = game.score
  game.health = 45
  game.repair()
  game.repair()
  game.buyItem('barrier')
  game.buyItem('grenade')
  assert.equal(game.credits, 500 - 30 - 45 - 80 - 60)
  assert.equal(game.score, score)
  game.nextWave()
  assert.equal(game.deployBarrier(), true)
  assert.equal(game.deployBarrier(), false)
  for (let i = 0; i < 60; i++) game.update(.05)
  const enemy = game.enemies.find(e => e.kind === 'shield')
  assert.equal(game.shoot(enemy), 'shield')
  assert.equal(enemy.hp, 2)
  assert.equal(enemy.shield, 3)
  assert.equal(game.grenade([enemy, enemy]), true)
  assert.equal(game.waveStats.kills, 1)
  assert.equal(game.waveStats.shots, 1)
  assert.equal(game.grenade([enemy]), false)
  for (let i = 0; i < 2000 && game.phase === 'playing'; i++) game.update(.05)
  assert.equal(game.phase, 'lost')
  assert.equal(game.barrier, 0)
})

test('围栏和障碍战役最高两级，无尽生存可升到四级，后两级效果减半', () => {
  for (const [mode, limit, armor, obstacle] of [['campaign', 2, 30, 40], ['endless', 4, 50, 60]]) {
    const game = new Game(seeded(), mode)
    game.startWave()
    clear(game)
    if (game.choices.length) game.choose(game.choices[0])
    game.credits = 5000
    for (let i = 0; i < 6; i++) {
      game.upgrade('armor')
      game.upgrade('obstacle')
    }
    assert.equal(game.upgradeLimit, limit)
    assert.deepEqual(game.levels, { armor: limit, obstacle: limit })
    const spent = mode === 'campaign' ? 95 + 165 + 80 + 145 : 95 + 165 + 320 + 520 + 80 + 145 + 280 + 460
    assert.equal(game.credits, 5000 - spent)
    assert.equal(upgradeEffect('armor', game.levels.armor), armor)
    assert.equal(upgradeEffect('obstacle', game.levels.obstacle), obstacle)
  }
})

test('狙击破盾不伤本体，爆头可绕盾，时停延长有上限', () => {
  const game = new Game(seeded(), 'endless')
  game.plan.roster = ['shield', 'shield', 'boss']
  game.unlocked[2] = true
  game.startWave()
  game.ranks.time = 1
  game.ranks.refund = 1
  for (let i = 0; i < 150; i++) game.update(.05)
  const [first, second, boss] = game.enemies
  game.equip(2)
  game.update(.25)
  assert.equal(game.shoot(first), 'break')
  assert.equal(first.hp, 2)
  game.update(.6)
  assert.equal(game.shoot(second, true), 'critical')
  assert.equal(game.ammo, 4)
  assert.equal(second.shield, 4)
  game.unlocked[1] = true
  game.equip(1)
  game.update(.6)
  assert.ok(game.freeze())
  const before = boss.progress
  for (let i = 0; i < 8; i++) {
    game.shoot(boss, true)
    game.update(.2)
  }
  assert.ok(Math.abs(game.frozen - 3.4) < 1e-6)
  assert.equal(boss.progress, before)
})

test('最后防线每局只触发一次，路障先消耗再扣防线，每次攻击都计一次受击', () => {
  const game = new Game(seeded(), 'endless')
  game.ranks.revive = 1
  game.startWave()
  game.update(1)
  const enemy = game.enemies[0]
  enemy.progress = 1
  game.health = 5
  game.barrier = 10
  for (const [i, [health, barrier]] of [[5, 2], [30, 0], [22, 0], [14, 0], [6, 0], [0, 0]].entries()) {
    enemy.attack = .99
    game.update(.05)
    assert.equal(game.health, health)
    assert.equal(game.barrier, barrier)
    assert.equal(game.fenceHits, i + 1)
  }
  assert.equal(game.phase, 'lost')
})

test('森林浓雾、探照灯和时停共用世界时间', () => {
  const game = new Game(seeded(), 'campaign', 'forest')
  game.startWave()
  game.update(1)
  const first = game.enemies[0]
  assert.equal(game.visibility(first), 0)
  assert.equal(game.shoot(first), 'miss')
  assert.equal(game.illuminate(), true)
  assert.equal(game.visibility(first), 1)
  assert.equal(game.illuminate(), false)
  game.freeze()
  game.update(3)
  assert.equal(game.light, 5)
  game.update(5)
  assert.equal(game.light, 0)
  assert.equal(game.illuminate(), false)
  game.update(10)
  assert.equal(game.illuminate(), true)
})

test('油桶连锁引爆两只自爆者，单发只记一次命中，死亡不重复计分', () => {
  const game = new Game(seeded(), 'campaign', 'city')
  game.plan.roster = ['bomber', 'bomber', 'walker']
  game.startWave()
  for (let i = 0; i < 160; i++) game.update(.05)
  for (const e of [...game.barrels, ...game.enemies]) Object.assign(e, { lane: 0, progress: .5 })
  assert.equal(game.shoot(undefined, false, game.barrels[0]), 'barrel')
  assert.equal(game.blastCount, 5)
  assert.equal(game.waveStats.hits, 1)
  assert.equal(game.kills, 3)
  assert.equal(game.credits, 50)
  assert.equal(game.score, 65)
  assert.equal(game.remainingEnemies, 0)
  game.update(.25)
  assert.equal(game.shoot(undefined, false, game.barrels[0]), 'miss')
  game.update(.5)
  assert.equal(game.phase, 'shop')
  game.nextWave()
  assert.equal(game.barrels.filter(b => !b.spent).length, 3)
})

test('抵达围栏的自爆者只攻击一次，不奖励玩家，也不阻塞过波', () => {
  const game = new Game(seeded(), 'campaign', 'forest')
  game.plan.roster = ['bomber']
  game.startWave()
  for (let i = 0; i < 400; i++) game.update(.05)
  assert.equal(game.phase, 'shop')
  assert.equal(game.health, 75)
  assert.equal(game.blastCount, 1)
  assert.equal(game.kills, 0)
  assert.equal(game.score, 0)
  assert.equal(game.livingEnemies, 0)
  assert.equal(game.remainingEnemies, 0)
})

test('新地图战役与无尽都保留首领，城市加量不突破上限', () => {
  for (const mode of ['campaign', 'endless']) {
    for (let i = 0; i < (mode === 'campaign' ? 5 : 100); i++) {
      const forest = planWave(mode, i, seeded(), 'forest')
      const city = planWave(mode, i, seeded(), 'city')
      for (const { roster } of [forest, city]) {
        assert.ok(roster.includes('bomber'))
        assert.equal(roster.filter(kind => kind === 'boss').length, Number(i % 5 === 4))
      }
      assert.ok(city.roster.length >= forest.roster.length && city.roster.length <= 60)
    }
  }
})

test('霰弹枪多目标一击只记一次开火、命中与弹药回收', () => {
  const game = new Game(seeded(), 'endless')
  game.plan.roster = ['walker', 'walker', 'heavy']
  game.unlocked[3] = true
  game.equip(3)
  game.ranks.refund = 1
  game.startWave()
  for (let i = 0; i < 160; i++) game.update(.05)
  const [a, b, c] = game.enemies
  c.progress = 1
  c.attack = .7
  assert.equal(game.shoot(a, true, undefined, [
    { enemy: b, head: true }, { enemy: b, head: true }, { enemy: c, head: false },
    { enemy: c, head: false },
  ]), 'critical')
  assert.deepEqual(game.pelletResults, ['critical', 'critical', 'miss', 'hit', 'hit'])
  assert.equal(game.ammo, 6)
  assert.equal(game.kills, 2)
  assert.equal(game.waveStats.shots, 1)
  assert.equal(game.waveStats.hits, 1)
  assert.equal(c.hp, 3)
  assert.equal(c.progress, .91)
  assert.equal(c.attack, 0)
  assert.equal(game.shoot(), 'blocked')
  game.update(.85)
  assert.equal(game.shoot(), 'miss')
  assert.equal(game.ammo, 5)
  assert.equal(game.waveStats.hits, 1)
})

test('监工在波次生成时抽取能力，三种能力分别影响伤害、同伴和蓄力', () => {
  assert.equal(planWave('campaign', 3, seeded()).ability, undefined)
  for (const [i, ability] of ['armor', 'rally', 'assault'].entries()) {
    const game = new Game(seeded())
    game.plan = planWave('campaign', 4, () => i / 3)
    assert.equal(game.plan.ability, ability)
    game.plan.roster = ['boss', 'walker']
    game.startWave()
    for (let n = 0; n < 80; n++) game.update(.05)
    const [boss, ally] = game.enemies
    boss.progress = .4
    ally.lane = boss.lane
    ally.progress = .4
    game.shoot(boss, true)
    assert.equal(boss.hp, i === 0 ? 60 : 58)
    assert.equal(boss.armor, i === 0 ? 10 : 0)
    game.update(.1)
    assert.ok(Math.abs(ally.progress - .4 - .0062 * (i === 1 ? 1.35 : 1)) < 1e-8)
    boss.progress = 1
    game.update(.5)
    assert.ok(Math.abs(boss.attack - (i === 2 ? .3 : .2)) < 1e-8)
    game.freeze()
    const before = boss.attack
    game.update(.5)
    assert.equal(boss.attack, before)
  }
})

test('医院每轮停电可启用一次备用电源，时停冻结供电计时', () => {
  const game = new Game(seeded(), 'campaign', 'hospital')
  game.startWave()
  assert.equal(game.illuminate(), false)
  for (let i = 0; i < 161; i++) game.update(.05)
  assert.equal(game.blackout, true)
  assert.ok(game.visibility(game.enemies[0]) < 1)
  assert.ok(game.illuminate())
  assert.equal(game.blackout, false)
  assert.equal(game.illuminate(), false)
  const before = game.light
  game.freeze()
  game.update(3)
  assert.equal(game.light, before)
  for (let i = 0; i < 240; i++) game.update(.05)
  assert.ok(game.blackout)
  assert.ok(game.illuminate())
})

test('尖叫者加速附近同伴，击退后立即解除，不叠加', () => {
  const game = new Game(seeded(), 'campaign', 'hospital')
  game.plan.roster = ['screamer', 'screamer', 'walker']
  game.startWave()
  for (let i = 0; i < 140; i++) game.update(.05)
  const [a, b, target] = game.enemies
  for (const enemy of game.enemies) Object.assign(enemy, { progress: .35, lane: 0 })
  game.update(.1)
  assert.ok(Math.abs(target.progress - .35 - .0052 * 1.45) < 1e-8)
  game.inventory.grenade = 1
  game.grenade([a, b])
  const before = target.progress
  game.update(.1)
  assert.equal(target.hastened, false)
  assert.ok(Math.abs(target.progress - before - .0052) < 1e-8)
})

test('喷吐者停在远处，死亡后在途酸液仍受时停控制，命中后才结算', () => {
  const game = new Game(seeded(), 'campaign', 'lab')
  game.plan.roster = ['spitter']
  game.startWave()
  for (let i = 0; i < 300 && !game.acid.length; i++) game.update(.05)
  const enemy = game.enemies[0]
  assert.equal(enemy.progress, .38)
  assert.equal(game.attackers, 0)
  assert.equal(game.acid.length, 1)
  game.freeze()
  game.inventory.grenade = 1
  game.grenade([enemy])
  game.update(3)
  assert.equal(game.phase, 'playing')
  assert.equal(game.health, 100)
  game.update(.75)
  assert.equal(game.health, 91)
  assert.equal(game.phase, 'shop')
})

test('培养舱提前预警，从两侧释放预告中的敌人，首领和人数保持正确', () => {
  for (const mode of ['campaign', 'endless']) {
    for (let i = 0; i < (mode === 'campaign' ? 5 : 100); i++) {
      const plan = planWave(mode, i, seeded(), 'lab')
      assert.deepEqual(plan.roster.slice(plan.rush, plan.rush + 2), ['screamer', 'spitter'])
      assert.equal(plan.pods.length, 2)
      for (const { start } of plan.pods) {
        assert.ok(start + 1 < plan.roster.length)
        assert.ok(!plan.roster.slice(start, start + 2).includes('boss'))
      }
      assert.equal(plan.roster.includes('boss'), i % 5 === 4)
      assert.ok(plan.roster.length <= 60)
    }
  }
  const game = new Game(seeded(), 'campaign', 'lab')
  game.startWave()
  for (let i = 0; i < 400 && !game.podWarning; i++) game.update(.05)
  assert.ok(game.podWarning)
  assert.equal(game.warningSeconds, 2)
  game.freeze()
  game.update(3)
  assert.equal(game.warningSeconds, 2)
  for (let i = 0; i < 50; i++) game.update(.05)
  const [a, b] = game.enemies.slice(game.plan.rush)
  assert.ok(a.lane < -.7 && b.lane > .7 && a.progress >= .27 && b.progress >= .27)
  assert.equal(game.remainingEnemies, game.plan.roster.length)
})

test('三组无尽强化分别支持冰冻追击、全枪装填和溢出防御', () => {
  const game = new Game(seeded(), 'endless')
  Object.assign(game.ranks, { ice: 1, shatter: 1, magazine: 1, reserves: 1, salvage: 1, medic: 1 })
  game.plan.roster = ['heavy', 'heavy', 'runner', 'runner', 'runner']
  game.startWave()
  for (let i = 0; i < 260; i++) game.update(.05)
  const [a, b] = game.enemies
  game.shoot(a)
  game.update(.25)
  game.shoot(b)
  game.update(.25)
  game.shoot(a)
  assert.equal(a.hp, 2)
  game.magazines[1] = 0
  game.reload()
  game.freeze()
  assert.equal(game.reloading, 0)
  assert.equal(game.magazines[1], game.capacity(1))
  assert.equal(game.ammo, game.capacity(0))
  game.health = 98
  game.inventory.grenade = 1
  game.grenade(game.enemies)
  assert.equal(game.health, 100)
  assert.equal(game.barrier, 2)
})

test('没有寒冰弹时，射失会中断碎冰弹的连续命中奖励', () => {
  const game = new Game(seeded(), 'endless')
  game.ranks.shatter = 1
  game.plan.roster = ['heavy']
  game.startWave()
  game.update(1)
  const [target] = game.enemies
  game.shoot(target)
  game.update(.25)
  game.shoot()
  game.update(.25)
  game.shoot(target)
  assert.equal(target.hp, 3)
  game.update(.25)
  game.shoot(target)
  assert.equal(target.hp, 1)
})

test('护木在抛壳时到达后端，闭锁后复位，各武器后坐和装填能回到静止状态', () => {
  assert.equal(pumpPosition(Infinity), 0)
  assert.equal(pumpPosition(pump.pull), 0)
  assert.equal(pumpPosition(pump.eject), 1)
  assert.equal(pumpPosition(pump.lock), 0)
  for (let i = 0; i < 4; i++) {
    assert.ok(recoilAt(.02, i) > recoilAt(.2, i))
    assert.equal(recoilAt(Infinity, i), 0)
    assert.equal(reloadMotion(.4, i === 3).dip, 1)
    for (const progress of [0, 1]) {
      const { dip, seat } = reloadMotion(progress, i === 3)
      assert.ok(!dip && Math.abs(seat) < .0001)
    }
  }
})

test('同一发霰弹依次击盾、破盾和击中身体，反馈顺序与伤害一致', () => {
  const game = new Game(seeded(), 'endless')
  game.plan.roster = ['shield']
  game.startWave()
  game.update(1)
  game.unlocked[3] = true
  game.equip(3)
  game.update(.5)
  const enemy = game.enemies[0]
  const extra = Array.from({ length: 5 }, () => ({ enemy, head: false }))
  assert.equal(game.shoot(enemy, false, undefined, extra), 'kill')
  assert.deepEqual(game.pelletResults, ['shield', 'shield', 'shield', 'break', 'hit', 'kill'])
  assert.equal(game.waveStats.hits, 1)
  game.update(.9)
  assert.equal(game.phase, 'shop')
  game.choices = []
  game.nextWave()
  assert.deepEqual(game.pelletResults, [])
})

test('雷暴只在室外闪光，减少动态效果时保留雨景且不闪光', () => {
  const game = new Game(seeded())
  game.plan.weather = 4
  game.elapsed = 4
  assert.equal(lighting(game, true).flash, 1)
  assert.equal(lighting(game, false).flash, 0)
  assert.equal(lighting(game, false).rain, true)
  game.elapsed = 4.24
  assert.ok(lighting(game, true).flash > 0)
  game.elapsed = 5
  assert.equal(lighting(game, true).flash, 0)
  const lab = new Game(seeded(), 'campaign', 'lab')
  lab.plan.weather = 4
  lab.elapsed = 4
  lab.rushUntil = 6
  const light = lighting(lab, true)
  assert.ok(light.alert && !light.rain && !light.flash)
})

test('静态环境光仍响应停电、供电和森林探照灯', () => {
  const hospital = new Game(seeded(), 'campaign', 'hospital')
  hospital.startWave()
  hospital.elapsed = 8.05
  const dark = lighting(hospital, false)
  assert.ok(dark.outage)
  assert.ok(hospital.illuminate())
  assert.notEqual(lighting(hospital, false).background, dark.background)
  const forest = new Game(seeded(), 'campaign', 'forest')
  forest.startWave()
  const unlit = lighting(forest, false)
  assert.ok(forest.illuminate())
  const lit = lighting(forest, false)
  assert.ok(lit.search)
  assert.notEqual(lit.surface, unlit.surface)
})

test('长局重抽优先展示剩余新卡，候选耗尽后不再扣费', () => {
  for (const remaining of [0, 1, 2, 3]) {
    const game = new Game(() => 0, 'endless')
    game.phase = 'shop'
    game.credits = 100
    const limited = Object.keys(perks).filter(key => Number.isFinite(perks[key][2]))
    for (const key of limited.slice(remaining)) game.ranks[key] = perks[key][2]
    const initial = ['cache', 'cover', 'aid']
    game.choices = [...initial]
    assert.equal(game.canReroll, remaining > 0)
    game.reroll()
    assert.equal(game.credits, remaining ? 50 : 100)
    assert.equal(new Set(game.choices).size, 3)
    assert.equal(game.choices.filter(key => !initial.includes(key)).length, remaining)
    if (remaining) assert.equal(game.rerollPrice, 100)
  }
})

test('城市无尽按 60 Hz 推进一小时，历史记录和场上对象保持有界', () => {
  const game = new Game(seeded(), 'endless', 'city')
  game.startWave()
  for (let tick = 0; tick < 3600 * 60; tick++) {
    game.update(1 / 60)
    if (game.phase === 'shop') {
      assert.ok(game.results.length <= 5)
      game.choose(game.choices.find(key => perks[key][2] !== Infinity) ?? game.choices[0])
      game.buy(2)
      game.nextWave()
      assert.equal(game.enemies.length + game.impacts.length + game.blasts.length, 0)
    }
    assert.equal(game.phase, 'playing')
    assert.ok(game.livingEnemies <= game.plan.limit)
    assert.ok(game.enemies.length <= game.plan.roster.length)
    const target = game.enemies.filter(e => e.death === null).sort((a, b) => b.progress - a.progress)[0]
    if (!game.ammo) game.reload()
    else if (target) game.shoot(target, true)
  }
  assert.ok(game.wave >= 100)
})

test('战役与无尽均从远端出怪，普通敌人横移受避让速度限制', () => {
  for (const mode of ['campaign', 'endless']) {
    for (const map of ['quarry', 'forest', 'city', 'hospital']) {
      const game = new Game(seeded(), mode, map)
      game.startWave()
      const seen = new Map()
      for (let i = 0; i < 220; i++) {
        game.update(.05)
        for (const enemy of game.enemies) {
          const last = seen.get(enemy)
          if (last === undefined) {
            assert.ok(enemy.progress < .01, map)
            assert.equal(enemy.approach, undefined)
          } else {
            assert.ok(Math.abs(enemy.lane - last) <= .22 * .05 + 1e-9, map)
          }
          seen.set(enemy, enemy.lane)
        }
      }
      assert.ok(seen.size >= 4)
      const before = game.enemies.map(e => [e.lane, e.progress])
      assert.ok(game.freeze())
      game.update(3)
      assert.deepEqual(game.enemies.map(e => [e.lane, e.progress]), before)
    }
  }
})

test('实验室两次预警使用不同深度，同一波的两组舱均按名单出场', () => {
  const game = new Game(seeded(), 'campaign', 'lab')
  game.startWave()
  const warnings = []
  const released = []
  for (let i = 0; i < 800 && released.length < 4; i++) {
    const pending = game.pendingPods
    const count = game.enemies.length
    game.update(.025)
    if (!pending && game.podWarning) {
      assert.equal(game.warningSeconds, 2)
      warnings.push(game.elapsed)
    }
    if (game.enemies.length === count) continue
    const enemy = game.enemies.at(-1)
    if (!enemy.approach) continue
    const pair = Math.floor(released.length / 2)
    assert.ok(game.elapsed - warnings[pair] >= 1.99)
    assert.equal(enemy.kind, game.plan.roster[enemy.id])
    assert.equal(Math.sign(enemy.lane), released.length % 2 ? 1 : -1)
    assert.equal(enemy.approach, game.openedPods)
    released.push(enemy.approach[0][0])
  }
  assert.deepEqual(released, [.27, .27, .13, .13])
})

test('五张地图的战役可完整结算，培养舱不替换首领或增加人数', () => {
  for (const map of ['quarry', 'forest', 'city', 'hospital', 'lab']) {
    const game = new Game(seeded(), 'campaign', map)
    game.startWave()
    let count = 0
    for (let i = 0; i < 5; i++) {
      count += game.plan.roster.length
      assert.equal(game.plan.roster.filter(k => k === 'boss').length, Number(i === 4))
      clear(game)
      game.buy(2)
      game.nextWave()
    }
    assert.equal(game.phase, 'won')
    assert.equal(game.totals.kills, count)
  }
})
