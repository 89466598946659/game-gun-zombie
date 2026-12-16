import './style.css'
import { drawCollection, reportCard, saveWave } from './report'
import { Game, accuracy, medals, enemyTypes, enraged, waveNames, repairCost, totalWaves, upgrades, weapons, type Phase } from './game'
import { Renderer } from './render'
import { GameAudio } from './audio'

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error(`界面缺少元素 ${id}`)
  return node as T
}

const canvas = element<HTMLCanvasElement>('field')
const viewport = element('viewport')
const deployButton = element<HTMLButtonElement>('deploy')
const phaseLabel = element('phase')
const sector = element('sector')
const objective = element('objective')
drawCollection(element('career-title'), element('collection'))
const renderer = await Renderer.create(canvas, viewport).catch((error: unknown) => {
  phaseLabel.textContent = '画面加载失败'
  deployButton.textContent = '请刷新重试'
  throw error
})
const audio = new GameAudio()
const overlay = element('overlay')
const panel = element('panel')
const pauseButton = element<HTMLButtonElement>('pause')
const muteButton = element<HTMLButtonElement>('mute')
const touch = element('touch')
const cycle = element('touch-cycle')
const warning = element('warning')
const freezeButton = element<HTMLButtonElement>('freeze')
const bossPanel = element('boss')
const bossLabel = element('boss-name')
const bossHealth = element<HTMLProgressElement>('boss-health')

function freeze() {
  if (game.freeze()) audio.play('freeze')
}
const zoomButton = element<HTMLButtonElement>('touch-zoom')
const reloadButton = element<HTMLButtonElement>('touch-reload')
const toast = element('toast')
const waveNumber = element('wave')
const remaining = element('remaining')
const healthNumber = element('health')
const healthBar = element<HTMLProgressElement>('health-bar')
const weaponName = element('weapon')
const ammoNumber = element('ammo')
const magazine = element('magazine')
const ammoNote = element('ammo-note')
const credits = element('credits')
const record = element('record')
const segments = Array.from(element('segments').children)
const recordKey = 'outpost-07.high-score'

let game = new Game()
let shownPhase: Phase = game.phase
let aim = renderer.center()
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const reloadBar = element<HTMLProgressElement>('reload-bar')
let zoom = 0
let swap = 0
let head = false
let scope = false
let fireHeld = false
let shotAge = Infinity
let hit = 0
let toastSeconds = 0
let previousBest = 0
let best = 0
try {
  best = Number(localStorage.getItem(recordKey)) || 0
} catch {
  // Storage can be unavailable in private or embedded sessions.
}

function setText(node: HTMLElement, value: string | number) {
  const text = String(value)
  if (node.textContent !== text) node.textContent = text
}

function syncHud() {
  if (!objective.hidden) {
    const { met, status } = game.challenge
    setText(objective, `${met ? '◆' : '◇'} ${medals[game.wave].goal} · ${status}`)
    objective.classList.toggle('met', met)
  }
  setText(waveNumber, String(game.wave + 1).padStart(2, '0'))
  if (!remaining.hidden) setText(remaining, `剩余 ${game.remainingEnemies}`)
  const boss = game.boss
  bossPanel.hidden = game.phase !== 'playing' || !boss
  if (boss) {
    bossHealth.max = enemyTypes.boss.hp
    bossHealth.value = boss.hp
    bossPanel.classList.toggle('rage', enraged(boss))
    setText(bossLabel, `矿场监工${enraged(boss) ? ' · 狂暴' : ''}   ${boss.hp} / ${bossHealth.max}`)
  }
  freezeButton.disabled = !game.freezeReady || !game.enemies.some(e => e.death === null)
  setText(freezeButton, game.frozen > 0 ? `时停 ${game.frozen.toFixed(1)}s` : game.freezeReady ? '时停 3 秒' : '时停已用')
  viewport.classList.toggle('frozen', game.frozen > 0 && game.phase === 'playing')
  const attackers = game.attackers
  warning.hidden = game.phase !== 'playing' || !attackers
  if (attackers) setText(warning, `围栏受袭 ×${attackers}`)
  cycle.hidden = !game.unlocked.slice(1).includes(true)
  setText(healthNumber, game.health)
  if (healthBar.value !== game.health) healthBar.value = game.health
  setText(weaponName, game.weapon.name)
  setText(ammoNumber, game.ammo)
  setText(magazine, ` / ${game.weapon.capacity}`)
  const low = game.ammo <= game.weapon.capacity * 0.2 && !game.reloading
  ammoNumber.classList.toggle('low', low)
  reloadBar.hidden = game.reloading === 0
  if (game.reloading) reloadBar.value = 1 - game.reloading / game.weapon.reload
  setText(ammoNote, game.reloading > 0 ? '换弹中' : low ? '弹量低' : scope ? `${game.weapon.scopeZoom}× 开镜` : '弹匣')
  setText(credits, game.credits)
  setText(record, best)
  segments.forEach((segment, index) => segment.classList.toggle('done', index <= game.wave))
}

function updateRecord() {
  if (game.score <= best) return
  best = game.score
  try {
    localStorage.setItem(recordKey, String(best))
  } catch {
    // Keep the best score for this session if the browser blocks storage.
  }
}

function showToast(text: string) {
  toast.textContent = text
  toastSeconds = 1.25
  toast.hidden = false
}

function start() {
  previousBest = best
  game = new Game()
  aim = renderer.center()
  game.startWave()
  audio.play('start')
  refreshPhase()
}

function makeButton(label: string, action: () => void, className: string) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  button.className = className
  button.addEventListener('click', action)
  return button
}

function drawPanel(title: string, summary: string, label: string, action: () => void) {
  const heading = document.createElement('h1')
  heading.id = 'panel-title'
  heading.textContent = title
  const copy = document.createElement('p')
  copy.className = 'panel-copy'
  copy.textContent = summary
  const button = makeButton(label, action, 'primary')
  const arrow = document.createElement('span')
  arrow.setAttribute('aria-hidden', 'true')
  arrow.textContent = '↗'
  button.append(arrow)
  panel.replaceChildren(heading, copy, button)
  return button
}

function waveReport() {
  const { kills, bestStreak, damage } = game.waveStats
  const rate = accuracy(game.waveStats)
  return `击退 ${kills} · 命中率 ${rate}% · 最高 ${bestStreak} 连杀 · 防线损失 ${damage}%`
}

function drawShop() {
  const next = drawPanel('补给时间', `第 ${game.wave + 1} / ${totalWaves} 波 · ${waveReport()}`, '开始下一波', () => {
    game.nextWave()
    audio.play('start')
    refreshPhase()
  })
  const preview = document.createElement('div')
  preview.className = 'forecast'
  const roster = game.nextRoster
  const runners = roster.filter(kind => kind === 'runner').length
  const heavies = roster.filter(kind => kind === 'heavy').length
  const walkers = roster.filter(kind => kind === 'walker').length
  const boss = roster.includes('boss') ? ' / 监工 1（半血狂暴）' : ''
  preview.textContent = `下波 · ${waveNames[game.wave + 1]} ${roster.length} 只 · 普通 ${walkers} / 奔跑 ${runners} / 重型 ${heavies}${boss}`
  const balance = document.createElement('strong')
  balance.textContent = `${game.credits} 补给点`
  preview.append(balance)
  const options = document.createElement('div')
  options.className = 'shop'
  function offer(name: string, detail: string, price: number | string, action: () => void) {
    const button = makeButton(name, () => {
      action()
      drawShop()
    }, 'small-button')
    button.disabled = typeof price === 'number' ? game.credits < price : price !== '装备'
    const note = document.createElement('small')
    note.textContent = typeof price === 'number' ? `${price} 补给点` : price
    const description = document.createElement('span')
    description.className = 'shop-detail'
    description.textContent = detail
    button.append(description, note)
    options.append(button)
  }
  for (const [index, weapon] of weapons.entries()) {
    const price = game.weaponIndex === index ? '已装备' : game.unlocked[index] ? '装备' : weapon.price
    offer(weapon.name, `${weapon.scopeZoom}× 开镜 · ${weapon.capacity} 发`, price, () => game.buy(index))
  }
  offer('修复防线', `完整度 ${game.health}% → ${Math.min(100, game.health + 25)}%`,
    game.health === 100 ? '已完好' : repairCost, () => game.repair())
  for (const key of ['armor', 'obstacle'] as const) {
    const { name, prices, step } = upgrades[key]
    const level = game.levels[key]
    const effect = key === 'armor' ? '减伤' : '近处减速'
    const change = level < prices.length ? ` → ${(level + 1) * step}%` : ''
    offer(`${name} · ${level} 级`, `${effect} ${level * step}%${change}`,
      prices[level] ?? '已满级', () => game.upgrade(key))
  }
  const award = document.createElement('div')
  award.className = 'award'
  const earned = game.results[game.wave].medal
  award.classList.toggle('earned', earned)
  award.textContent = `${earned ? '◆ 获得' : '◇ 未获得'}「${medals[game.wave].name}」 · 下波目标　${medals[game.wave + 1].goal}`
  next.before(award, preview, options)
  next.focus({ preventScroll: true })
}

function refreshPhase() {
  shownPhase = game.phase
  zoom = swap = 0
  setScope(false)
  fireHeld = false
  shotAge = Infinity
  hit = 0
  toast.hidden = true
  const playing = game.phase === 'playing'
  audio.active = playing
  const finished = game.phase === 'lost' || game.phase === 'won'
  objective.hidden = !playing && game.phase !== 'paused'
  sector.hidden = !objective.hidden
  if (finished || game.phase === 'shop') saveWave(game)
  overlay.classList.toggle('shopping', game.phase === 'shop' || finished)
  overlay.scrollTop = 0
  overlay.hidden = playing
  touch.hidden = !playing
  freezeButton.hidden = !playing
  remaining.hidden = !playing && game.phase !== 'paused'
  viewport.classList.toggle('playing', playing)
  pauseButton.disabled = !playing && game.phase !== 'paused'
  const labels: Record<Phase, string> = {
    ready: '等待部署', playing: waveNames[game.wave], shop: '波次间歇',
    paused: '已暂停', lost: '防线失守', won: '任务完成',
  }
  setText(phaseLabel, labels[game.phase])
  pauseButton.firstChild!.textContent = game.phase === 'paused' ? '继续 ' : '暂停 '
  if (playing) {
    if (overlay.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
    showToast(`第 ${game.wave + 1} 波 · ${waveNames[game.wave]}`)
  } else if (game.phase === 'shop') {
    drawShop()
  } else if (game.phase === 'paused') {
    drawPanel('暂停', '准备好后继续防守。', '继续防守', togglePause).focus()
  } else if (finished) {
    const scoreLabel = game.score > previousBest ? '刷新最高分' : `历史最高 ${best}`
    const restart = drawPanel(game.phase === 'won' ? '防线守住了' : '防线失守',
      `本局得分 ${game.score}　/　${scoreLabel}`, '再挑战一次', start)
    restart.before(reportCard(game))
    restart.focus({ preventScroll: true })
  }
  syncHud()
}

function togglePause() {
  if (game.phase === 'playing') game.phase = 'paused'
  else if (game.phase === 'paused') game.phase = 'playing'
  else return
  refreshPhase()
}

function setScope(value: boolean) {
  scope = value
  zoomButton.textContent = scope ? '关镜' : '开镜'
  zoomButton.setAttribute('aria-pressed', String(scope))
}

function pointFrom(event: PointerEvent) {
  const bounds = canvas.getBoundingClientRect()
  aim = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
}

function reload() {
  if (!game.reload()) return
  audio.play('reload')
  showToast('换弹中')
}

function shoot() {
  const target = renderer.targetAt(game.enemies, aim)
  const previousScore = game.score
  const wasEnraged = target && enraged(target.enemy)
  const result = game.shoot(target?.enemy, target?.head)
  if (result === 'blocked') return
  if (result === 'empty') {
    audio.play('empty')
    reload()
    return
  }
  head = !!target?.head
  hit = 0
  shotAge = 0
  audio.shot(game.weaponIndex)
  if (result !== 'miss') {
    hit = 0.17
    audio.play(target?.head ? 'headshot' : 'hit')
  }
  if (result === 'kill' || result === 'critical') {
    const label = result === 'critical' ? '爆头击杀' : '击杀'
    const points = game.score - previousScore
    const streak = game.streak > 1 ? ` · ${game.streak} 连杀` : ''
    showToast(`${label} +${points} 分${streak}`)
  } else if (result === 'hit' && target?.head) {
    showToast('爆头命中')
  }
  if (target?.enemy.kind === 'boss') {
    if (target.enemy.death !== null) showToast(`监工倒下 · +${game.score - previousScore} 分`)
    else if (!wasEnraged && enraged(target.enemy)) {
      audio.play('alarm')
      showToast('监工狂暴 · 移动和攻击加速')
    }
  }
  updateRecord()
}

deployButton.addEventListener('click', start)
deployButton.firstChild!.textContent = '开始防守 '
deployButton.disabled = false
pauseButton.addEventListener('click', togglePause)
muteButton.addEventListener('click', () => {
  audio.muted = !audio.muted
  muteButton.textContent = audio.muted ? '声音 关' : '声音 开'
  muteButton.setAttribute('aria-pressed', String(audio.muted))
  if (!audio.muted) audio.play('start')
})
zoomButton.addEventListener('click', () => setScope(!scope))
reloadButton.addEventListener('click', reload)
canvas.addEventListener('contextmenu', event => event.preventDefault())
canvas.addEventListener('pointermove', pointFrom)
canvas.addEventListener('pointerdown', event => {
  if (game.phase !== 'playing') return
  pointFrom(event)
  if (event.button === 2) {
    setScope(!scope)
  } else if (event.button === 0) {
    shoot()
    fireHeld = event.pointerType === 'mouse' && game.weaponIndex === 1
  }
})
window.addEventListener('pointerup', event => { if (event.button === 0) fireHeld = false })
canvas.addEventListener('pointerleave', () => { fireHeld = false })
canvas.addEventListener('pointercancel', () => { fireHeld = false })
function equip(index: number) {
  if (!game.unlocked[index] || index === game.weaponIndex) return
  fireHeld = false
  game.equip(index)
  setScope(false)
  shotAge = Infinity
  swap = 1
}

let lastWheel = -Infinity
canvas.addEventListener('wheel', event => {
  if (game.phase !== 'playing' || !event.deltaY || event.ctrlKey) return
  event.preventDefault()
  if (event.timeStamp - lastWheel < 240) return
  lastWheel = event.timeStamp
  cycleWeapon(Math.sign(event.deltaY))
}, { passive: false })

freezeButton.addEventListener('click', freeze)
cycle.addEventListener('click', () => cycleWeapon(1))
function cycleWeapon(direction: number) {
  for (let i = 1; i < weapons.length; i++) {
    const next = (game.weaponIndex + direction * i + weapons.length) % weapons.length
    if (game.unlocked[next]) return equip(next)
  }
}

window.addEventListener('keydown', event => {
  if (event.code === 'Space' && game.phase === 'playing' && !(event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible'))) {
    event.preventDefault()
    if (!event.repeat) freeze()
    return
  }
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.code === 'Escape') togglePause()
  if (game.phase !== 'playing') return
  if (event.code === 'KeyR') reload()
  const weaponKeys = ['Digit1', 'Digit2', 'Digit3']
  const index = weaponKeys.indexOf(event.code)
  if (index !== -1) equip(index)
})
window.addEventListener('blur', () => { if (game.phase === 'playing') togglePause() })
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.phase === 'playing') togglePause()
})

let previous = performance.now()
function frame(now: number) {
  const dt = Math.min(0.05, (now - previous) / 1000)
  previous = now
  const health = game.health
  const reloadBefore = game.reloading
  const boss = game.boss
  game.update(dt)
  if (!boss && game.boss) audio.play('alarm')
  if (game.phase === 'playing') {
    if (reloadBefore > 0 && !game.reloading) audio.play('loaded')
    audio.update(game, dt)
  }
  if (health > game.health) audio.play('breach')
  if (shownPhase !== game.phase) refreshPhase()
  if (fireHeld && game.reloading === 0) shoot()
  shotAge += dt
  hit = Math.max(0, hit - dt)
  toastSeconds = Math.max(0, toastSeconds - dt)
  if (toastSeconds === 0 && !toast.hidden) toast.hidden = true
  syncHud()
  const motion = !reducedMotion.matches
  zoom = motion ? Math.max(0, Math.min(1, zoom + (scope ? dt : -dt) / 0.2)) : Number(scope)
  swap = motion ? Math.max(0, swap - dt / 0.2) : 0
  renderer.draw(game, aim, {
    zoom: zoom * zoom * (3 - 2 * zoom), shotAge, hit, head, time: now / 1000, swap, motion,
  })
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
