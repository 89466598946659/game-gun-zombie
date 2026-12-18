// 用 PixiJS 绘制游戏状态。瞄准镜里显示的是另一份放大的场景。
import { Application, Assets, RendererType, Container, GraphicsContext, FillGradient, Graphics, Sprite, type Texture } from 'pixi.js'
import { ExplosionLayer, explosionUrl } from './explosion'
import { shotgunIndex, scatter } from './config/weapons'
import { Weather } from './weather'
import { backgrounds, podUrl, drumUrl, drumHalfWidth, fuelDrum } from './map-art'
import { pacing } from './config/waves'
import { acidAttack } from './config/enemies'
import { labPods, type MapId } from './config/maps'
import { enemyTypes, type Enemy, type Game, type Position, type Barrel, type ShotTarget } from './game'
import { EnemyArt, enemyImages, type EnemySprite } from './enemy-art'
import { createWeapons, weaponImages, createMuzzleFlash } from './weapon-art'

export interface Point { x: number; y: number }
interface Target { enemy: Enemy; x: number; y: number; h: number }

interface EnemyView {
  normal: EnemySprite
  scoped: EnemySprite
}

export class Renderer {
  private readonly weather = new Weather()
  private readonly scene = new Container()
  private readonly scopeScene = new Container()
  private readonly backdrop = new Graphics()
  private readonly shade = new Graphics()
  private readonly scopeMask = new Graphics()
  private readonly scopeRing = new Graphics()
  private readonly enemies = new Container({ sortableChildren: true })
  private readonly scopedEnemies = new Container({ sortableChildren: true })
  private readonly enemyViews = new Map<number, EnemyView>()
  private map: MapId = 'quarry'
  private readonly pods = labPods.lanes.map(lane => ({
    lane,
    views: [this.enemies, this.scopedEnemies].map(layer => {
      const view = layer.addChild(new Sprite(Assets.get<Texture>(podUrl)))
      view.anchor.set(.5, 1)
      view.zIndex = -1
      return view
    }),
  }))
  private readonly drums = Array.from({ length: 3 }, () => ({
    normal: this.enemies.addChild(fuelDrum()),
    scoped: this.scopedEnemies.addChild(fuelDrum()),
  }))
  private readonly fire = new ExplosionLayer()
  private readonly scopedFire = new ExplosionLayer()
  private readonly fence = new GraphicsContext()
  private readonly warnings = new GraphicsContext()
  private fenceState = ''
  private readonly weapon = new Container()
  private readonly muzzleFlash = createMuzzleFlash()
  private readonly reticle = new Graphics()
  private readonly blast = new Graphics()
  private readonly damage = new Graphics()
  private damageGradient?: FillGradient
  private readonly background: Sprite
  private readonly scopedBackground: Sprite
  crosshair = 'cross'
  private lowQuality = false

  setQuality(low: boolean) {
    if (this.lowQuality === low) return
    this.lowQuality = low
    this.resize()
  }

  private width = 0
  private height = 0

  get diagnostics() {
    const { type, canvas } = this.app.renderer
    return {
      backend: type === RendererType.WEBGL ? 'WebGL' : type === RendererType.CANVAS ? 'Canvas' : 'WebGPU',
      resolution: `${canvas.width} × ${canvas.height}`,
      quality: this.lowQuality ? '流畅' : '高清',
      particles: this.weather.particleCount,
    }
  }

  static async create(canvas: HTMLCanvasElement, viewport: HTMLElement, progress: (value: number) => void) {
    // 用 Image 解码内联图片，受限的 WebView 无需 Blob worker 或 fetch。
    Assets.setPreferences({ preferCreateImageBitmap: false })
    // 等所有请求结束后才允许重试，避免上一次的进度混入下一次加载。
    const urls = [...Object.values(backgrounds), drumUrl, podUrl, explosionUrl, ...Object.values(enemyImages), ...weaponImages]
    let loaded = 0
    const results = await Promise.allSettled(urls.map(async url => {
      await Assets.load<Texture>(url)
      progress(++loaded / (urls.length + 1))
    }))
    const failure = results.find(result => result.status === 'rejected')
    if (failure?.status === 'rejected') throw failure.reason

    const app = new Application()
    await app.init({
      canvas,
      autoStart: false,
      autoDensity: true,
      antialias: true,
      backgroundColor: '#3d443b',
      preference: ['webgl', 'canvas'],
    })
    const renderer = new Renderer(app, viewport)
    progress(1)
    return renderer
  }

  private readonly enemyArt = new EnemyArt()
  private readonly weapons = createWeapons()

  private constructor(private readonly app: Application, private readonly viewport: HTMLElement) {
    const texture = Assets.get<Texture>(backgrounds.quarry)
    this.background = new Sprite(texture)
    this.scopedBackground = new Sprite(texture)
    const { normal, scoped } = this.weather
    this.scene.addChild(this.background, normal.back, this.enemies, this.fire.root, new Graphics(this.fence),
      normal.front, new Graphics(this.warnings))
    this.scopeScene.addChild(this.backdrop, this.scopedBackground, scoped.back, this.scopedEnemies,
      this.scopedFire.root, new Graphics(this.fence), scoped.front, new Graphics(this.warnings))
    this.scopeScene.mask = this.scopeMask
    const { core, smoke, casing } = this.muzzleFlash
    this.weapon.addChild(...this.weapons.map(weapon => weapon.art), smoke, core, casing)
    app.stage.eventMode = 'none'
    app.stage.addChild(this.scene, this.shade, this.scopeScene, this.scopeMask, this.scopeRing,
      this.weapon, this.reticle, this.blast, this.damage)
    new ResizeObserver(() => this.resize()).observe(viewport)
    this.resize()
  }

  center(): Point {
    return { x: this.width / 2, y: this.height * 0.55 }
  }

  private get scopeRadius() {
    return Math.min(this.width, this.height) * 0.29
  }

  private resize() {
    const width = this.viewport.clientWidth
    const height = this.viewport.clientHeight
    if (!width || !height) return
    this.fenceState = ''
    this.width = width
    this.height = height
    this.app.renderer.resize(width, height, Math.min(this.lowQuality ? 1 : 2, devicePixelRatio || 1))

    const scale = Math.max(width / this.background.texture.width, height / this.background.texture.height)
    for (const background of [this.background, this.scopedBackground]) {
      background.scale.set(scale)
      const center = this.map === 'forest' ? .56 : this.map === 'city' ? .54 : .5
      background.position.set((width - background.width) * center, (height - background.height) * 0.54)
    }

    this.backdrop.clear().rect(0, 0, width, height).fill('#3d443b')
    this.shade.clear().rect(0, 0, width, height).fill('#080b08e8')
    this.scopeMask.clear().circle(0, 0, this.scopeRadius).fill('#fff')
    this.scopeRing.clear().circle(0, 0, this.scopeRadius).stroke({ color: '#777b65', width: 2 })

    const center = { x: width / 2, y: height / 2 }
    this.damage.clear()
    this.damageGradient?.destroy()
    this.damageGradient = new FillGradient({
      type: 'radial',
      textureSpace: 'global',
      center,
      outerCenter: center,
      innerRadius: height * 0.26,
      outerRadius: Math.hypot(width, height) / 2,
      colorStops: [{ offset: 0, color: '#c13d1f00' }, { offset: 1, color: '#c13d1f' }],
    })
    this.damage.rect(0, 0, width, height).fill(this.damageGradient)
  }

  // 根据路线和前进进度把敌人投影到屏幕，由远到近排列。
  private project({ lane, progress }: Position) {
    const laneWidth = Math.min(this.width * .36, this.height * .68)
    const farWidth = Math.min(laneWidth * .48, Math.max(laneWidth * .23, this.height * .125))
    const depth = 1 / (1 - progress * .88)
    return {
      x: this.width * .51 + lane * (farWidth + (laneWidth - farWidth) * progress),
      y: this.height * .56 + this.height * .38 * (depth - 1) / (1 / .12 - 1),
      h: this.height * (.055 + .048 * depth),
    }
  }

  private targets(enemies: Enemy[]): Target[] {
    return enemies.map(enemy => {
      const point = this.project(enemy)
      const h = point.h * enemyTypes[enemy.kind].height
      const x = point.x + Math.sin(enemy.age * 1.8 + enemy.id) * h * .11 * Math.min(1, (1 - enemy.progress) * 6)
      return { enemy, x, y: point.y, h }
    }).sort((a, b) => a.y - b.y)
  }

  private drumPoint(barrel: Barrel) {
    const { x, y, h } = this.project(barrel)
    return { x, y, h: Math.max(32, h * .64) }
  }

  private drawStreet(game: Game, motion: boolean) {
    for (const { lane, views } of this.pods) {
      for (const view of views) {
        view.visible = game.podWarning
        if (!view.visible) continue
        const { x, y, h } = this.project({ lane, progress: labPods.progress })
        view.position.set(x, y)
        view.scale.set(h * 1.24 / view.texture.height)
      }
    }
    this.drums.forEach((pair, i) => {
      const barrel = game.barrels[i]
      pair.normal.visible = pair.scoped.visible = !!barrel && !barrel.spent
      if (!pair.normal.visible) return
      const { x, y, h } = this.drumPoint(barrel)
      for (const view of [pair.normal, pair.scoped]) {
        view.position.set(x, y)
        view.scale.set(h)
        view.zIndex = y
      }
    })
    this.fire.reset()
    this.scopedFire.reset()
    for (const blast of game.blasts) {
      const point = this.project(blast)
      const y = point.y - point.h * (blast.barrel ? .32 : .6)
      const size = Math.min(this.height * .52, point.h * (blast.barrel ? 1.6 : 1.34))
      this.fire.draw(point.x, y, size, blast.age, blast.lane, motion)
      if (this.scopeScene.visible) this.scopedFire.draw(point.x, y, size, blast.age, blast.lane, motion)
    }
  }

  private get radius() { return Math.min(this.width, this.height) * .19 }

  blastTargets(enemies: Enemy[], aim: Point) {
    return this.targets(enemies).filter(({ x, y, h, enemy }) =>
      enemy.death === null && Math.hypot(x - aim.x, y - h * .5 - aim.y) <= this.radius
    ).map(target => target.enemy)
  }

  // 准星的命中判定。近处的敌人会挡住后面的，所以优先检查。
  // 垂直位置从脚底算起，以敌人身高为单位。
  shotTargets(game: Game, aim: Point) {
    const targets = this.targets(game.enemies).reverse()
    const trace = (point: Point) => this.targetAt(game, point, targets) ?? { head: false }
    if (game.weaponIndex !== shotgunIndex) return [trace(aim)]
    return scatter.map(offset => trace({ x: aim.x + offset.x * this.height, y: aim.y + offset.y * this.height }))
  }

  private targetAt(game: Game, aim: Point, targets: Target[]): ShotTarget | undefined {
    const barrel = game.barrels.filter(b => {
      const { x, y, h } = this.drumPoint(b)
      return !b.spent && Math.abs(aim.x - x) < h * drumHalfWidth && aim.y >= y - h && aim.y <= y
    }).sort((a, b) => b.progress - a.progress)[0]
    for (const target of targets) {
      if (barrel && target.enemy.progress < barrel.progress) break
      const { enemy, x, y, h } = target
      if (enemy.death !== null || !game.visibility(enemy)) continue
      const relativeY = (y - aim.y) / h
      const width = enemy.kind === 'heavy' || enemy.kind === 'boss' ? 1.2 : 1
      const dx = Math.abs(aim.x - x) / (h * width)
      if (relativeY >= 0.83 && relativeY <= 1.02 && dx < 0.095) return { enemy, head: true }
      if (relativeY >= 0 && relativeY < 0.85 && dx < (relativeY < 0.38 ? 0.14 : 0.205)) {
        return { enemy, head: false }
      }
    }
    if (barrel) return { barrel, head: false }
  }

  // zoom 和 swap 的范围是 0 到 1。shotAge 是距上次射击的秒数。
  // hit 是命中标记的剩余时间。开启减少动态效果时 motion 为 false。
  draw(game: Game, aim: Point, effects: {
    armed: boolean; explosion?: Point & { age: number }; zoom: number; shotAge: number; hit: number; head: boolean; time: number; swap: number; motion: boolean
  }) {
    const { zoom, shotAge, hit, head, time, swap, motion } = effects
    if (!this.width || !this.height) return
    if (this.map !== game.map) {
      this.map = game.map
      this.background.texture = this.scopedBackground.texture = Assets.get<Texture>(backgrounds[this.map])
      this.resize()
    }
    const playing = game.phase === 'playing'
    const scopeVisible = playing && zoom > 0
    // 快速上升，随后指数衰减。
    const recoil = playing && motion && shotAge < 0.35
      ? (1 - Math.exp(-190 * (shotAge + 0.008))) * Math.exp(-17 * shotAge) * game.weapon.kick
      : 0
    this.shade.visible = scopeVisible
    this.scopeScene.visible = scopeVisible
    this.scopeRing.visible = scopeVisible
    if (scopeVisible) {
      // 以瞄准点为中心缩放，让镜中心始终对准同一目标。
      this.shade.alpha = zoom
      this.scopeRing.alpha = zoom
      this.scopeRing.scale.set(0.8 + zoom * 0.2)
      this.scopeMask.scale.copyFrom(this.scopeRing.scale)
      const scopeZoom = 1 + zoom * (game.weapon.scopeZoom * (1 + recoil * 0.055) - 1)
      this.scopeScene.scale.set(scopeZoom)
      this.scopeScene.position.set(aim.x * (1 - scopeZoom), aim.y * (1 - scopeZoom))
      this.scopeMask.position.copyFrom(aim)
      this.scopeRing.position.copyFrom(aim)
    }

    const targets = this.targets(game.enemies)
    const tint = this.weather.draw(game, this.width, this.height, motion, scopeVisible, this.lowQuality)
    this.background.tint = this.scopedBackground.tint = tint
    this.drawStreet(game, motion)
    this.drawEnemies(game, targets, scopeVisible)
    this.drawFence(game, targets, motion)
    this.weapon.visible = playing ? zoom < 1 : game.phase === 'ready'
    if (this.weapon.visible) {
      const weaponAim = playing ? aim : { x: this.width * 0.76, y: this.height * 0.61 }
      this.weapon.alpha = 1 - zoom
      this.drawWeapon(game, weaponAim, playing ? shotAge : Infinity, recoil, motion ? time : 0)
      this.weapon.y += (zoom + swap) * this.height * 0.27
    }
    this.reticle.visible = playing
    if (playing) this.drawReticle(aim, zoom, hit, recoil, head)
    if (playing && game.weaponIndex === shotgunIndex && !effects.armed) {
      const scale = this.height * (1 + zoom * (game.weapon.scopeZoom - 1))
      for (const offset of scatter.slice(1)) {
        this.reticle.circle(offset.x * scale, offset.y * scale, 1.6)
          .fill({ color: 0xffdb92, alpha: .86 }).stroke({ color: 0x1b140e, width: .8 })
      }
    }
    this.blast.clear()
    if (playing && effects.armed) this.blast.circle(aim.x, aim.y, this.radius)
      .fill({ color: 0xffae37, alpha: .12 }).stroke({ color: 0xffce70, width: 2 })
    const flash = effects.explosion
    if (flash && playing) this.fire.draw(flash.x, flash.y, this.radius * 2, flash.age, 1, motion)
    this.damage.visible = game.impact > 0
    this.damage.alpha = game.impact * 1.35
    this.app.render()
  }

  // 围栏只在外观变化时重绘，攻击进度条则每帧重绘。
  private drawFence(game: Game, targets: Target[], motion: boolean) {
    const { armor, obstacle } = game.levels
    const state = [armor, obstacle, game.barrier > 0, Math.ceil(game.health / 25)].join('-')
    if (state !== this.fenceState) {
      this.fenceState = state
      const g = this.fence.clear()
      const w = this.width
      const y = this.height * 0.89
      if (game.barrier) g.rect(0, y - 8, w, 7).fill('#79d3be')
      const rail = armor ? '#484d48' : '#4a3829'
      const trim = armor ? '#949888' : '#8e7553'
      const count = Math.max(4, Math.round(w / 135))
      const span = w / count
      // 用独立的木板表现破损，看不到 HUD 时也能判断围栏状态。
      for (let i = 0; i < count; i++) {
        const x = span * i
        const broken = game.health <= 75 - (i % 4) * 25
        for (let j = 0; j < 2; j++) {
          const top = y + j * 34
          if (broken && j === 0) {
            g.poly([x, top, x + span * 0.52, top, x + span * 0.31, top + 7,
              x + span * 0.45, top + 17, x, top + 17]).fill(rail)
            continue
          }
          g.rect(x, top, span, 21).fill('#171711')
            .rect(x, top, span, 17).fill(rail).rect(x, top, span, 2).fill(trim)
            .rect(x + 9, top + 12, span * 0.66, 1).fill('#211e1777')
          for (let k = 0; k < 3; k++) {
            const a = x + span / 2 + (k - 1) * 11
            g.poly([a, top + 3, a + 6, top + 3, a, top + 15, a - 6, top + 15]).fill('#c18c41')
          }
        }
        g.rect(x - 8, y - 8, 16, 85).fill('#24241f')
          .rect(x - 7, y - 7, 12, 83).fill(trim).rect(x - 5, y - 5, 10, 82).fill(rail)
        for (const offset of [8, 42]) g.circle(x, y + offset, 2.4).fill('#b0a086')
        if (armor === 2) g.rect(x - 10, y + 19, 20, 9).fill('#899188')
        if (obstacle) g.rect(x + 11, y + 6, 5 + obstacle * 6, 4).fill('#72c7bd')
      }
    }
    const bars = this.warnings.clear()
    for (const { enemy, x, y, h } of targets) {
      if (enemy.death !== null) continue
      if (enemy.kind === 'screamer') {
        const pulse = motion ? enemy.age * 1.6 % 1 : .5
        for (const side of [-1, 1]) {
          for (const r of [.19, .29]) {
            const x0 = x + side * (r + .1 * pulse) * h
            bars.moveTo(x0, y - h * .99).quadraticCurveTo(x0 + side * h * .16, y - h * .85, x0, y - h * .71)
              .stroke({ color: 0xff81ee, width: 2, alpha: 1 - pulse * .55 })
          }
        }
      }
      if (enemy.hastened) bars.ellipse(x, y, h * .24, h * .045).stroke({ color: 0xe572ee, width: 2 })
      const ranged = enemy.kind === 'spitter' && enemy.progress >= acidAttack.stop
      if (!ranged && enemy.progress < 1) continue
      const top = y - h - 14
      const width = Math.min(64, this.width * 0.1)
      bars.rect(x - width / 2 - 2, top - 2, width + 4, 8).fill('#17140f')
        .rect(x - width / 2, top, width * enemy.attack, 4).fill(ranged ? '#a9ff4a' : enemy.attack > 0.7 ? '#ff6042' : '#ffc16b')
    }
    for (const drop of game.acid) {
      const start = this.project(drop)
      const end = this.project({ lane: drop.lane, progress: 1 })
      const t = drop.age / acidAttack.flight
      const x = start.x + (end.x - start.x) * t
      const y = (start.y - start.h * .92) * (1 - t) + end.y * .95 * t - Math.sin(t * Math.PI) * this.height * .16
      const r = 4 + 7 * t
      bars.circle(x, y, r * 1.65).fill('#aaff4838').circle(x, y, r).fill('#84d023')
        .circle(x - r * .22, y - r * .25, r * .54).fill('#eaff9a')
    }
    if (game.map === 'lab' && game.rushUntil > game.elapsed) {
      for (const lane of labPods.lanes) {
        const { x, y, h } = this.project({ lane, progress: labPods.progress })
        const t = motion ? Math.min(1, (game.elapsed - (game.rushUntil - pacing.rushDuration)) * 1.8) : 1
        for (let i = 0; i < 13; i++) {
          const dx = x + Math.sin(i * 2.4) * h * t * .68
          const dy = y - h * (1 - t) * (.3 + i % 5 * .17)
          bars.poly([dx,dy,dx + 6,dy - 9,dx + 8,dy - 1]).fill('#9ee6ddaa')
        }
      }
    }
  }

  // 每个敌人在普通画面和镜内各有一个精灵，离场后一并移除。
  private drawEnemies(game: Game, targets: Target[], scopeVisible: boolean) {
    const active = new Set<number>()
    for (const target of targets) {
      const { enemy, x, y, h } = target
      active.add(enemy.id)
      let view = this.enemyViews.get(enemy.id)
      if (!view) {
        const normal = this.enemyArt.create(enemy.kind)
        const scoped = this.enemyArt.create(enemy.kind)
        view = { normal, scoped }
        this.enemies.addChild(normal.root)
        this.scopedEnemies.addChild(scoped.root)
        this.enemyViews.set(enemy.id, view)
      }
      this.enemyArt.pose(view.normal, enemy, x, y, h, y)
      view.normal.root.alpha *= game.visibility(enemy)
      if (scopeVisible) this.enemyArt.pose(view.scoped, enemy, x, y, h, y)
      view.scoped.root.alpha = view.normal.root.alpha
    }
    for (const [id, view] of this.enemyViews) {
      if (active.has(id)) continue
      view.scoped.root.destroy({ children: true })
      view.normal.root.destroy({ children: true })
      this.enemyViews.delete(id)
    }
  }

  // 武器会轻微跟随瞄准点，静止时晃动，开枪时后坐，换弹时下沉。
  private drawWeapon(game: Game, aim: Point, shotAge: number, recoil: number, time: number) {
    const reloadProgress = game.reloading > 0 ? 1 - game.reloading / game.weapon.reload : 0
    const reloadDip = Math.sin(Math.PI * reloadProgress) ** 0.72
    const scale = Math.min(this.width / 510, this.height / 425, 2.2)
    const x = this.width - 145 * scale + (aim.x - this.width * 0.5) * 0.045
      + Math.sin(time * 1.12) * 1.5 + recoil * 10 + reloadDip * 24
    const y = this.height * 1.10 + (aim.y - this.height * 0.5) * 0.08
      + Math.sin(time * 2.3) * 2 - recoil * 14 + reloadDip * 87
    this.weapon.position.set(x, y)
    this.weapon.scale.set(scale * (1 + recoil * 0.036))
    this.weapon.rotation = (aim.x - this.width * 0.5) / this.width * 0.16
      + recoil * 0.082 - reloadDip * 0.28
    this.weapons.forEach(({ art }, index) => { art.visible = index === game.weaponIndex })

    const { muzzle } = this.weapons[game.weaponIndex]
    const { core, smoke, casing } = this.muzzleFlash
    core.visible = shotAge < 0.058
    smoke.visible = shotAge < 0.32
    casing.visible = shotAge > 0.014 && shotAge < 0.28
    if (core.visible) {
      core.position.copyFrom(muzzle)
      core.rotation = -0.72
      core.scale.set(0.88 + recoil * 0.29)
      core.alpha = 1 - shotAge / 0.058
    }
    if (smoke.visible) {
      smoke.position.set(muzzle.x - 24 * shotAge, muzzle.y - 64 * shotAge)
      smoke.scale.set(0.7 + shotAge * 1.7)
      smoke.alpha = 1 - shotAge / 0.32
    }
    if (casing.visible) {
      // 简单的抛物线轨迹。
      casing.position.set(16 + shotAge * 410, -90 - shotAge * 177 + shotAge ** 2 * 620)
      casing.rotation = shotAge * 23
      casing.alpha = 1 - shotAge / 0.28
    }
  }

  // 按所选样式绘制准星，开镜时加刻度，命中时加叉形标记。
  private drawReticle(aim: Point, zoom: number, hit: number, recoil: number, head: boolean) {
    const gap = 5 + recoil * (10 - zoom * 8)
    const reach = gap + 9 + zoom * (this.scopeRadius * 0.72 - gap - 9)
    const graphic = this.reticle
    graphic.position.copyFrom(aim)
    graphic.clear()
    if (this.crosshair === 'ring') {
      graphic.circle(0, 0, gap + 4).stroke({ color: '#121713', width: 3 })
        .circle(0, 0, gap + 4).stroke({ color: '#aae8d3', width: 1.5 })
    } else if (this.crosshair === 'dot') {
      graphic.circle(0, 0, 3.5).fill('#111611').circle(0, 0, 2).fill('#ffbb57')
    } else {
      graphic
        .moveTo(-reach, 0).lineTo(-gap, 0)
        .moveTo(gap, 0).lineTo(reach, 0)
        .moveTo(0, -reach).lineTo(0, -gap)
        .moveTo(0, gap).lineTo(0, reach)
      if (zoom > 0.8) {
        for (const side of [-1, 1]) {
          for (let i = 1; i <= 4; i++) {
            const offset = side * i * reach / 5
            graphic.moveTo(offset, -3).lineTo(offset, 3).moveTo(-3, offset).lineTo(3, offset)
          }
        }
      }
      graphic.stroke({ color: zoom > 0.5 ? '#141911' : '#efeddb', width: 1 })
    }
    if (hit > 0) {
      for (const dx of [-1, 1]) {
        for (const dy of [-1, 1]) {
          graphic.moveTo(dx * 6, dy * 6).lineTo(dx * 12, dy * 12)
        }
      }
      graphic.stroke({ color: head ? '#ff7747' : '#fff2ce', width: 2, alpha: Math.min(1, hit * 12) })
    }
    graphic.rect(-1, -1, 2, 2).fill('#ffc278')
  }
}
