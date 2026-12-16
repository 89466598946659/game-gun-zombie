export const weapons = [
  { name: '巡逻卡宾枪', capacity: 10, damage: 1, recover: 0.24, reload: 1.05, price: 0, scopeZoom: 2.25, kick: 1 },
  { name: '连发步枪', capacity: 18, damage: 1, recover: 0.15, reload: 1.3, price: 55, scopeZoom: 1.75, kick: 0.68 },
  { name: '重型狙击枪', capacity: 5, damage: 3, recover: 0.58, reload: 1.5, price: 75, scopeZoom: 3.5, kick: 1.55 },
] as const

export const enemyTypes = {
  walker: { speed: 0.052, hp: 2, damage: 8, bounty: 10, height: 1 },
  runner: { speed: 0.087, hp: 1, damage: 12, bounty: 13, height: 0.91 },
  boss: { speed: 0.039, hp: 60, damage: 32, bounty: 100, height: 1.48 },
  heavy: { speed: 0.038, hp: 5, damage: 21, bounty: 24, height: 1.2 },
}
export const attackSeconds = { walker: 2, runner: 1.5, heavy: 2.6, boss: 2.5 }
export const repairCost = 30
export const upgrades = {
  armor: { name: '加固围栏', prices: [95, 165], step: 15 },
  obstacle: { name: '减速障碍', prices: [80, 145], step: 20 },
} as const
export type Upgrade = keyof typeof upgrades
export const obstacleStart = 0.7
export type EnemyKind = keyof typeof enemyTypes
const waves: readonly (readonly EnemyKind[])[] = [
  [
    'walker', 'walker', 'walker', 'runner', 'walker',
    'walker', 'runner', 'walker', 'walker', 'walker', 'runner',
  ],
  [
    'walker', 'runner', 'walker', 'walker', 'runner',
    'walker', 'walker', 'runner', 'walker', 'walker',
    'runner', 'walker', 'runner', 'walker',
  ],
  [
    'walker', 'runner', 'heavy', 'walker', 'runner',
    'walker', 'heavy', 'runner', 'walker', 'walker',
    'runner', 'heavy', 'walker', 'runner', 'walker', 'heavy', 'walker',
  ],
  [
    'runner', 'walker', 'heavy', 'walker', 'runner',
    'walker', 'heavy', 'runner', 'walker', 'heavy',
    'runner', 'walker', 'runner', 'heavy', 'walker',
    'runner', 'walker', 'heavy', 'runner', 'walker',
  ],
  [
    'runner', 'heavy', 'walker', 'runner', 'walker',
    'heavy', 'runner', 'runner', 'heavy', 'walker',
    'runner', 'boss', 'walker', 'runner', 'walker',
    'heavy', 'runner', 'walker', 'runner', 'heavy',
    'walker', 'runner', 'heavy', 'walker',
  ],
]
export const waveNames = ['初次接触', '双路突袭', '重型护卫', '集群围攻', '矿场监工']
export const freezeDuration = 3

// Redistribute the gaps within each group without shortening the whole wave.
function spawnGap(wave: number, count: number) {
  const base = 2.55 - wave * 0.24
  const rest = count % 5 === 0 ? 1.1 : 0
  if (wave === 1) return rest + (count % 2 ? 0.55 : 2 * base - 0.55)
  if (wave === 2) {
    const roster = waves[wave]
    if (roster[count - 1] === 'heavy') return rest + 0.45
    if (roster[count - 2] === 'heavy') return rest + 2 * base - 0.45
  }
  if (wave === 3) return rest + (count % 4 ? 0.52 : 4 * base - 3 * 0.52)
  return base + rest
}

export const totalWaves = waves.length
const streakWindow = 3.5
const streakBonusStep = 5
const maxStreakBonus = 20
export type Phase = 'ready' | 'playing' | 'shop' | 'paused' | 'lost' | 'won'

export interface Enemy {
  id: number
  kind: EnemyKind
  hp: number
  lane: number
  progress: number
  age: number
  attack: number
  hit: number
  death: number | null
}

export function enraged(enemy: Enemy) {
  return enemy.kind === 'boss' && enemy.hp > 0 && enemy.hp <= enemyTypes.boss.hp / 2
}

export const medals = [
  { name: '稳扎稳打', goal: '命中率达到 80%' },
  { name: '势如破竹', goal: '达成 6 连杀' },
  { name: '固若金汤', goal: '本波防线零损伤' },
  { name: '逆流而上', goal: '本波不用时停' },
  { name: '拒之门外', goal: '监工抵达围栏前将其击退' },
] as const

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

  get challenge() {
    const stats = this.waveStats
    switch (this.wave) {
      case 0: return { met: accuracy(stats) >= 80, status: `当前 ${accuracy(stats)}%` }
      case 1: return { met: stats.bestStreak >= 6, status: `最高 ${stats.bestStreak} 连杀` }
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
  private nextSpawn = 0.9
  private spawned = 0
  private streakTime = 0

  get weapon() { return weapons[this.weaponIndex] }
  get ammo() { return this.magazines[this.weaponIndex] }
  get remainingEnemies() {
    let remaining = waves[this.wave].length - this.spawned
    for (const enemy of this.enemies) {
      if (enemy.death === null) remaining++
    }
    return remaining
  }

  startWave() {
    if (this.phase !== 'ready' && this.phase !== 'shop') return
    this.enemies = []
    this.waveStats = emptyStats()
    this.impact = 0
    this.freezeReady = true
    this.frozen = 0
    this.spawned = 0
    this.nextSpawn = 0.9
    this.recover = 0
    this.reloading = 0
    this.streak = 0
    this.streakTime = 0
    this.magazines = weapons.map(weapon => weapon.capacity)
    this.phase = 'playing'
  }

  update(dt: number) {
    if (this.phase !== 'playing') return
    this.impact = Math.max(0, this.impact - dt)
    this.recover = Math.max(0, this.recover - dt)
    const worldDt = Math.max(0, dt - this.frozen)
    this.frozen = Math.max(0, this.frozen - dt)
    this.streakTime = Math.max(0, this.streakTime - worldDt)
    if (this.streakTime === 0) this.streak = 0
    if (this.reloading > 0) {
      this.reloading = Math.max(0, this.reloading - dt)
      if (this.reloading === 0) this.magazines[this.weaponIndex] = this.weapon.capacity
    }
    const roster = waves[this.wave]
    this.nextSpawn -= worldDt
    if (this.spawned < roster.length && this.nextSpawn <= 0) {
      const kind = roster[this.spawned]
      const lane = kind === 'boss' ? 0 : ((this.spawned * 3 + this.wave * 2) % 7 - 3) / 3
      this.enemies.push({
        id: this.spawned++, kind, lane, hp: enemyTypes[kind].hp,
        progress: 0, attack: 0, age: 0, hit: 0, death: null,
      })
      this.nextSpawn = spawnGap(this.wave, this.spawned)
    }
    for (const enemy of this.enemies) {
      if (enemy.death !== null) {
        enemy.death += dt
        continue
      }
      const type = enemyTypes[enemy.kind]
      const movement = worldDt * (enraged(enemy) ? 1.65 : 1)
      enemy.age += movement
      enemy.hit = Math.max(0, enemy.hit - dt)
      if (enemy.progress < 1) {
        const slow = enemy.progress >= obstacleStart ? this.levels.obstacle * upgrades.obstacle.step / 100 : 0
        const speed = (type.speed + 0.0025 * this.wave) * (1 - slow)
        enemy.progress = Math.min(1, enemy.progress + speed * movement)
        if (enemy.kind === 'boss' && enemy.progress === 1) this.bossState = '已抵达'
        continue
      }
      enemy.attack += movement / attackSeconds[enemy.kind]
      if (enemy.attack >= 1) {
        enemy.attack -= 1
        const multiplier = 1 - this.levels.armor * upgrades.armor.step / 100
        const damage = Math.min(this.health, Math.round(type.damage * multiplier))
        this.waveStats.damage += damage
        this.health -= damage
        this.impact = 0.5
      }
    }
    this.enemies = this.enemies.filter(enemy => enemy.death === null || enemy.death < 3)
    const cleared = this.health > 0 && this.spawned === roster.length
      && this.enemies.every(enemy => enemy.death !== null && enemy.death >= 0.64)
    if (this.health > 0 && !cleared) return

    this.results.push({ ...this.waveStats, cleared, medal: cleared && this.challenge.met })
    if (!cleared) this.phase = 'lost'
    else if (this.wave + 1 === totalWaves) this.phase = 'won'
    else {
      this.credits += 15
      this.phase = 'shop'
    }
  }

  nextWave() {
    if (this.phase !== 'shop') return
    this.wave += 1
    this.startWave()
  }

  shoot(enemy?: Enemy, head = false) {
    if (this.phase !== 'playing' || this.recover > 0 || this.reloading > 0) return 'blocked'
    if (this.ammo === 0) return 'empty'
    this.waveStats.shots++
    this.magazines[this.weaponIndex] -= 1
    this.recover = this.weapon.recover
    if (!enemy || enemy.death !== null) return 'miss'
    this.waveStats.hits++
    enemy.hp -= this.weapon.damage * (head ? 2 : 1)
    enemy.hit = 0.20
    if (enemy.hp > 0) return 'hit'
    if (enemy.kind === 'boss' && enemy.progress < 1) this.bossState = '已拦截'
    enemy.death = 0
    this.kills++
    this.waveStats.kills++
    this.streak++
    this.waveStats.bestStreak = Math.max(this.waveStats.bestStreak, this.streak)
    this.streakTime = streakWindow
    const reward = enemyTypes[enemy.kind].bounty + (head ? 5 : 0)
    this.score += reward + Math.min((this.streak - 1) * streakBonusStep, maxStreakBonus)
    this.credits += reward
    return head ? 'critical' : 'kill'
  }

  reload() {
    if (this.phase !== 'playing' || this.ammo === this.weapon.capacity || this.reloading > 0) return false
    this.reloading = this.weapon.reload
    return true
  }

  equip(index: number) {
    if (!this.unlocked[index] || this.weaponIndex === index) return
    this.weaponIndex = index
    this.reloading = 0
    this.recover = Math.max(this.recover, 0.2)
  }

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
    this.health = Math.min(100, this.health + 25)
  }
}
