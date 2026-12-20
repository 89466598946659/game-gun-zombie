// 游戏规则和状态。这里不接触 DOM，可以脱离浏览器运行。
import { podWarningTime, lampDuration, lampCooldown, type Approach, type MapId } from './config/maps.ts'
import { weapons, shotgunIndex, scatter } from './config/weapons.ts'
import { acidAttack, enemyTypes, attackSeconds, type EnemyKind } from './config/enemies.ts'
import { upgrades, upgradeEffect, campaignUpgradeLevel, repairCost, repairAmount, obstacleStart, type Upgrade } from './config/upgrades.ts'
import { dailyChallenge, dailyRandom, type Challenge } from './challenges.ts'
import { RapidRun, rapidDuration, rapidChain, rapidMultiplier, bossBonus } from './rapid.ts'
import { planWave, type Mode } from './endless.ts'
import { perks, items, type Perk, type Item } from './config/perks.ts'
import { totalWaves, pacing } from './config/waves.ts'
import {
  accuracyGoal, streakGoal, streakWindow, streakBonusStep, maxStreakBonus, freezeDuration,
  criticalBonus, criticalMultiplier, waveBonus, rageSpeed, switchDelay,
} from './config/gameplay.ts'

export { weapons, enemyTypes, attackSeconds, upgrades, repairCost, repairAmount, obstacleStart, totalWaves, freezeDuration }
export type { EnemyKind, Upgrade }
export { conditions, waveNames } from './config/waves.ts'
export { medals } from './config/gameplay.ts'

export type Phase = 'ready' | 'playing' | 'shop' | 'paused' | 'lost' | 'won'

// lane：当前的左右位置，-1 到 1。route：逐渐靠拢的目标路线。
// progress：0 为远处起点，1 为抵达围栏。attack：下一次攻击的蓄力进度，0 到 1。
// hit：受击反应的剩余秒数。death：死亡后经过的秒数，存活时为 null。
export interface Position { lane: number; progress: number }
export interface Barrel extends Position { spent: boolean }
export interface ShotTarget { enemy?: Enemy; head: boolean; barrel?: Barrel }
export interface Enemy extends Position {
  id: number
  kind: EnemyKind
  hp: number
  maxHp: number
  armor: number
  shield: number
  chilled: number
  hastened: boolean
  route: number
  approach?: Approach
  side: number
  age: number
  attack: number
  hit: number
  death: number | null
}

export function enraged(enemy: Enemy) {
  return enemy.kind === 'boss' && enemy.hp > 0 && enemy.hp <= enemy.maxHp / 2
}

function emptyStats() {
  return { kills: 0, shots: 0, hits: 0, damage: 0, bestStreak: 0 }
}
export type WaveResult = ReturnType<typeof emptyStats> & { cleared: boolean; medal: boolean }

export function accuracy({ hits, shots }: Pick<WaveResult, 'hits' | 'shots'>) {
  return shots ? Math.floor(hits * 100 / shots) : 0
}

export class Game {
  readonly results: WaveResult[] = []
  private bossState: '待拦截' | '已拦截' | '已抵达' = '待拦截'

  // 当前波次的勋章进度。
  get challenge() {
    const stats = this.waveStats
    switch (this.wave) {
      case 0: return { met: accuracy(stats) >= accuracyGoal, status: `当前 ${accuracy(stats)}%` }
      case 1: return { met: stats.bestStreak >= streakGoal, status: `最高 ${stats.bestStreak} 连杀` }
      case 2: return { met: !stats.damage, status: `损失 ${stats.damage}%` }
      case 3: return { met: this.freezeReady, status: this.freezeReady ? '未使用' : '已使用' }
      default: return { met: this.bossState === '已拦截', status: this.bossState }
    }
  }

  readonly totals = emptyStats()
  readonly map: MapId
  barrels: Barrel[] = []
  blasts: (Position & { age: number; barrel: boolean })[] = []
  blastCount = 0
  // 围栏和路障累计受击次数，界面据此播放撞击声。
  fenceHits = 0
  private detonated = 0
  light = 0
  cooldown = 0

  // 与射线顺序一一对应，供渲染和音效区分盾牌、目标与落空。统计仍按扳机次数计算。
  readonly pelletResults: ReturnType<Game['pellet']>[] = []
  private lastHit?: Enemy
  acid: (Position & { age: number })[] = []
  get blackout() { return this.map === 'hospital' && this.elapsed % 12 >= 8 && !this.light }
  get pendingPods() {
    if (this.rapid) return this.rapid.pending
    return this.map === 'lab' ? this.plan.pods.find(pair => pair.start === this.spawned) : undefined
  }
  get podWarning() {
    return (this.phase === 'playing' || this.phase === 'paused') && !!this.pendingPods
  }
  openedPods?: Approach
  get warningSeconds() { return this.rapid?.warning ?? Math.max(0, Math.ceil(this.nextSpawn)) }
  get chargingSpitters() { return this.enemies.filter(e => e.kind === 'spitter' && e.death === null && e.progress >= acidAttack.stop).length }

  illuminate() {
    if (this.phase !== 'playing' || (this.map !== 'forest' && !this.blackout) || this.cooldown > 0) return false
    if (this.map === 'hospital') {
      this.light = 12 - this.elapsed % 12
      this.cooldown = this.light + 8
      return true
    }
    this.light = lampDuration
    this.cooldown = lampDuration + lampCooldown
    return true
  }

  visibility(enemy: Enemy) {
    if (this.blackout) return .32 + enemy.progress * .68
    if (this.map !== 'forest' || this.light > 0) return 1
    return Math.min(1, Math.max(0, (enemy.progress - .15) / .2))
  }

  readonly rapid?: RapidRun
  readonly mode: Mode
  get endless() { return this.mode === 'endless' }
  plan: ReturnType<typeof planWave>
  nextPlan?: ReturnType<typeof planWave>
  readonly ranks: Partial<Record<Perk, number>> = {}
  choices: Perk[] = []
  inventory = { grenade: 0, barrier: 0 }
  barrier = 0
  private revived = false
  private repairs = 0
  private extension = 0
  private rerolls = 0

  rank(key: Perk) { return this.ranks[key] ?? 0 }
  get maxHealth() { return 100 + this.rank('fort') * 20 }
  get repairPrice() { return Math.min(120, repairCost + this.repairs * 15) }
  get rerollPrice() { return 50 + this.rerolls * 50 }
  capacity(index: number) { return Math.ceil(weapons[index].capacity * (1 + .3 * this.rank('magazine'))) }

  private drawPerks() {
    const pool = (Object.keys(perks) as Perk[]).filter(key => this.rank(key) < perks[key][2])
    const other = pool.filter(key => !this.choices.includes(key))
    // 优先抽未展示的卡，长局只剩一两张新卡时再从旧选项中补齐。
    const previous = this.choices.slice()
    this.choices = Array.from({ length: 3 }, () => {
      const available = other.length ? other : previous
      return available.splice(Math.floor(this.random() * available.length), 1)[0]
    })
  }

  get canReroll() {
    return this.choices.length > 0 && (Object.keys(perks) as Perk[]).some(key =>
      !this.choices.includes(key) && this.rank(key) < perks[key][2])
  }

  reroll() {
    if (this.phase !== 'shop' || !this.canReroll || this.credits < this.rerollPrice) return
    this.credits -= this.rerollPrice
    this.rerolls++
    this.drawPerks()
  }

  choose(key: Perk) {
    if (this.phase !== 'shop' || !this.choices.includes(key)) return
    this.choices = []
    this.ranks[key] = this.rank(key) + 1
    if (key === 'fort') this.health += 20
    if (key === 'cache') this.credits += 100
    if (key === 'cover') this.barrier += 30
    if (key === 'aid') {
      this.barrier += Math.max(0, this.health + 30 - this.maxHealth)
      this.health = Math.min(this.maxHealth, this.health + 30)
    }
  }

  buyItem(key: Item) {
    const { limit, price } = items[key]
    if (!this.endless || this.phase !== 'shop' || this.inventory[key] >= limit || this.credits < price) return
    this.credits -= price
    this.inventory[key]++
  }

  deployBarrier() {
    if (this.phase !== 'playing' || !this.inventory.barrier) return false
    this.inventory.barrier--
    this.barrier += 40
    return true
  }

  grenade(targets: Enemy[]) {
    if (this.phase !== 'playing' || !this.inventory.grenade) return false
    this.inventory.grenade--
    for (const enemy of new Set(targets)) this.damageEnemy(enemy, 8, false)
    return true
  }

  freezes = 1
  get freezeReady() { return this.freezes > 0 && this.frozen <= 0 }
  frozen = 0
  get boss() { return this.enemies.find(e => e.kind === 'boss' && e.death === null) }

  freeze() {
    if (this.phase !== 'playing' || !this.freezeReady || !this.enemies.some(e => e.death === null)) return false
    this.freezes--
    this.frozen = freezeDuration
    if (this.rank('reserves')) {
      this.reloading = 0
      this.magazines[this.weaponIndex] = this.weapon.capacity
      if (this.rank('magazine')) this.magazines = weapons.map((_, i) => this.capacity(i))
    }
    return true
  }

  phase: Phase = 'ready'
  wave = 0
  health = 100
  credits = 0
  score = 0
  kills = 0
  levels = { armor: 0, obstacle: 0 }
  waveStats = emptyStats()

  // 已抵达围栏的存活敌人数量。
  get attackers() {
    return this.enemies.reduce((n, e) => n + Number(e.progress === 1 && e.death === null), 0)
  }
  streak = 0
  weaponIndex = 0
  unlocked = weapons.map((_, i) => i === 0)
  magazines = weapons.map(weapon => weapon.capacity as number)
  enemies: Enemy[] = []
  recover = 0
  reloading = 0
  impact = 0
  elapsed = 0
  rushUntil = 0
  readonly impacts: { lane: number; time: number; kind: EnemyKind }[] = []
  private nextSpawn: number = pacing.firstSpawn
  private spawned = 0
  private streakTime = 0
  private readonly random: () => number

  constructor(random = Math.random, mode: Mode = 'campaign', map: MapId = 'quarry',
    challenge: Challenge = 'standard', date?: Date) {
    const daily = mode === 'rapid' && challenge === 'daily' ? dailyChallenge(date) : undefined
    if (daily) {
      map = daily.map
      random = dailyRandom(daily.seed)
    }
    this.map = map
    this.mode = mode
    if (mode === 'rapid') {
      this.rapid = new RapidRun(random, challenge, daily?.date ?? '')
      if (challenge === 'shotgun') {
        this.unlocked.fill(false)
        this.unlocked[shotgunIndex] = true
        this.weaponIndex = shotgunIndex
      } else this.unlocked.fill(true)
      this.inventory = { grenade: 2, barrier: 1 }
    }
    this.plan = planWave(mode, 0, random, map)
    this.random = random
  }

  // 随机选择路线，优先选远处敌人较少的。监工固定走中间。
  private enter(kind: EnemyKind, path?: Approach, direction = 0) {
    const candidates = this.map === 'lab' ? [-.32, -.16, 0, .16, .32] : [-.94, -.63, -.32, 0, .32, .63, .94]
    let lane = 0
    let best = -Infinity
    if (kind !== 'boss') {
      for (const candidate of candidates) {
        let score = this.random()
        for (const e of this.enemies) {
          if (e.death !== null || e.progress > 0.6) continue
          score -= Math.max(0, 1 - Math.abs(e.lane - candidate)) * (1 - e.progress) * 2
        }
        if (score > best) {
          best = score
          lane = candidate
        }
      }
    }
    const pair = kind === 'boss' ? undefined : this.plan.pods.find(p => this.spawned === p.start || this.spawned === p.start + 1)
    const approach = path ?? pair?.path
    const side = pair ? (this.spawned === pair.start ? -1 : 1) : direction
    if (approach) lane = side * approach[0][1]
    const destination = approach ? side * approach[approach.length - 1][1] : lane * .8
    const hp = kind === 'boss' ? this.plan.bossHp : enemyTypes[kind].hp
    this.enemies.push({
      id: this.spawned++, kind, lane, approach, side, route: destination + (this.random() - 0.5) * 0.4,
      armor: kind === 'boss' && this.plan.ability === 'armor' ? 12 : 0,
      hp, maxHp: hp, shield: kind === 'shield' ? 4 : 0, chilled: 0, hastened: false, progress: approach?.[0][0] ?? 0, attack: 0, age: 0, hit: 0, death: null,
    })
  }

  // 一边向目标路线靠拢，一边避开前后距离相近的同伴。
  private advanceLane(enemy: Enemy, dt: number) {
    let steer = (enemy.route - enemy.lane) * .35
    const path = enemy.approach
    if (path) {
      for (let i = 1; i < path.length; i++) {
        const [end, to] = path[i]
        if (enemy.progress >= end) continue
        const [start, from] = path[i - 1]
        const t = (enemy.progress - start) / (end - start)
        const target = enemy.side * (from + (to - from) * t * t * (3 - 2 * t))
        steer = (target - enemy.lane) * 5
        break
      }
    }
    for (const other of this.enemies) {
      if (other === enemy || other.death !== null || Math.abs(other.progress - enemy.progress) > 0.18) continue
      const distance = enemy.lane - other.lane
      const gap = 0.33 + enemy.progress * 0.12
      const side = Math.sign(distance) || (enemy.id > other.id ? 1 : -1)
      steer += side * Math.max(0, gap - Math.abs(distance)) * 2
    }
    const limit = path && enemy.progress < path[path.length - 1][0] ? .68 : .22
    enemy.lane = Math.max(-1, Math.min(1, enemy.lane + Math.max(-limit, Math.min(limit, steer)) * dt))
  }

  get streakFraction() { return this.streakTime / (this.rapid ? rapidChain : streakWindow) }
  get multiplier() { return this.rapid ? rapidMultiplier(this.streak) : 1 }
  get weapon() {
    const base = weapons[this.weaponIndex]
    if (this.rapid?.boost === 'fire') return { ...base, recover: base.recover / 1.5 }
    if (!this.endless) return base
    return { ...base, capacity: this.capacity(this.weaponIndex),
      recover: base.recover * (1 - .12 * this.rank('rapid')) * (this.rank('frenzy') && this.streak >= 3 ? .8 : 1),
      reload: base.reload * (1 - .2 * this.rank('reload')) * (this.plan.event === 'drought' ? 1.3 : 1) }
  }
  get ammo() { return this.magazines[this.weaponIndex] }
  // 只统计已经出场的敌人。remainingEnemies 还包括尚未出场的。
  get livingEnemies() { return this.spawned - this.waveStats.kills - this.detonated }
  get remainingEnemies() { return this.rapid ? this.livingEnemies : this.plan.roster.length - this.waveStats.kills - this.detonated }

  startWave() {
    if (this.phase !== 'ready') return
    this.beginWave()
  }

  private beginWave() {
    this.bossState = '待拦截'
    this.extension = this.rerolls = 0
    this.inventory.grenade = Math.min(items.grenade.limit, this.inventory.grenade + this.rank('supply'))
    this.enemies = []
    this.openedPods = undefined
    this.detonated = this.light = this.cooldown = 0
    this.blasts = []
    this.pelletResults.length = 0
    this.lastHit = undefined
    this.acid = []
    this.barrels = this.map === 'city' ? [-.68, 0, .68].map((lane, i) => ({
      lane: lane + (this.random() - .5) * .12, progress: (i === 1 ? .3 : .48) + this.random() * .16, spent: false,
    })) : []
    this.waveStats = emptyStats()
    this.impact = 0
    this.freezes = this.rapid ? 2 : 1
    this.frozen = 0
    this.elapsed = this.rushUntil = 0
    this.impacts.length = 0
    this.spawned = 0
    this.nextSpawn = pacing.firstSpawn
    this.recover = 0
    this.reloading = 0
    this.streak = 0
    this.streakTime = 0
    this.magazines = weapons.map((_, i) => this.capacity(i))
    this.phase = 'playing'
  }

  // 推进 dt 秒。处理顺序不能随意调换：计时、出怪、敌人行动，最后结算本波。
  update(dt: number) {
    if (this.phase !== 'playing') return
    if (this.rapid) dt = Math.min(dt, rapidDuration - this.rapid.time)
    this.impact = Math.max(0, this.impact - dt)
    this.recover = Math.max(0, this.recover - dt)
    // 敌人和连杀使用 worldDt，时停期间不走。玩家的动作仍使用 dt。
    const worldDt = Math.max(0, dt - this.frozen)
    this.frozen = Math.max(0, this.frozen - dt)
    this.streakTime -= worldDt
    if (this.streakTime < 1e-8) this.streakTime = 0
    if (this.streakTime === 0) this.streak = 0
    if (this.reloading > 0) {
      this.reloading = Math.max(0, this.reloading - dt)
      if (this.reloading === 0) this.magazines[this.weaponIndex] = this.weapon.capacity
    }
    this.elapsed += worldDt
    this.light = Math.max(0, this.light - worldDt)
    this.cooldown = Math.max(0, this.cooldown - worldDt)
    if (this.blasts.length) this.blasts = this.blasts.filter(blast => (blast.age += dt) < .9)
    while (this.impacts.length && this.elapsed - this.impacts[0].time > 0.55) this.impacts.shift()
    this.acid = this.acid.filter(drop => {
      drop.age += worldDt
      if (drop.age < acidAttack.flight) return true
      this.damageFence({ kind: 'spitter', lane: drop.lane })
      return false
    })
    if (this.rapid) {
      const previousDrops = this.rapid.drops
      this.rapid.advance(dt, worldDt, this.map, this.livingEnemies, (kind, path, side) => {
        if (path) {
          this.openedPods = path
          this.rushUntil = this.elapsed + pacing.rushDuration
        }
        this.enter(kind, path, side)
      })
      if (previousDrops !== this.rapid.drops) {
        const supply = this.rapid.supplies[this.rapid.drops - 1]
        if (supply === 'repair' && this.health > 0) this.health = Math.min(this.maxHealth, this.health + 20)
        if (supply === 'ammo') {
          this.reloading = 0
          this.magazines = weapons.map((_, i) => this.capacity(i))
        }
      }
      this.plan.stage = this.plan.weather = this.rapid.stage
      this.plan.name = this.rapid.name
    } else this.spawnWave(worldDt)
    const screamers = this.enemies.filter(e => e.kind === 'screamer' && e.death === null)
    const leader = this.plan.ability === 'rally' ? this.boss : undefined
    for (const enemy of this.enemies) {
      if (enemy.death !== null) {
        enemy.death += dt
        continue
      }
      const type = enemyTypes[enemy.kind]
      const movement = worldDt * (enraged(enemy) ? rageSpeed : 1)
      enemy.chilled = Math.max(0, enemy.chilled - worldDt)
      enemy.age += movement
      enemy.hit = Math.max(0, enemy.hit - dt)
      const stop = enemy.kind === 'spitter' ? acidAttack.stop : 1
      if (enemy.progress < stop) {
        this.advanceLane(enemy, movement)
        const slow = enemy.progress >= obstacleStart ? upgradeEffect('obstacle', this.levels.obstacle) / 100 : 0
        const speed = (type.speed + pacing.speedStep * this.plan.stage) * this.plan.speed * (1 - slow) * (enemy.chilled > 0 ? .65 : 1)
        const boosted = leader && leader.death === null && enemy !== leader
          && Math.hypot(enemy.lane - leader.lane, (enemy.progress - leader.progress) * 2) < .85
        enemy.hastened = enemy.kind !== 'screamer' && screamers.some(source =>
          source.death === null && Math.hypot(enemy.lane - source.lane, (enemy.progress - source.progress) * 2) < .85)
        const haste = enemy.hastened ? 1.45 : boosted ? 1.35 : 1
        enemy.progress = Math.min(stop, enemy.progress + speed * movement * haste)
        if (enemy.kind === 'boss' && enemy.progress === 1) this.bossState = '已抵达'
        continue
      }
      enemy.hastened = false
      // 喷吐者在远处停下蓄力，其他敌人在围栏边攻击。
      const assault = enemy.kind === 'boss' && this.plan.ability === 'assault'
      enemy.attack += movement * (assault ? 1.5 : 1) / attackSeconds[enemy.kind]
      if (enemy.attack >= 1) {
        enemy.attack -= 1
        if (enemy.kind === 'spitter') {
          this.acid.push({ lane: enemy.lane, progress: enemy.progress, age: 0 })
          continue
        }
        this.damageFence(enemy)
        if (enemy.kind === 'bomber') {
          enemy.death = 0
          this.detonated++
          this.explode(enemy, false)
        }
      }
    }
    // 尸体保留三秒。极速只判定时间和防线，其余模式等最后一个敌人倒下。
    this.enemies = this.enemies.filter(enemy => enemy.death === null || enemy.death < 3)
    const cleared = this.health > 0 && (this.rapid ? this.rapid.time >= rapidDuration
      : !this.acid.length && this.spawned === this.plan.roster.length
      && this.enemies.every(enemy => enemy.death !== null && enemy.death >= 0.64))
    if (this.health > 0 && !cleared) return

    this.results.push({ ...this.waveStats, cleared, medal: this.mode === 'campaign' && cleared && this.challenge.met })
    if (this.endless && this.results.length > 5) this.results.shift()
    for (const key of ['kills', 'hits', 'shots', 'damage'] as const) this.totals[key] += this.waveStats[key]
    this.totals.bestStreak = Math.max(this.totals.bestStreak, this.waveStats.bestStreak)
    if (!cleared) this.phase = 'lost'
    else if (this.rapid || (!this.endless && this.wave + 1 === totalWaves)) this.phase = 'won'
    else {
      this.nextPlan = planWave(this.mode, this.wave + 1, this.random, this.map)
      if (this.endless) {
        this.barrier = 0
        this.health = Math.min(this.maxHealth, this.health + 10 * this.rank('medic'))
        this.drawPerks()
      }
      this.credits += waveBonus
      this.phase = 'shop'
    }
  }

  private spawnWave(worldDt: number) {
    const roster = this.plan.roster
    this.nextSpawn -= worldDt
    // 提前清空场上敌人时，缩短下一个敌人的等待时间。
    const living = this.livingEnemies
    if (this.spawned && !living && !this.podWarning) this.nextSpawn = Math.min(this.nextSpawn, this.wave < 2 ? pacing.earlyWait : pacing.lateWait)
    // 达到本波存活上限时暂缓出怪，给玩家喘息的机会。
    const crowded = living >= this.plan.limit
    if (worldDt > 0 && !crowded && this.spawned < roster.length && this.nextSpawn <= 0) {
      const rush = this.plan.rush
      const opening = this.pendingPods
      if (opening || this.spawned === rush) {
        this.openedPods = opening?.path
        this.rushUntil = this.elapsed + pacing.rushDuration
      }
      this.enter(roster[this.spawned])
      const grouped = opening || (this.spawned > rush && this.spawned < rush + this.plan.size)
      const gap = grouped ? pacing.rushGap : this.plan.gap(this.spawned)
      this.nextSpawn = this.podWarning ? podWarningTime : gap * (1 - pacing.jitter + this.random() * 2 * pacing.jitter)
    }
  }

  private damageFence(enemy: Pick<Enemy, 'kind' | 'lane'>) {
    const type = enemyTypes[enemy.kind]
    const multiplier = 1 - upgradeEffect('armor', this.levels.armor) / 100
    const incoming = Math.round(type.damage * multiplier)
    const damage = Math.min(this.health, Math.max(0, incoming - this.barrier))
    this.barrier = Math.max(0, this.barrier - incoming)
    this.waveStats.damage += damage
    this.health -= damage
    if (!this.health && this.rank('revive') && !this.revived) {
      this.revived = true
      this.health = 30
    }
    this.impacts.push({ lane: enemy.lane, time: this.elapsed, kind: enemy.kind })
    this.fenceHits++
    this.impact = 0.5
  }

  // 以道路坐标判定范围。先标记引爆源，再传播伤害，防止互相引爆时重复结算。
  private explode(origin: Position, barrel: boolean) {
    this.blastCount++
    this.blasts.push({ lane: origin.lane, progress: origin.progress, age: 0, barrel })
    const nearby = (other: Position) => Math.hypot((other.lane - origin.lane) / .8,
      (other.progress - origin.progress) / .36) <= (barrel ? 1.12 : .85)
    for (const other of this.barrels) {
      if (!other.spent && nearby(other)) this.ignite(other)
    }
    for (const other of this.enemies) {
      if (other.death === null && nearby(other)) this.damageEnemy(other, barrel ? 8 : 5, false)
    }
  }

  private ignite(barrel: Barrel) {
    barrel.spent = true
    this.explode(barrel, true)
  }

  nextWave() {
    if (this.phase !== 'shop' || this.choices.length || !this.nextPlan) return
    this.plan = this.nextPlan
    this.nextPlan = undefined
    this.wave += 1
    this.beginWave()
  }

  // enemy 是渲染器在准星处找到的目标。没有命中目标的射击同样消耗弹药。
  shoot(enemy?: Enemy, head = false, barrel?: Barrel, extra: ShotTarget[] = []) {
    if (this.phase !== 'playing' || this.recover > 0 || this.reloading > 0) return 'blocked'
    if (this.ammo === 0) return 'empty'
    this.pelletResults.length = 0
    this.waveStats.shots++
    if (this.rapid?.boost !== 'ammo') this.magazines[this.weaponIndex] -= 1
    this.recover = this.weapon.recover
    const targets: ShotTarget[] = [{ enemy, head, barrel }]
    if (this.weaponIndex === shotgunIndex) targets.push(...extra.slice(0, scatter.length - 1))
    let result: ReturnType<Game['pellet']> = 'miss'
    const order = ['miss', 'shield', 'break', 'hit', 'barrel', 'kill', 'critical']
    const pushed = new Set<Enemy>()
    for (const target of targets) {
      const hit = this.pellet(target)
      this.pelletResults.push(hit)
      if (order.indexOf(hit) > order.indexOf(result)) result = hit
      if (this.weaponIndex === shotgunIndex && hit === 'hit' && target.enemy) pushed.add(target.enemy)
    }
    for (const victim of pushed) {
      if (victim.death !== null || victim.kind === 'boss' || victim.progress < .65) continue
      victim.progress -= .09
      victim.attack = 0
    }
    if (result !== 'miss') this.waveStats.hits++
    else this.lastHit = undefined
    if (result === 'critical' && this.rank('refund')) this.magazines[this.weaponIndex]++
    return result
  }

  private pellet({ enemy, head, barrel }: ShotTarget) {
    if (barrel && this.barrels.includes(barrel) && !barrel.spent) {
      this.ignite(barrel)
      return 'barrel'
    }
    if (!enemy || enemy.death !== null || !this.visibility(enemy)) return 'miss'
    if (enemy.shield && !head && this.rapid?.boost !== 'pierce') {
      enemy.shield = Math.max(0, enemy.shield - (this.weaponIndex === 2 ? 4 : this.weapon.damage))
      enemy.hit = .2
      return enemy.shield ? 'shield' : 'break'
    }
    const shatter = this.rank('shatter') && (this.lastHit === enemy || enemy.chilled > 0)
    this.lastHit = enemy
    if (this.rank('ice') || this.rapid?.boost === 'ice') enemy.chilled = 2
    if (head && this.frozen > 0 && this.rank('time')) {
      const bonus = Math.min(.3, 2 - this.extension)
      this.extension += bonus
      this.frozen += bonus
    }
    return this.damageEnemy(enemy, (shatter ? 1 : 0) + this.weapon.damage * (head ? criticalMultiplier + this.rank('precision') * .5 : 1), head)
  }

  private damageEnemy(enemy: Enemy, amount: number, head: boolean) {
    if (enemy.death !== null) return 'miss'
    const absorbed = Math.min(amount, enemy.armor)
    enemy.armor -= absorbed
    enemy.hp -= amount - absorbed
    enemy.hit = 0.20
    if (enemy.hp > 0) return 'hit'
    if (enemy.kind === 'boss' && enemy.progress < 1) this.bossState = '已拦截'
    enemy.death = 0
    this.kills++
    this.waveStats.kills++
    this.streak++
    if (this.rank('salvage') && this.streak % 5 === 0) {
      const restored = Math.min(4, this.maxHealth - this.health)
      this.health += restored
      if (this.rank('medic')) this.barrier += 4 - restored
    }
    this.waveStats.bestStreak = Math.max(this.waveStats.bestStreak, this.streak)
    this.streakTime = this.rapid ? rapidChain : streakWindow
    const reward = enemyTypes[enemy.kind].bounty + (head ? criticalBonus : 0)
    if (this.rapid) {
      if (head) this.rapid.headKills++
      this.score += this.rapid.killScore(reward, head, this.streak)
      if (enemy.kind === 'boss') {
        this.rapid.bossKilled = true
        this.score += bossBonus
      }
    } else {
      this.score += reward + Math.min((this.streak - 1) * streakBonusStep, maxStreakBonus)
      this.credits += reward * this.plan.bounty
    }
    if (enemy.kind === 'bomber') this.explode(enemy, false)
    return head ? 'critical' : 'kill'
  }

  reload() {
    if (this.phase !== 'playing' || this.ammo === this.weapon.capacity || this.reloading > 0) return false
    this.reloading = this.weapon.reload
    return true
  }

  // 切枪会取消换弹，并让下一次射击稍有延迟。
  equip(index: number) {
    if (!this.unlocked[index] || this.weaponIndex === index) return
    this.weaponIndex = index
    this.reloading = 0
    this.recover = Math.max(this.recover, switchDelay)
  }

  // 购买未解锁的武器；已拥有的武器则直接装备。
  buy(index: number) {
    if (this.phase !== 'shop') return
    if (!this.unlocked[index]) {
      const price = weapons[index].price
      if (this.credits < price) return
      this.credits -= price
      this.unlocked[index] = true
    }
    this.equip(index)
  }

  // 本模式下升级的最高等级。
  get upgradeLimit() { return this.endless ? upgrades.armor.prices.length : campaignUpgradeLevel }

  upgrade(key: Upgrade) {
    const cost = upgrades[key].prices[this.levels[key]]
    if (this.phase !== 'shop' || this.levels[key] >= this.upgradeLimit || this.credits < cost) return
    this.credits -= cost
    this.levels[key]++
  }

  repair() {
    if (this.phase !== 'shop' || this.credits < this.repairPrice || this.health === this.maxHealth) return
    this.credits -= this.repairPrice
    if (this.endless) this.repairs++
    this.health = Math.min(this.maxHealth, this.health + repairAmount)
  }
}
