// 游戏规则和状态。这里不接触 DOM，可以脱离浏览器运行。
import { weapons } from './config/weapons.ts'
import { enemyTypes, attackSeconds, type EnemyKind } from './config/enemies.ts'
import { upgrades, repairCost, repairAmount, obstacleStart, type Upgrade } from './config/upgrades.ts'
import { waves, totalWaves, rushStart, rushSize, pacing, spawnGap } from './config/waves.ts'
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
export interface Enemy {
  id: number
  kind: EnemyKind
  hp: number
  lane: number
  route: number
  progress: number
  age: number
  attack: number
  hit: number
  death: number | null
}

export function enraged(enemy: Enemy) {
  return enemy.kind === 'boss' && enemy.hp > 0 && enemy.hp <= enemyTypes.boss.hp / 2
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

  get totals() {
    return this.results.reduce((total, w) => ({
      kills: total.kills + w.kills, hits: total.hits + w.hits, shots: total.shots + w.shots,
      bestStreak: Math.max(total.bestStreak, w.bestStreak), damage: total.damage + w.damage,
    }), emptyStats())
  }

  freezeReady = true
  frozen = 0
  get boss() { return this.enemies.find(e => e.kind === 'boss' && e.death === null) }

  freeze() {
    if (this.phase !== 'playing' || !this.freezeReady || !this.enemies.some(e => e.death === null)) return false
    this.freezeReady = false
    this.frozen = freezeDuration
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
  get nextRoster() { return waves[this.wave + 1] ?? [] }
  // 已抵达围栏的存活敌人数量。
  get attackers() {
    return this.enemies.reduce((n, e) => n + Number(e.progress === 1 && e.death === null), 0)
  }
  streak = 0
  weaponIndex = 0
  unlocked = [true, false, false]
  magazines = weapons.map(weapon => weapon.capacity as number)
  enemies: Enemy[] = []
  recover = 0
  reloading = 0
  impact = 0
  elapsed = 0
  rushUntil = 0
  readonly impacts: { lane: number; time: number }[] = []
  private nextSpawn: number = pacing.firstSpawn
  private spawned = 0
  private streakTime = 0
  private readonly random: () => number

  constructor(random = Math.random) {
    this.random = random
  }

  // 随机选择路线，优先选远处敌人较少的。监工固定走中间。
  private enter(kind: EnemyKind) {
    const candidates = [-0.94, -0.63, -0.32, 0, 0.32, 0.63, 0.94]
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
    this.enemies.push({
      id: this.spawned++, kind, lane, route: lane * 0.8 + (this.random() - 0.5) * 0.4,
      hp: enemyTypes[kind].hp, progress: 0, attack: 0, age: 0, hit: 0, death: null,
    })
  }

  // 一边向目标路线靠拢，一边避开前后距离相近的同伴。
  private advanceLane(enemy: Enemy, dt: number) {
    let steer = (enemy.route - enemy.lane) * 0.35
    for (const other of this.enemies) {
      if (other === enemy || other.death !== null || Math.abs(other.progress - enemy.progress) > 0.18) continue
      const distance = enemy.lane - other.lane
      const gap = 0.33 + enemy.progress * 0.12
      const side = Math.sign(distance) || (enemy.id > other.id ? 1 : -1)
      steer += side * Math.max(0, gap - Math.abs(distance)) * 2
    }
    enemy.lane = Math.max(-1, Math.min(1, enemy.lane + Math.max(-0.22, Math.min(0.22, steer)) * dt))
  }

  get streakFraction() { return this.streakTime / streakWindow }
  get weapon() { return weapons[this.weaponIndex] }
  get ammo() { return this.magazines[this.weaponIndex] }
  // 只统计已经出场的敌人。remainingEnemies 还包括尚未出场的。
  get livingEnemies() { return this.spawned - this.waveStats.kills }
  get remainingEnemies() { return waves[this.wave].length - this.waveStats.kills }

  startWave() {
    if (this.phase !== 'ready' && this.phase !== 'shop') return
    this.enemies = []
    this.waveStats = emptyStats()
    this.impact = 0
    this.freezeReady = true
    this.frozen = 0
    this.elapsed = this.rushUntil = 0
    this.impacts.length = 0
    this.spawned = 0
    this.nextSpawn = pacing.firstSpawn
    this.recover = 0
    this.reloading = 0
    this.streak = 0
    this.streakTime = 0
    this.magazines = weapons.map(weapon => weapon.capacity)
    this.phase = 'playing'
  }

  // 推进 dt 秒。处理顺序不能随意调换：计时、出怪、敌人行动，最后结算本波。
  update(dt: number) {
    if (this.phase !== 'playing') return
    this.impact = Math.max(0, this.impact - dt)
    this.recover = Math.max(0, this.recover - dt)
    // 敌人和连杀使用 worldDt，时停期间不走。玩家的动作仍使用 dt。
    const worldDt = Math.max(0, dt - this.frozen)
    this.frozen = Math.max(0, this.frozen - dt)
    this.streakTime = Math.max(0, this.streakTime - worldDt)
    if (this.streakTime === 0) this.streak = 0
    if (this.reloading > 0) {
      this.reloading = Math.max(0, this.reloading - dt)
      if (this.reloading === 0) this.magazines[this.weaponIndex] = this.weapon.capacity
    }
    const roster = waves[this.wave]
    this.elapsed += worldDt
    while (this.impacts.length && this.elapsed - this.impacts[0].time > 0.55) this.impacts.shift()
    this.nextSpawn -= worldDt
    // 提前清空场上敌人时，缩短下一个敌人的等待时间。
    const living = this.livingEnemies
    if (this.spawned && !living) this.nextSpawn = Math.min(this.nextSpawn, this.wave < 2 ? pacing.earlyWait : pacing.lateWait)
    // 最后一波敌人过多时暂缓出怪，给玩家喘息的机会。
    const crowded = this.wave === totalWaves - 1 && living >= pacing.finalLimit
    if (worldDt > 0 && !crowded && this.spawned < roster.length && this.nextSpawn <= 0) {
      const rush = rushStart[this.wave]
      if (this.spawned === rush) this.rushUntil = this.elapsed + pacing.rushDuration
      this.enter(roster[this.spawned])
      const grouped = this.spawned > rush && this.spawned < rush + rushSize[this.wave]
      const gap = grouped ? pacing.rushGap : spawnGap(this.wave, this.spawned)
      this.nextSpawn = gap * (1 - pacing.jitter + this.random() * 2 * pacing.jitter)
    }
    for (const enemy of this.enemies) {
      if (enemy.death !== null) {
        enemy.death += dt
        continue
      }
      const type = enemyTypes[enemy.kind]
      const movement = worldDt * (enraged(enemy) ? rageSpeed : 1)
      enemy.age += movement
      enemy.hit = Math.max(0, enemy.hit - dt)
      if (enemy.progress < 1) {
        this.advanceLane(enemy, movement)
        const slow = enemy.progress >= obstacleStart ? this.levels.obstacle * upgrades.obstacle.step / 100 : 0
        const speed = (type.speed + pacing.speedStep * this.wave) * (1 - slow)
        enemy.progress = Math.min(1, enemy.progress + speed * movement)
        if (enemy.kind === 'boss' && enemy.progress === 1) this.bossState = '已抵达'
        continue
      }
      // 抵达围栏后反复蓄力攻击。余量留到下一次，保证攻击节奏准确。
      enemy.attack += movement / attackSeconds[enemy.kind]
      if (enemy.attack >= 1) {
        enemy.attack -= 1
        const multiplier = 1 - this.levels.armor * upgrades.armor.step / 100
        const damage = Math.min(this.health, Math.round(type.damage * multiplier))
        this.waveStats.damage += damage
        this.health -= damage
        this.impacts.push({ lane: enemy.lane, time: this.elapsed })
        this.impact = 0.5
      }
    }
    // 尸体保留三秒。等最后一个敌人完全倒下，本波才结束。
    this.enemies = this.enemies.filter(enemy => enemy.death === null || enemy.death < 3)
    const cleared = this.health > 0 && this.spawned === roster.length
      && this.enemies.every(enemy => enemy.death !== null && enemy.death >= 0.64)
    if (this.health > 0 && !cleared) return

    this.results.push({ ...this.waveStats, cleared, medal: cleared && this.challenge.met })
    if (!cleared) this.phase = 'lost'
    else if (this.wave + 1 === totalWaves) this.phase = 'won'
    else {
      this.credits += waveBonus
      this.phase = 'shop'
    }
  }

  nextWave() {
    if (this.phase !== 'shop') return
    this.wave += 1
    this.startWave()
  }

  // enemy 是渲染器在准星处找到的目标。没有命中目标的射击同样消耗弹药。
  shoot(enemy?: Enemy, head = false) {
    if (this.phase !== 'playing' || this.recover > 0 || this.reloading > 0) return 'blocked'
    if (this.ammo === 0) return 'empty'
    this.waveStats.shots++
    this.magazines[this.weaponIndex] -= 1
    this.recover = this.weapon.recover
    if (!enemy || enemy.death !== null) return 'miss'
    this.waveStats.hits++
    enemy.hp -= this.weapon.damage * (head ? criticalMultiplier : 1)
    enemy.hit = 0.20
    if (enemy.hp > 0) return 'hit'
    if (enemy.kind === 'boss' && enemy.progress < 1) this.bossState = '已拦截'
    enemy.death = 0
    this.kills++
    this.waveStats.kills++
    this.streak++
    this.waveStats.bestStreak = Math.max(this.waveStats.bestStreak, this.streak)
    this.streakTime = streakWindow
    const reward = enemyTypes[enemy.kind].bounty + (head ? criticalBonus : 0)
    this.score += reward + Math.min((this.streak - 1) * streakBonusStep, maxStreakBonus)
    this.credits += reward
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

  upgrade(key: Upgrade) {
    const cost = upgrades[key].prices[this.levels[key]]
    if (this.phase !== 'shop' || cost === undefined || this.credits < cost) return
    this.credits -= cost
    this.levels[key]++
  }

  repair() {
    if (this.phase !== 'shop' || this.credits < repairCost || this.health === 100) return
    this.credits -= repairCost
    this.health = Math.min(100, this.health + repairAmount)
  }
}
