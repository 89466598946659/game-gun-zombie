// 程序入口：把游戏规则和画面、声音、输入、HUD、面板连接起来。
import './style.css'
import { setupGuide } from './guide'
import { monitor } from './monitor'
import { configure } from './preferences'
import { drawSupplies, buildSummary } from './shop'
import { boosts, challenges, dailyChallenge, type Challenge } from './challenges'
import { abilities, planWave, type Mode } from './endless'
import { maps, type MapId } from './config/maps'
import { mapPreview } from './map-art'
import { deploymentAssets, loadTextures, retainDeployment, waveAssets } from './battle-assets'
import { totalWaves } from './config/waves'
import { drawCollection, reportCard, rapidCollection } from './report'
import { createRecords } from './records'
import { Game, conditions, medals, enraged, freezeDuration, weapons, type Phase } from './game'
import { pump } from './weapon-motion'
import { shotgunIndex } from './config/weapons'
import { Renderer } from './render'
import { GameAudio } from './audio'

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error(`界面缺少元素 ${id}`)
  return node as T
}

const records = createRecords()
const canvas = element<HTMLCanvasElement>('field')
const viewport = element('viewport')
const deployButton = element<HTMLButtonElement>('deploy')
const phaseLabel = element('phase')
const sector = element('sector')
const objective = element('objective')

function mountGame() {
  drawCollection(element('career-title'), element('collection'), records.career)
  let renderer: Renderer | undefined
  let initializing: Promise<Renderer> | undefined
  const trackFrame = monitor()
  const deploying = element<HTMLDialogElement>('deploying')
  const progress = element<HTMLProgressElement>('deployment-progress')
  const message = element('deployment-status')
  const retry = element('deployment-retry')
  let attempt = 0
  function cancelDeployment() {
    ++attempt
    if (game.phase === 'ready') retainDeployment([])
  }
  deploying.oncancel = cancelDeployment
  deploying.onclose = () => { if (!deploying.open) retry.onclick = null }
  element('deployment-back').onclick = () => {
    cancelDeployment()
    deploying.close()
  }

  // 只有本次部署仍有效时才切换游戏状态。重试沿用同一份随机计划。
  async function prepare(urls: string[], ready: (view: Renderer) => void) {
    const id = ++attempt
    if (!deploying.open) deploying.showModal()
    retry.hidden = true
    progress.hidden = false
    progress.value = 0
    message.textContent = '正在准备防线…'
    try {
      await loadTextures(urls, fraction => {
        if (id === attempt) progress.value = fraction
      })
      if (id !== attempt) return
      if (!renderer) {
        // 取消后立即重新部署时，也只为这个画布创建一个渲染器。
        initializing ??= Renderer.create(canvas, viewport).finally(() => { initializing = undefined })
        renderer = await initializing
        preferences.applyDisplay()
      }
      if (id !== attempt) return
      ready(renderer)
      deploying.close()
      retry.onclick = null
      if (document.hidden && game.phase === 'playing') togglePause()
    } catch (error) {
      if (id !== attempt) return
      console.error('部署失败', error)
      if (!deploying.open) deploying.showModal()
      progress.hidden = true
      message.textContent = '加载失败，请检查网络后重试。'
      retry.hidden = false
      retry.onclick = () => void prepare(urls, ready)
    }
  }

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
  const bossValue = element('boss-value')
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

  // 面板会直接替换封面内容，先保留封面节点，返回首页时再放回去。
  const endlessButton = element('endless')
  const rapidButton = element('rapid')
  const randomMap = element('random-map')
  const challengeList = element('challenges')
  const badges = element<HTMLDetailsElement>('rapid-medals')
  let selected: Challenge = 'standard'
  const guide = element<HTMLDialogElement>('guide')
  const openGuide = setupGuide(guide, () => game.phase === 'paused' && (game.map === 'hospital' || game.map === 'lab'))
  const guideButton = element('open-guide')
  guideButton.hidden = false
  guideButton.addEventListener('click', openGuide)
  const route = element<HTMLDialogElement>('route')
  const lamp = element<HTMLButtonElement>('lamp')
  let heardBlasts = 0
  let heardHits = 0
  const grenade = element<HTMLButtonElement>('grenade')
  const barrier = element<HTMLButtonElement>('barrier')
  let armed = false
  let explosion: { x: number; y: number; age: number } | undefined
  element('home-wave').textContent = String(records.bestWave)
  const cover = [...panel.childNodes]
  let game = new Game()
  let shownPhase: Phase = game.phase
  let aim = { x: 0, y: 0 }
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.addEventListener('change', () => renderer?.invalidate())
  const reloadBar = element<HTMLProgressElement>('reload-bar')
  // zoom 和 swap 由帧循环在 0 到 1 之间平滑过渡。下面的计时器以秒为单位。
  let zoom = 0
  let swap = 0
  let head = false
  let scope = false
  let fireHeld = false
  let shotAge = Infinity
  let shotInterval = 1
  let hit = 0
  let toastSeconds = 0
  let previousBest = 0
  // 失守过渡已进行的秒数，不在过渡中时为 -1。
  let defeatAge = -1
  const defeatSeconds = 2.4

  element('home-best').textContent = String(records.best)
  const preferences = configure(shell, () => renderer, audio, () => {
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

  function syncClock(seconds: number) {
    setText(waveNumber, '0' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'))
    waveNumber.classList.toggle('critical', seconds <= 10)
    viewport.classList.toggle('final-seconds', seconds <= 10 && game.phase === 'playing')
  }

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
        setText(element('multiplier'), game.rapid ? '×' + game.multiplier : '')
      }
      healthNumber.classList.toggle('critical', game.health <= 30)
      const area = game.rapid ? maps.find(entry => entry.id === game.map)!.name : game.plan.name
      setText(phaseLabel, lastRush ? '警报 · 尸潮来袭' : `${area} · ${conditions[game.plan.weather]}`)
    }
    if (game.rapid || game.endless) {
      const run = game.rapid
      const boost = run?.boost
      setText(objective, run ? boost ? `${boosts[boost].name} · ${run.boostSeconds}s`
        : `${challenges[run.challenge].name} · ${run.name}` : game.plan.description)
      objective.classList.toggle('met', !!boost)
    } else if (!objective.hidden) {
      const { met, status } = game.challenge
      setText(objective, `${met ? '◆' : '◇'} ${medals[game.wave].goal} · ${status}`)
      objective.classList.toggle('met', met)
    }
    if (game.rapid) syncClock(game.rapid.seconds)
    else setText(waveNumber, String(game.wave + 1).padStart(2, '0'))
    if (!remaining.hidden) setText(remaining, `剩余 ${game.remainingEnemies}`)
    const boss = game.boss
    setHidden(bossPanel, game.phase !== 'playing' || !boss)
    if (boss) {
      if (bossHealth.max !== boss.maxHp) bossHealth.max = boss.maxHp
      if (bossHealth.value !== boss.hp) bossHealth.value = boss.hp
      bossPanel.classList.toggle('rage', enraged(boss))
      const prefix = game.plan.ability ? abilities[game.plan.ability].name : game.plan.indoor ? '隔离区' : '矿场'
      const armor = boss.armor ? ` · 甲 ${boss.armor}` : ''
      setText(bossValue, `${boss.hp} / ${bossHealth.max}`)
      setText(bossLabel, `${prefix}监工${armor}${enraged(boss) ? ' · 狂暴' : ''}`)
    }
    syncFreeze()
    const attackers = lastAttackers
    setHidden(warning, game.phase !== 'playing' || !attackers)
    if (attackers) setText(warning, `围栏受袭 ×${attackers}`)
    setHidden(cycle, !game.unlocked.some((available, index) => available && index !== game.weaponIndex))
    setHidden(element('gear'), game.mode === 'campaign' || game.phase !== 'playing')
    setText(grenade, armed ? '取消投掷' : `G 手雷 ×${game.inventory.grenade}`)
    grenade.setAttribute('aria-pressed', String(armed))
    grenade.disabled = !game.inventory.grenade
    setText(barrier, `B 路障 ×${game.inventory.barrier}${game.barrier ? ' · 耐久 ' + game.barrier : ''}`)
    barrier.disabled = !game.inventory.barrier
    setText(element('limit'), game.rapid ? '' : game.endless ? ' / ∞' : ' / 05')
    setText(element('health-unit'), game.endless ? '/' + game.maxHealth : '%')
    healthBar.max = game.maxHealth
    setText(healthNumber, game.health)
    if (healthBar.value !== game.health) healthBar.value = game.health
    setText(weaponName, game.weapon.name)
    setText(ammoNumber, game.rapid?.boost === 'ammo' ? '∞' : game.ammo)
    setText(magazine, ` / ${game.weapon.capacity}`)
    const low = game.ammo <= game.weapon.capacity * 0.2 && !game.reloading
    ammoNumber.classList.toggle('low', low)
    setHidden(reloadBar, game.reloading === 0)
    setText(ammoNote, game.reloading > 0 ? '换弹中' : low ? '弹量低' : scope ? `${game.weapon.scopeZoom}× 开镜` : '弹匣')
    setText(credits, game.rapid ? game.kills : game.credits)
    setText(element('record-label'), game.rapid ? game.rapid.challenge === 'daily' ? '今日最高' : '本图最高' : game.endless ? '最高波次' : '最高分')
    setText(record, game.rapid ? records.rapidBest(game.map, game.rapid.challenge, game.rapid.date) : game.endless ? records.bestWave : records.best)
    segments.forEach((segment, index) => segment.classList.toggle('done', index <= game.plan.stage))
  }

  function syncFreeze() {
    lastTenth = Math.ceil(game.frozen * 10)
    const countdown = lastTenth > 0
    freezeButton.disabled = !game.freezeReady || !game.livingEnemies
    const label = game.rapid ? `时停 ×${game.freezes}` : game.freezeReady ? `时停 ${freezeDuration} 秒` : '时停已用'
    setText(freezeButton, countdown ? `时停 ${(lastTenth / 10).toFixed(1)}s` : label)
    viewport.classList.toggle('frozen', countdown && game.phase === 'playing')
  }

  // HUD 只在事件发生时刷新，只有进行中的进度条需要逐帧更新。
  function updateHud() {
    if (game.phase !== 'playing') return
    if (hudDirty || game.attackers !== lastAttackers || (game.rushUntil > game.elapsed) !== lastRush) syncHud()
    if (game.plan.indoor) {
      const status = game.map === 'hospital'
        ? game.blackout ? '停电 · 启动备用电源' : game.light ? '备用供电中' : `停电倒计时 ${Math.ceil(8 - game.elapsed % 12)}s`
        : game.podWarning ? (game.warningSeconds ? `培养舱破裂 · ${game.warningSeconds}s` : '培养舱即将开启') : game.rushUntil > game.elapsed ? '培养舱已破裂' : '实验区封锁'
      setText(phaseLabel, status)
      const charging = game.chargingSpitters
      const acid = game.acid.length ? `酸液来袭 ×${game.acid.length}` : charging ? `喷吐蓄力 ×${charging}` : ''
      const melee = game.attackers
      setHidden(warning, !acid && !melee)
      if (acid || melee) setText(warning, [acid, melee ? `围栏受袭 ×${melee}` : ''].filter(Boolean).join(' · '))
    }
    if (Math.ceil(game.frozen * 10) !== lastTenth) syncFreeze()
    if (game.streak >= 2 && chain.value !== game.streakFraction) chain.value = game.streakFraction
    if (game.reloading) reloadBar.value = 1 - game.reloading / game.weapon.reload
  }

  function showToast(text: string) {
    intro.hidden = true
    toast.textContent = text
    toastSeconds = 1.25
    toast.hidden = false
  }

  for (const key of Object.keys(challenges) as Challenge[]) {
    const button = makeButton(challenges[key].name, () => chooseMap('rapid', key), 'small-button')
    button.dataset.challenge = key
    challengeList.append(button)
  }

  function chooseMap(mode: Mode, choice: Challenge = 'standard') {
    selected = choice
    const rapid = mode === 'rapid'
    route.classList.toggle('rapid-route', rapid)
    const daily = choice === 'daily' ? dailyChallenge() : undefined
    randomMap.hidden = !rapid || !!daily
    challengeList.hidden = badges.hidden = !rapid
    if (rapid) {
      for (const button of challengeList.querySelectorAll('button')) {
        button.setAttribute('aria-pressed', String(button.dataset.challenge === choice))
      }
      badges.open = false
      rapidCollection(badges, records)
    }
    setText(element('route-title'), rapid ? '极速防守 · 90 秒' : mode === 'campaign' ? '五波战役 · 选择地图' : '无尽生存 · 选择地图')
    setText(element('route-note'), rapid
      ? challenges[choice].note + ' 守住 90 秒即获胜，每 20 秒自动获得空投。'
      : mode === 'campaign' ? '选择哨站开始防守，通关后解锁下一张地图。' : '在已解锁的地图挑战最高波次。新地图由战役解锁。')
    const list = element('maps')
    list.replaceChildren()
    list.classList.toggle('daily', !!daily)
    maps.forEach((map, i) => {
      if (daily && daily.map !== map.id) return
      const locked = !daily && i > records.career.cleared
      const card = makeButton('', () => {
        if (daily && daily.date !== dailyChallenge().date) return chooseMap('rapid', 'daily')
        route.close()
        start(mode, map.id, choice)
      }, 'map-card')
      card.disabled = locked
      card.dataset.map = map.id
      const image = document.createElement('img')
      image.src = mapPreview(map.id)
      image.alt = ''
      const status = document.createElement('small')
      status.textContent = `0${i + 1}　/　${locked ? '未解锁' : i < records.career.cleared ? '已通关' : '可部署'}`
      if (rapid && !locked) {
        status.textContent = (daily ? daily.date + ' · 今日最高 ' : '本图最高　') + records.rapidBest(map.id, choice, daily?.date)
      }
      const title = document.createElement('strong')
      title.textContent = daily ? map.name + ' · 开始挑战 ↗' : map.name
      const hint = document.createElement('span')
      hint.textContent = locked ? `通关「${maps[i - 1].name}」后解锁` : mode === 'rapid' && map.id === 'quarry' ? '视野开阔，适合练习爆头和连杀。' : map.rule
      card.append(image, status, title, hint)
      list.append(card)
    })
    if (!route.open) route.showModal()
    route.scrollTop = 0
    if (rapid) challengeList.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
  }

  function start(mode: Mode = game.mode, map: MapId = game.map, choice: Challenge = game.rapid?.challenge ?? 'standard') {
    const daily = mode === 'rapid' && choice === 'daily'
    if (!daily && maps.findIndex(entry => entry.id === map) > records.career.cleared) return
    const next = new Game(Math.random, mode, map, choice)
    const { urls, roster } = deploymentAssets(next)
    audio.loadBattle()
    void prepare(urls, view => {
      view.prepare(next, roster)
      retainDeployment(urls)
      heardBlasts = heardHits = 0
      game = next
      previousBest = game.rapid ? records.rapidBest(game.map, choice, game.rapid.date)
        : game.endless ? records.bestWave : records.best
      aim = view.center()
      game.startWave()
      audio.restartMusic()
      audio.play('start')
      refreshPhase()
    })
  }

  function goHome() {
    renderer?.releaseMap()
    retainDeployment([])
    game = new Game()
    aim = { x: 0, y: 0 }
    panel.replaceChildren(...cover)
    element('home-wave').textContent = String(records.bestWave)
    element('home-best').textContent = String(records.best)
    drawCollection(element('career-title'), element('collection'), records.career)
    audio.restartMusic()
    refreshPhase()
    deployButton.focus({ preventScroll: true })
  }

  // 未打完的一局无法恢复，所以离开前需要再点一次确认。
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

  // 把浮层内容替换为标题、说明和一个主按钮。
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

  function prefetch(roster: Game['plan']['roster']) {
    void loadTextures(waveAssets(game.map, roster)).catch(error => {
      console.warn('预载失败，进入下一波时重试', error)
    })
  }

  function drawShop() {
    renderer?.invalidate() // 修复和升级会改变面板下方的围栏。
    drawSupplies(game, drawPanel, makeButton, homeButton, () => {
      syncHud()
      if (panel.querySelector('.perks')) overlay.scrollTop = 0
      drawShop()
    }, () => {
      if (!game.nextPlan || game.choices.length) return
      void prepare(waveAssets(game.map, game.nextPlan.roster), view => {
        game.nextWave()
        view.prepare(game)
        audio.play('start')
        refreshPhase()
      })
    })
  }

  // 更新所有随游戏阶段变化的内容，每次切换阶段时执行一次。
  function refreshPhase() {
    renderer?.invalidate()
    const resume = shownPhase === 'paused'
    shownPhase = game.phase
    shell.dataset.phase = game.phase
    shell.dataset.mode = game.mode
    setText(element('wave-label'), game.rapid ? '剩余时间' : '波次')
    setText(element('credits-label'), game.rapid ? '击退' : '补给点')
    freezeButton.title = game.rapid ? '本局两次，每次暂停敌人 3 秒，挑战仍计时' : '每波一次，暂停敌人行动 3 秒'
    waveNumber.classList.remove('critical')
    viewport.classList.remove('final-seconds')
    defeatAge = -1
    viewport.classList.toggle('defeated', game.phase === 'lost')
    floats.replaceChildren()
    combat.hidden = game.phase !== 'playing'
    intro.getAnimations().forEach(animation => animation.cancel())
    intro.hidden = true
    armed = false
    explosion = undefined
    renderer?.shots.clear()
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
    const previousCleared = records.career.cleared
    if (finished || game.phase === 'shop') records.saveWave(game)
    const mapIndex = maps.findIndex(entry => entry.id === game.map)
    sector.innerHTML = `<i></i> 北区 · ${maps[mapIndex].name}`
    lamp.hidden = !playing || (game.map !== 'forest' && game.map !== 'hospital')
    overlay.classList.toggle('shopping', game.phase === 'shop' || finished)
    overlay.scrollTop = 0
    overlay.hidden = playing
    touch.hidden = !playing
    freezeButton.hidden = !playing
    remaining.hidden = !!game.rapid || (!playing && game.phase !== 'paused')
    viewport.classList.toggle('playing', playing)
    pauseButton.disabled = !playing && game.phase !== 'paused'
    const labels: Record<Phase, string> = {
      ready: '等待部署', playing: game.plan.name, shop: '波次间歇',
      paused: '已暂停', lost: '防线失守', won: '任务完成',
    }
    setText(phaseLabel, labels[game.phase])
    pauseButton.firstChild!.textContent = game.phase === 'paused' ? '继续 ' : '暂停 '
    if (playing) {
      // 战役名单固定，使用独立取值预览，不消耗本局随机数。无尽模式等实际名单生成。
      if (!resume && game.mode === 'campaign' && game.wave + 1 < totalWaves) {
        const next = planWave('campaign', game.wave + 1, () => 0, game.map)
        prefetch(next.roster)
      }
      if (overlay.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
      if (!resume) {
        const title = game.rapid ? `${maps[mapIndex].name} · 守住 90 秒` : `${maps[mapIndex].name} · ${String(game.wave + 1).padStart(2, '0')}　/　${game.plan.name}`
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
      if (game.endless && game.nextPlan) prefetch(game.nextPlan.roster)
      drawShop()
    } else if (game.phase === 'paused') {
      const boost = game.rapid?.boost
      const bonus = boost ? `${boosts[boost].name} · ${boosts[boost].detail}。` : ''
      const resumeButton = drawPanel('暂停', game.rapid
        ? bonus + '连续 3 秒未击杀会中断连杀。达到 5 / 10 / 20 / 30 连杀，得分 ×1.5 / ×2 / ×3 / ×4。时停期间挑战仍计时。'
        : game.endless ? buildSummary(game) : '准备好后继续防守。', '继续防守', togglePause)
      const guideLink = makeButton('战术图鉴', openGuide, 'small-button home')
      guideLink.setAttribute('aria-haspopup', 'dialog')
      resumeButton.after(guideLink, homeButton())
      resumeButton.focus()
    } else if (finished && game.rapid) {
      const high = (game.rapid.challenge === 'daily' ? '今日' : '本图') + (game.score > previousBest ? '新纪录' : '最高')
      const restart = drawPanel(game.phase === 'won' ? '极速防守成功' : '防线失守',
        `本局得分 ${game.score}　/　${high} ${records.rapidBest(game.map, game.rapid.challenge, game.rapid.date)}`, '再来一局', () => start())
      restart.before(reportCard(game, records))
      restart.after(homeButton(true))
      restart.focus({ preventScroll: true })
    } else if (finished) {
      const scoreLabel = game.score > previousBest ? '刷新最高分' : `历史最高 ${records.best}`
      const restart = drawPanel(game.phase === 'won' ? mapIndex === maps.length - 1 ? '五座哨站全部守住' : '防线守住了' : '防线失守',
        game.endless ? `守住 ${game.wave} 波 · 得分 ${game.score} · ${game.wave > previousBest ? '新纪录' : '最高 ' + records.bestWave + ' 波'}`
          : `本局得分 ${game.score}　/　${scoreLabel}`, '再挑战一次', () => start())
      restart.before(reportCard(game, records))
      if (game.phase === 'won' && maps[mapIndex + 1]) {
        const next = maps[mapIndex + 1]
        const label = previousCleared < records.career.cleared ? '已解锁' : '下一站'
        restart.before(makeButton(`${label} · ${next.name} ↗`, () => start('campaign', next.id), 'primary onward'))
        restart.className = 'small-button home'
      }
      restart.after(homeButton(true))
      restart.focus({ preventScroll: true })
    }
    syncHud()
  }

  // 防线失守后先停在最后一幕：播放失败音效，画面渐暗泛红，过渡结束再显示结算面板。
  function startDefeat() {
    defeatAge = 0
    viewport.classList.remove('final-seconds')
    if (game.rapid) syncHud()
    // 先结算存档，过渡期间关闭页面也不会丢记录。
    records.saveWave(game)
    records.saveScore(game)
    audio.defeat()
    fireHeld = false
    setScope(false)
    toast.hidden = true
    viewport.classList.add('defeated')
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
  // 记录开镜时的位置，鼠标灵敏度以这个点为基准计算。
  function setScope(value: boolean) {
    if (value && armed) return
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
    // 在开镜位置附近按灵敏度调整移动量，同时保证准星仍能到达画布两侧边缘。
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
    audio.play('reload', game.weaponIndex, game.reloading)
    showToast('换弹中')
  }

  // 扣一次扳机：先确定目标，再根据结果给出反馈。
  function shoot() {
    if (!renderer) return
    if (game.recover > 0 || game.reloading > 0) return
    const traces = renderer.shotTargets(game, aim)
    const [target, ...extra] = traces
    const kills = game.kills
    const previousScore = game.score
    const boss = game.boss
    const wasEnraged = boss && enraged(boss)
    const result = game.shoot(target?.enemy, target.head, target.barrel, extra)
    if (result === 'blocked') return
    if (result === 'empty') {
      audio.play('empty')
      reload()
      return
    }
    hudDirty = true
    renderer.shots.record(game, traces, viewport.clientHeight)
    head = traces.some((trace, i) => trace.head && game.pelletResults[i] !== 'miss')
    hit = 0
    shotAge = 0
    shotInterval = game.recover
    audio.shot(game.weaponIndex)
    if (result !== 'miss') {
      hit = 0.17
      if (result === 'shield' || result === 'break') {
        audio.play('metal')
        showToast(result === 'break' ? '盾牌击碎' : '盾牌格挡 · 瞄准头部')
      } else if (result !== 'barrel') audio.play(head ? 'headshot' : 'hit')
    }
    if (result === 'barrel') showToast(`油桶引爆 · +${game.score - previousScore} 分`)
    if (result === 'kill' || result === 'critical') {
      const label = game.kills - kills > 1 ? `一击 ×${game.kills - kills}` : result === 'critical' ? '爆头击杀' : '击杀'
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
    } else if (result === 'hit' && head) {
      showToast('爆头命中')
    }
    if (boss) {
      if (boss.death !== null) showToast(`监工倒下 · +${game.score - previousScore} 分`)
      else if (!wasEnraged && enraged(boss)) {
        audio.play('alarm')
        showToast('监工狂暴 · 移动和攻击加速')
      }
    }
    records.saveScore(game)
  }

  const grenadeHint = '点击目标区域投掷 · 再按 G 取消'
  function disarm() {
    armed = false
    if (toast.textContent === grenadeHint) {
      toast.hidden = true
      toastSeconds = 0
    }
    hudDirty = true
  }
  function arm() {
    if (!game.inventory.grenade || game.phase !== 'playing') return
    if (armed) return disarm()
    armed = true
    fireHeld = false
    setScope(false)
    zoom = 0
    hudDirty = true
    showToast(grenadeHint)
  }
  function deployBarrier() {
    if (!game.deployBarrier()) return
    hudDirty = true
    showToast('路障已部署 · 耐久 +40')
  }
  grenade.addEventListener('click', arm)
  barrier.addEventListener('click', deployBarrier)
  function illuminate() {
    if (game.illuminate()) audio.play('click')
  }
  lamp.addEventListener('click', illuminate)
  rapidButton.addEventListener('click', () => chooseMap('rapid'))
  randomMap.addEventListener('click', () => {
    route.close()
    const count = Math.min(maps.length, records.career.cleared + 1)
    start('rapid', maps[Math.floor(Math.random() * count)].id, selected)
  })
  endlessButton.addEventListener('click', () => chooseMap('endless'))
  deployButton.addEventListener('click', () => chooseMap('campaign'))
  deployButton.firstChild!.textContent = '五波战役 '
  deployButton.disabled = false
  syncHud()
  pauseButton.addEventListener('click', togglePause)
  muteButton.addEventListener('click', () => {
    audio.muted = audio.audible
    if (!audio.muted) audio.play('click')
  })
  // 按钮显示实际是否有声音。自动播放被拦截时显示为关，点一下即可打开。
  audio.onchange = () => {
    setText(muteButton, audio.audible ? '声音 开' : '声音 关')
    muteButton.setAttribute('aria-pressed', String(!audio.audible))
    musicButton.disabled = !audio.audible
  }
  // 这些按钮已有自己的音效。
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
    if (!renderer || game.phase !== 'playing') return
    pointFrom(event)
    if (armed && event.button === 0) {
      const before = game.kills
      if (game.grenade(renderer.blastTargets(game.enemies, aim))) {
        explosion = { ...aim, age: 0 }
        audio.blast('grenade')
        showToast(`手雷 · 击退 ${game.kills - before}`)
      }
      disarm()
      return
    }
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
    // 触控板一次手势会触发多个滚轮事件，只切换一次武器。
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
    if (deploying.open || preferences.dialog.open || route.open || guide.open) return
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
    if (event.code === 'KeyL') illuminate()
    if (event.code === 'KeyG') arm()
    if (event.code === 'KeyB') deployBarrier()
    if (event.code === 'KeyR') reload()
    const weaponKeys = weapons.map((_, i) => 'Digit' + (i + 1))
    const index = weaponKeys.indexOf(event.code)
    if (index !== -1) equip(index)
  })
  // 玩家离开页面时自动暂停。
  window.addEventListener('blur', () => { if (game.phase === 'playing') togglePause() })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.phase === 'playing') togglePause()
  })

  let previous = performance.now()
  function frame(now: number) {
    // 限制单帧时长，避免页面卡顿后游戏突然跳过一大段。
    const dt = Math.min(0.05, (now - previous) / 1000)
    previous = now
    // 静态面板保留最后一帧。继续校准时钟和 F3，恢复时不会补算停留时间。
    const changed = shownPhase !== game.phase || renderer?.needsRedraw
    if (game.phase === 'playing' || (game.phase !== 'ready' && changed)) updateFrame(now, dt)
    trackFrame(now, game, renderer)
    requestAnimationFrame(frame)
  }

  function updateFrame(now: number, dt: number) {
    // 记录更新前的状态，与更新后对比，用来触发音效和刷新 HUD。
    const protection = game.barrier
    const health = game.health
    const reloadBefore = game.reloading
    const boss = game.boss
    const streakBefore = game.streak
    const countBefore = game.livingEnemies
    const pods = game.podWarning
    const blackout = game.blackout
    const seconds = game.rapid?.seconds
    const drops = game.rapid?.drops
    const stage = game.plan.stage
    game.update(dt)
    if (game.rapid && game.phase === 'playing') {
      if (game.rapid.seconds !== seconds) hudDirty = true
      if (game.rapid.drops !== drops) {
        const supply = game.rapid.supplies[game.rapid.drops - 1]
        const boost = boosts[supply]
        if (!armed) showToast(`${boost.name} · ${boost.detail}`)
        hudDirty = true
      }
      if (game.rapid.seconds === 10 && seconds !== 10) audio.play('alarm')
      if (stage !== game.plan.stage) {
        hudDirty = true
        if (!armed) showToast(game.boss ? '决战 · 监工登场' : '极速防守 · ' + game.rapid.name)
      }
    }
    if ((!pods && game.podWarning) || (!blackout && game.blackout)) audio.play('alarm')
    if (protection !== game.barrier || health !== game.health || streakBefore !== game.streak || countBefore !== game.livingEnemies
      || (reloadBefore > 0 && !game.reloading)) hudDirty = true
    if (!boss && game.boss) audio.play('alarm')
    if (game.phase === 'playing') {
      if (reloadBefore > 0 && !game.reloading) audio.play('loaded', game.weaponIndex)
      audio.update(game, dt)
    }
    if (heardHits !== game.fenceHits) {
      // 每次攻击都有撞击声，路障挡下时也一样。同帧多次受击只播放最重的一下。
      const recent = game.impacts.slice(heardHits - game.fenceHits)
      heardHits = game.fenceHits
      audio.fence(recent.map(impact => impact.kind))
    }
    if (heardBlasts !== game.blastCount) {
      // 同帧连锁爆炸只播放一次主爆声，优先使用油桶的燃烧尾音。
      const recent = game.blasts.slice(heardBlasts - game.blastCount)
      heardBlasts = game.blastCount
      audio.blast(recent.some(blast => blast.barrel) ? 'barrel' : 'bomber')
      records.saveScore(game)
      hudDirty = true
    }
    if (shownPhase === 'playing' && game.phase === 'lost') {
      if (defeatAge < 0) startDefeat()
      else if ((defeatAge += dt) >= defeatSeconds) refreshPhase()
    } else if (shownPhase !== game.phase) refreshPhase()
    if (fireHeld && game.reloading === 0) shoot()
    if (explosion && (explosion.age += dt) >= .9) explosion = undefined
    // 换弹会自己播放后拉和闭锁，期间不再补开火后的护木声。
    if (game.phase === 'playing' && game.weaponIndex === shotgunIndex && !game.reloading) {
      if (shotAge < shotInterval * pump.pull && shotAge + dt >= shotInterval * pump.pull) audio.play('pump-pull')
      if (shotAge < shotInterval * pump.lock && shotAge + dt >= shotInterval * pump.lock) audio.play('pump-lock')
    }
    shotAge += dt
    hit = Math.max(0, hit - dt)
    toastSeconds = Math.max(0, toastSeconds - dt)
    if (toastSeconds === 0 && !toast.hidden) toast.hidden = true
    if (!lamp.hidden) {
      const hospital = game.map === 'hospital'
      const disabled = hospital ? !game.blackout : game.cooldown > 0
      if (lamp.disabled !== disabled) lamp.disabled = disabled
      lamp.classList.toggle('lit', game.light > 0)
      setText(lamp, hospital ? game.blackout ? '备用电源 L' : game.light ? '备用供电' : '供电正常'
        : game.light ? `照明 ${Math.ceil(game.light)}s`
        : game.cooldown ? `冷却 ${Math.ceil(game.cooldown)}s` : '探照灯 L')
    }
    updateHud()
    const motion = !reducedMotion.matches
    zoom = motion ? Math.max(0, Math.min(1, zoom + (scope ? dt : -dt) / 0.2)) : Number(scope)
    swap = motion ? Math.max(0, swap - dt / 0.2) : 0
    renderer?.draw(game, aim, {
      armed, explosion, shotInterval, dt,
      zoom: zoom * zoom * (3 - 2 * zoom), shotAge, hit, head, time: now / 1000, swap, motion,
    })
  }
  element('loading').hidden = true
  element('actions').inert = false
  rapidButton.hidden = endlessButton.hidden = deployButton.hidden = false
  audio.scene = 'cover'
  audio.unlock(muteButton)
  requestAnimationFrame(frame)
}

try {
  mountGame()
} catch (error) {
  console.error('游戏启动失败', error)
  element('loading-bar').hidden = true
  element('loading-label').textContent = '无法启动游戏，请刷新重试。'
  const retry = element('retry')
  retry.hidden = false
  retry.onclick = () => location.reload()
}
