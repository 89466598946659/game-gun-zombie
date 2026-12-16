import './style.css'
import { monitor } from './monitor'
import { configure } from './preferences'
import { weaponImages } from './weapon-art'
import { drawCollection, reportCard, saveWave } from './report'
import { Game, conditions, accuracy, medals, enemyTypes, enraged, waveNames, repairAmount, freezeDuration, repairCost, totalWaves, upgrades, weapons, type Phase } from './game'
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
async function boot() {
  drawCollection(element('career-title'), element('collection'))
  const bar = element<HTMLProgressElement>('loading-bar')
  const label = element('loading-label')
  function progress(value: number) {
    bar.value = Math.round(value * 100)
    label.textContent = `正在加载 ${bar.value}%`
  }
  const retry = element<HTMLButtonElement>('retry')
  while (true) {
    retry.hidden = true
    bar.hidden = false
    progress(0)
    try {
      return await Renderer.create(canvas, viewport, progress)
    } catch (error) {
      console.error('游戏加载失败', error)
      bar.hidden = true
      label.textContent = '加载失败，请重试或用系统浏览器打开此文件。'
      retry.hidden = false
      await new Promise<void>(resolve => retry.addEventListener('click', () => resolve(), { once: true }))
    }
  }
}

function mountGame(renderer: Renderer) {
  const trackFrame = monitor(renderer)
  const audio = new GameAudio()
  const overlay = element('overlay')
  const panel = element('panel')
  const pauseButton = element<HTMLButtonElement>('pause')
  const muteButton = element<HTMLButtonElement>('mute')
  const musicButton = element<HTMLButtonElement>('music')
  const touch = element('touch')
  const cycle = element('touch-cycle')
  const warning = element('warning')
  const freezeButton = element<HTMLButtonElement>('freeze')
  const bossPanel = element('boss')
  const bossLabel = element('boss-name')
  const bossHealth = element<HTMLProgressElement>('boss-health')

  function freeze() {
    if (game.freeze()) {
      hudDirty = true
      audio.play('freeze')
    }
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
  const shell = element('shell')
  const combat = element('combat')
  const score = element('score')
  const combo = element('combo')
  const streak = element('streak')
  const chain = element<HTMLProgressElement>('chain')
  const floats = element('floats')
  const intro = element('intro')
  const recordKey = 'outpost-07.high-score'

  // Panels replace the cover in place, so keep its nodes for the way back.
  const cover = [...panel.childNodes]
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

  element('home-best').textContent = String(best)
  const preferences = configure(shell, renderer, audio, () => {
    if (game.phase === 'playing') togglePause()
  })

  function setText(node: HTMLElement, value: string | number) {
    const text = String(value)
    if (node.textContent !== text) node.textContent = text
  }

  function setHidden(node: HTMLElement, hidden: boolean) {
    if (node.hidden !== hidden) node.hidden = hidden
  }

  let hudDirty = true
  let lastAttackers = -1
  let lastRush = false
  let lastTenth = -1

  function syncHud() {
    hudDirty = false
    lastAttackers = game.attackers
    lastRush = game.rushUntil > game.elapsed
    if (game.phase === 'playing') {
      setText(score, game.score)
      setHidden(combo, game.streak < 2)
      if (!combo.hidden) {
        if (streak.textContent !== String(game.streak) && !reducedMotion.matches) {
          streak.animate([{ transform: 'scale(1.55)' }, { transform: 'scale(1)' }], 200)
        }
        setText(streak, game.streak)
      }
      healthNumber.classList.toggle('critical', game.health <= 30)
      setText(phaseLabel, lastRush ? '警报 · 尸潮来袭' : `${waveNames[game.wave]} · ${conditions[game.wave]}`)
    }
    if (!objective.hidden) {
      const { met, status } = game.challenge
      setText(objective, `${met ? '◆' : '◇'} ${medals[game.wave].goal} · ${status}`)
      objective.classList.toggle('met', met)
    }
    setText(waveNumber, String(game.wave + 1).padStart(2, '0'))
    if (!remaining.hidden) setText(remaining, `剩余 ${game.remainingEnemies}`)
    const boss = game.boss
    setHidden(bossPanel, game.phase !== 'playing' || !boss)
    if (boss) {
      if (bossHealth.max !== enemyTypes.boss.hp) bossHealth.max = enemyTypes.boss.hp
      if (bossHealth.value !== boss.hp) bossHealth.value = boss.hp
      bossPanel.classList.toggle('rage', enraged(boss))
      setText(bossLabel, `矿场监工${enraged(boss) ? ' · 狂暴' : ''}   ${boss.hp} / ${bossHealth.max}`)
    }
    const disabled = !game.freezeReady || !game.livingEnemies
    if (freezeButton.disabled !== disabled) freezeButton.disabled = disabled
    syncFreeze()
    const attackers = lastAttackers
    setHidden(warning, game.phase !== 'playing' || !attackers)
    if (attackers) setText(warning, `围栏受袭 ×${attackers}`)
    setHidden(cycle, !game.unlocked.includes(true, 1))
    setText(healthNumber, game.health)
    if (healthBar.value !== game.health) healthBar.value = game.health
    setText(weaponName, game.weapon.name)
    setText(ammoNumber, game.ammo)
    setText(magazine, ` / ${game.weapon.capacity}`)
    const low = game.ammo <= game.weapon.capacity * 0.2 && !game.reloading
    ammoNumber.classList.toggle('low', low)
    setHidden(reloadBar, game.reloading === 0)
    setText(ammoNote, game.reloading > 0 ? '换弹中' : low ? '弹量低' : scope ? `${game.weapon.scopeZoom}× 开镜` : '弹匣')
    setText(credits, game.credits)
    setText(record, best)
    segments.forEach((segment, index) => segment.classList.toggle('done', index <= game.wave))
  }

  function syncFreeze() {
    lastTenth = Math.ceil(game.frozen * 10)
    const countdown = lastTenth > 0
    const label = game.freezeReady ? `时停 ${freezeDuration} 秒` : '时停已用'
    setText(freezeButton, countdown ? `时停 ${(lastTenth / 10).toFixed(1)}s` : label)
    viewport.classList.toggle('frozen', countdown && game.phase === 'playing')
  }

  // Discrete events invalidate the HUD. Only active progress bars need frame-rate updates.
  function updateHud() {
    if (game.phase !== 'playing') return
    if (hudDirty || game.attackers !== lastAttackers || (game.rushUntil > game.elapsed) !== lastRush) syncHud()
    if (Math.ceil(game.frozen * 10) !== lastTenth) syncFreeze()
    if (game.streak >= 2 && chain.value !== game.streakFraction) chain.value = game.streakFraction
    if (game.reloading) reloadBar.value = 1 - game.reloading / game.weapon.reload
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
    audio.restartMusic()
    audio.play('start')
    refreshPhase()
  }

  function goHome() {
    game = new Game()
    aim = renderer.center()
    panel.replaceChildren(...cover)
    element('home-best').textContent = String(best)
    drawCollection(element('career-title'), element('collection'))
    audio.restartMusic()
    refreshPhase()
    deployButton.focus({ preventScroll: true })
  }

  // Leaving an unfinished run takes a second click, because the run cannot be resumed.
  function homeButton(finished = false) {
    let confirmed = finished
    const button = makeButton('返回首页', () => {
      if (confirmed) return goHome()
      confirmed = true
      button.textContent = '确认返回？本局进度不保留'
    }, 'small-button home')
    return button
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
        syncHud()
      }, 'small-button')
      button.disabled = typeof price === 'number' ? game.credits < price : price !== '装备'
      const note = document.createElement('small')
      note.textContent = typeof price === 'number' ? `${price} 补给点` : price
      const description = document.createElement('span')
      description.className = 'shop-detail'
      description.textContent = detail
      button.append(description, note)
      options.append(button)
      return button
    }
    for (const [index, weapon] of weapons.entries()) {
      const price = game.weaponIndex === index ? '已装备' : game.unlocked[index] ? '装备' : weapon.price
      const card = offer(weapon.name, `放大 ${weapon.scopeZoom} 倍 · ${weapon.capacity} 发`, price, () => game.buy(index))
      const image = document.createElement('img')
      image.src = weaponImages[index]
      image.alt = ''
      card.prepend(image)
      card.classList.toggle('equipped', index === game.weaponIndex)
    }
    offer('修复防线', `完整度 ${game.health}% → ${Math.min(100, game.health + repairAmount)}%`,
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
    next.after(homeButton())
    next.focus({ preventScroll: true })
  }

  function refreshPhase() {
    const resume = shownPhase === 'paused'
    shownPhase = game.phase
    shell.dataset.phase = game.phase
    floats.replaceChildren()
    combat.hidden = game.phase !== 'playing'
    intro.getAnimations().forEach(animation => animation.cancel())
    intro.hidden = true
    zoom = swap = 0
    setScope(false)
    fireHeld = false
    shotAge = Infinity
    hit = 0
    toast.hidden = true
    const playing = game.phase === 'playing'
    audio.scene = playing ? 'battle' : game.phase === 'ready' ? 'cover' : 'silent'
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
      if (!resume) {
        const title = `0${game.wave + 1}　/　${waveNames[game.wave]}`
        if (reducedMotion.matches) showToast(title)
        else {
          intro.textContent = title
          intro.hidden = false
          intro.animate([
            { opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, offset: 0.16 },
            { opacity: 1, offset: 0.72 }, { opacity: 0 },
          ], 1450).onfinish = () => { intro.hidden = true }
        }
      }
    } else if (game.phase === 'shop') {
      drawShop()
    } else if (game.phase === 'paused') {
      const resumeButton = drawPanel('暂停', '准备好后继续防守。', '继续防守', togglePause)
      resumeButton.after(homeButton())
      resumeButton.focus()
    } else if (finished) {
      const scoreLabel = game.score > previousBest ? '刷新最高分' : `历史最高 ${best}`
      const restart = drawPanel(game.phase === 'won' ? '防线守住了' : '防线失守',
        `本局得分 ${game.score}　/　${scoreLabel}`, '再挑战一次', start)
      restart.before(reportCard(game))
      restart.after(homeButton(true))
      restart.focus({ preventScroll: true })
    }
    syncHud()
  }

  function togglePause() {
    if (game.phase === 'playing') game.phase = 'paused'
    else if (game.phase === 'paused') {
      game.phase = 'playing'
      audio.play('start')
    } else return
    refreshPhase()
  }

  let origin = aim
  function setScope(value: boolean) {
    origin = aim
    hudDirty = true
    scope = value
    zoomButton.textContent = scope ? '关镜' : '开镜'
    zoomButton.setAttribute('aria-pressed', String(scope))
  }

  new ResizeObserver(() => {
    const { clientWidth, clientHeight } = viewport
    const clamp = ({ x, y }: typeof aim) => ({ x: Math.min(x, clientWidth), y: Math.min(y, clientHeight) })
    aim = clamp(aim)
    origin = clamp(origin)
  }).observe(viewport)

  function pointFrom(event: PointerEvent) {
    const bounds = canvas.getBoundingClientRect()
    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    if (!scope || event.pointerType !== 'mouse' || preferences.sensitivity === 1) {
      aim = { x, y }
      return
    }
    // Vary travel near the scope center while keeping both canvas edges reachable.
    const adjust = (value: number, anchor: number, size: number) => {
      const distance = value - anchor
      const span = distance > 0 ? size - anchor : anchor
      if (!span) return value
      const gain = 1 + (preferences.sensitivity - 1) * (1 - Math.abs(distance) / span)
      return anchor + distance * gain
    }
    aim = { x: adjust(x, origin.x, bounds.width), y: adjust(y, origin.y, bounds.height) }
  }

  function reload() {
    if (!game.reload()) return
    hudDirty = true
    audio.play('reload', game.weaponIndex)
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
    hudDirty = true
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
      const pop = document.createElement('span')
      pop.textContent = `${label}  +${points}`
      pop.style.left = Math.max(65, Math.min(aim.x, viewport.clientWidth - 65)) + 'px'
      pop.style.top = Math.max(60, aim.y - 24) + 'px'
      floats.append(pop)
      pop.animate([
        { transform: 'translate(-50%, 0)', opacity: 1 },
        { transform: reducedMotion.matches ? 'translate(-50%, 0)' : 'translate(-50%, -36px)', opacity: 0 },
      ], 850).onfinish = () => pop.remove()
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
  syncHud()
  pauseButton.addEventListener('click', togglePause)
  muteButton.addEventListener('click', () => {
    audio.muted = audio.audible
    if (!audio.muted) audio.play('click')
  })
  // Show what the player actually hears, so a blocked autoplay reads as off and one click turns it on.
  audio.onchange = () => {
    setText(muteButton, audio.audible ? '声音 开' : '声音 关')
    muteButton.setAttribute('aria-pressed', String(!audio.audible))
    musicButton.disabled = !audio.audible
  }
  // These buttons already have a sound of their own.
  const voiced = '#panel .primary, #mute, #freeze, #touch-reload'
  document.addEventListener('click', event => {
    const button = event.target instanceof Element && event.target.closest('button, summary')
    if (!button || button.matches(voiced) || (button === pauseButton && game.phase === 'paused')) return
    audio.play('click')
  }, true)
  preferences.dialog.addEventListener('change', () => audio.play('click'))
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
    if (preferences.dialog.open) return
    if (event.code === 'Space' && game.phase === 'playing' && !(event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible'))) {
      event.preventDefault()
      if (!event.repeat) freeze()
      return
    }
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.code === 'KeyF' || (event.code === 'Escape' && shell.classList.contains('expanded'))) {
      void preferences.toggleScreen()
      return
    }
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
    const streakBefore = game.streak
    const countBefore = game.livingEnemies
    game.update(dt)
    if (health !== game.health || streakBefore !== game.streak || countBefore !== game.livingEnemies
      || (reloadBefore > 0 && !game.reloading)) hudDirty = true
    if (!boss && game.boss) audio.play('alarm')
    if (game.phase === 'playing') {
      if (reloadBefore > 0 && !game.reloading) audio.play('loaded', game.weaponIndex)
      audio.update(game, dt)
    }
    if (health > game.health) audio.play('breach')
    if (shownPhase !== game.phase) refreshPhase()
    if (fireHeld && game.reloading === 0) shoot()
    shotAge += dt
    hit = Math.max(0, hit - dt)
    toastSeconds = Math.max(0, toastSeconds - dt)
    if (toastSeconds === 0 && !toast.hidden) toast.hidden = true
    updateHud()
    const motion = !reducedMotion.matches
    zoom = motion ? Math.max(0, Math.min(1, zoom + (scope ? dt : -dt) / 0.2)) : Number(scope)
    swap = motion ? Math.max(0, swap - dt / 0.2) : 0
    if (game.phase !== 'ready') renderer.draw(game, aim, {
      zoom: zoom * zoom * (3 - 2 * zoom), shotAge, hit, head, time: now / 1000, swap, motion,
    })
    trackFrame(now, game)
    requestAnimationFrame(frame)
  }
  element('loading').hidden = true
  element('actions').inert = false
  deployButton.hidden = false
  audio.scene = 'cover'
  audio.unlock(muteButton)
  requestAnimationFrame(frame)
}

void boot().then(mountGame).catch(error => {
  console.error('游戏启动失败', error)
  element('loading-bar').hidden = true
  element('loading-label').textContent = '无法启动游戏，请用系统浏览器打开此文件。'
})
