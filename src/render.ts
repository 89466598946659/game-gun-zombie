// 用 PixiJS 绘制游戏状态。瞄准镜里显示的是另一份放大的场景。
import { Application, Assets, RendererType, Container, GraphicsContext, FillGradient, Graphics, Sprite, Texture } from 'pixi.js'
import { ShotEffects, type Trace } from './shot-effects'
import { pump, pumpPosition, recoilAt, reloadMotion } from './weapon-motion'
import { Barricade } from './barricade'
import { EnemyEffects } from './enemy-effects'
import { ExplosionLayer } from './explosion'
import { shotgunIndex, scatter } from './config/weapons'
import { lighting, type Lighting } from './lighting'
import { scopeGlass } from './optics'
import { Weather } from './weather'
import { backgrounds, podUrl, drumHalfWidth, fuelDrum } from './map-art'
import { pacing } from './config/waves'
import { acidAttack } from './config/enemies'
import type { MapId } from './config/maps'
import { enemyTypes, type Enemy, type EnemyKind, type Game, type Position, type Barrel, type ShotTarget } from './game'
import { EnemyArt, mouthHeight, type EnemySprite } from './enemy-art'
import { createWeapons, createMuzzleFlash } from './weapon-art'

export interface Point { x: number; y: number }
interface Target { enemy: Enemy; x: number; y: number; h: number }

interface DrumTarget extends Point { barrel: Barrel; h: number }

interface EnemyView {
  normal: EnemySprite
  scoped?: EnemySprite
  seen: number
}

export class Renderer {
  private readonly weather = new Weather()
  private readonly scene = new Container()
  private readonly scopeScene = new Container()
  private readonly backdrop = new Graphics()
  private readonly shade = new Graphics()
  private readonly scopeMask = new Graphics()
  private readonly scopeRing = scopeGlass()
  private readonly enemies = new Container({ sortableChildren: true })
  private readonly scopedEnemies = new Container({ sortableChildren: true })
  // 每波重新编号，按敌人实例区分，避免重开后沿用上一波的盾牌。
  private readonly enemyViews = new Map<Enemy, EnemyView>()
  private readonly launchOffsets = new WeakMap<Game['acid'][number], number>()
  private readonly spareBodies: EnemySprite[] = []
  private readonly spareShields: EnemySprite[] = []
  private map?: MapId
  private createPods() {
    return [-1, 1].map(side => ({
      side,
      views: [this.enemies, this.scopedEnemies].map(layer => {
        const view = layer.addChild(new Sprite(Assets.get<Texture>(podUrl)))
        view.anchor.set(.5, 1)
        view.zIndex = -1
        return view
      }),
    }))
  }

  private createDrums() {
    return Array.from({ length: 3 }, () => ({
      normal: this.enemies.addChild(fuelDrum()),
      scoped: this.scopedEnemies.addChild(fuelDrum()),
    }))
  }

  private pods: ReturnType<Renderer['createPods']> = []
  private drums: ReturnType<Renderer['createDrums']> = []
  private readonly fire = new ExplosionLayer()
  private readonly scopedFire = new ExplosionLayer()
  private readonly fence = new Barricade()
  readonly shots = new ShotEffects()
  private readonly effects = new EnemyEffects()
  private readonly warnings = new GraphicsContext()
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
  private dirty = true
  get needsRedraw() { return this.dirty }
  invalidate() { this.dirty = true }

  setQuality(low: boolean) {
    if (this.lowQuality === low) return
    this.lowQuality = low
    this.resize()
  }

  private width = 0
  private height = 0

  renderedFrames = 0

  get diagnostics() {
    const { type, canvas } = this.app.renderer
    return {
      backend: type === RendererType.WEBGL ? 'WebGL' : type === RendererType.CANVAS ? 'Canvas' : 'WebGPU',
      resolution: `${canvas.width} × ${canvas.height}`,
      quality: this.lowQuality ? '流畅' : '高清',
      particles: this.weather.particleCount,
    }
  }

  static async create(canvas: HTMLCanvasElement, viewport: HTMLElement) {
    const app = new Application()
    await app.init({
      canvas,
      autoStart: false,
      autoDensity: true,
      antialias: true,
      backgroundColor: '#3d443b',
      preference: ['webgl', 'canvas'],
    })
    return new Renderer(app, viewport)
  }

  private readonly enemyArt = new EnemyArt()
  private readonly weapons = createWeapons()

  private constructor(private readonly app: Application, private readonly viewport: HTMLElement) {
    this.background = new Sprite()
    this.scopedBackground = new Sprite()
    const { normal, scoped } = this.weather
    this.scene.addChild(this.background, normal.back, this.enemies, new Graphics(this.shots.graphics), this.fire.root, this.fence.normal, this.effects.normal,
      normal.front, new Graphics(this.warnings))
    this.scopeScene.addChild(this.backdrop, this.scopedBackground, scoped.back, this.scopedEnemies,
      new Graphics(this.shots.graphics), this.scopedFire.root, this.fence.scoped, this.effects.scoped, scoped.front, new Graphics(this.warnings))
    this.scopeScene.mask = this.scopeMask
    const { core, glow, smoke, casing } = this.muzzleFlash
    // Canvas 后端在枪焰是最后一张可见精灵时可能把加色混合带到下一帧。
    if (app.renderer.type === RendererType.CANVAS) core.blendMode = glow.blendMode = 'normal'
    this.weapon.addChild(...this.weapons.map(weapon => weapon.art), smoke, glow, core, casing)
    app.stage.eventMode = 'none'
    app.stage.addChild(this.scene, this.shade, this.scopeScene, this.scopeMask, this.scopeRing,
      this.weapon, this.weather.lens, this.reticle, this.blast, this.damage)
    app.canvas.addEventListener('webglcontextrestored', () => this.invalidate())
    new ResizeObserver(() => this.resize()).observe(viewport)
    this.resize()
  }

  // 两个视角先解除旧图集的引用，再允许资源管理器回收纹理。
  releaseMap() {
    this.releaseEnemies()
    for (const pool of [this.spareBodies, this.spareShields]) {
      for (const sprite of pool) sprite.root.destroy({ children: true })
      pool.length = 0
    }
    this.enemyArt.clear()
    for (const pod of this.pods) for (const view of pod.views) view.destroy()
    for (const pair of this.drums) {
      pair.normal.destroy({ children: true })
      pair.scoped.destroy({ children: true })
    }
    this.pods = []
    this.drums = []
    this.background.texture = this.scopedBackground.texture = Texture.EMPTY
    this.map = undefined
  }

  prepare(game: Game, deploymentRoster?: readonly EnemyKind[]) {
    if (deploymentRoster || this.map !== game.map) {
      this.releaseMap()
      this.map = game.map
      this.pods = game.map === 'lab' ? this.createPods() : []
      this.drums = game.map === 'city' ? this.createDrums() : []
      this.background.texture = this.scopedBackground.texture = Assets.get<Texture>(backgrounds[game.map])
      this.resize()
    } else this.releaseEnemies()
    this.enemyArt.prepare(deploymentRoster ?? game.plan.roster, game.plan.indoor)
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
    this.invalidate()
    this.width = width
    this.height = height
    this.app.renderer.resize(width, height, Math.min(this.lowQuality ? 1 : 2, devicePixelRatio || 1))

    const scale = Math.max(width / this.background.texture.width, height / this.background.texture.height)
    for (const background of [this.background, this.scopedBackground]) {
      background.scale.set(scale)
      const center = this.map === 'forest' ? .56 : this.map === 'city' ? .54 : .5
      background.position.set((width - background.width) * center, (height - background.height) * 0.54)
    }

    this.weather.alignRoom(this.background)
    this.blast.clear().circle(0, 0, this.radius)
      .fill({ color: 0xffae37, alpha: .12 }).stroke({ color: 0xffce70, width: 2 })
    this.backdrop.clear().rect(0, 0, width, height).fill('#3d443b')
    this.shade.clear().rect(0, 0, width, height).fill('#080b08e8')
    this.scopeMask.clear().circle(0, 0, this.scopeRadius).fill('#fff')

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
    const width = farWidth + (laneWidth - farWidth) * progress
    let offset = 0
    let floor = 0
    // 只有实验室需要把侧方位置对齐培养舱，其他地图共用远端收束的道路透视。
    if (this.map === 'lab') {
      const edge = Math.max(0, (Math.abs(lane) - .48) / .52)
      const merge = Math.max(0, Math.min(1, (.58 - progress) / .3))
      const extra = Math.max(0, laneWidth * .65 - width)
      offset = Math.sign(lane) * edge * extra * merge * merge * (3 - 2 * merge)
      floor = .03 * Math.min(1, progress / .17) * Math.min(1, (1 - progress) / .55)
    }
    return {
      x: this.width * .51 + lane * width + offset,
      y: this.height * (.56 + floor) + this.height * .38 * (depth - 1) / (1 / .12 - 1),
      h: this.height * (.055 + .048 * depth + floor * .36),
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

  private drawStreet(game: Game, light: Lighting, motion: boolean) {
    const entrance = game.pendingPods?.path[0]
    for (const { side, views } of this.pods) {
      for (const view of views) {
        view.visible = game.podWarning
        if (!view.visible || !entrance) continue
        const { x, y, h } = this.project({ lane: side * entrance[1], progress: entrance[0] })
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
        view.tint = light.surface
        view.position.set(x, y)
        view.scale.set(h)
        view.zIndex = y
      }
    })
    this.fire.reset()
    this.scopedFire.reset()
    for (const blast of game.blasts) {
      const kind = blast.barrel ? 'barrel' : 'bomber'
      const point = this.project(blast)
      const y = point.y - point.h * (blast.barrel ? .32 : .6)
      const size = Math.min(this.height * .52, point.h * (blast.barrel ? 1.6 : 1.34))
      this.fire.draw(point.x, y, size, blast.age, blast.lane, motion, kind)
      if (this.scopeScene.visible) this.scopedFire.draw(point.x, y, size, blast.age, blast.lane, motion, kind)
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
    // 一次扣扳机只投影一次油桶，九枚弹丸沿用同一份由近到远的列表。
    const drums = game.barrels.filter(b => !b.spent).map(barrel => ({ barrel, ...this.drumPoint(barrel) }))
      .sort((a, b) => b.barrel.progress - a.barrel.progress)
    const trace = (point: Point): Trace => {
      const hit = this.targetAt(game, point, targets, drums)
      const target = hit?.enemy && targets.find(view => view.enemy === hit.enemy)
      const side = target && point.x < target.x ? -1 : 1
      return { ...point, head: false, ...hit, side, size: target?.h ?? 90 }
    }
    if (game.weaponIndex !== shotgunIndex) return [trace(aim)]
    return scatter.map(offset => trace({ x: aim.x + offset.x * this.height, y: aim.y + offset.y * this.height }))
  }

  private targetAt(game: Game, aim: Point, targets: Target[], drums: DrumTarget[]): ShotTarget | undefined {
    const barrel = drums.find(({ x, y, h }) =>
      Math.abs(aim.x - x) < h * drumHalfWidth && aim.y >= y - h && aim.y <= y
    )?.barrel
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
    dt: number; shotInterval: number; armed: boolean; explosion?: Point & { age: number }; zoom: number; shotAge: number; hit: number; head: boolean; time: number; swap: number; motion: boolean
  }) {
    const { zoom, shotAge, hit, head, time, swap, motion } = effects
    if (!this.width || !this.height) return
    const playing = game.phase === 'playing'
    const scopeVisible = playing && zoom > 0
    const recoil = playing && motion ? recoilAt(shotAge, game.weaponIndex) * game.weapon.kick : 0
    this.shade.visible = scopeVisible
    this.scopeScene.visible = scopeVisible
    this.scopeRing.visible = scopeVisible
    // 镜内场景和弹丸落点共用倍率，含开镜过渡与后坐瞬间。
    const scopeZoom = scopeVisible ? 1 + zoom * (game.weapon.scopeZoom * (1 + recoil * .055) - 1) : 1
    if (scopeVisible) {
      // 以瞄准点为中心缩放，让镜中心始终对准同一目标。
      this.shade.alpha = zoom
      this.scopeRing.alpha = zoom
      this.scopeMask.scale.set(.8 + zoom * .2)
      this.scopeRing.scale.set(this.scopeMask.scale.x * this.scopeRadius / 352)
      this.scopeScene.scale.set(scopeZoom)
      this.scopeScene.position.set(aim.x * (1 - scopeZoom), aim.y * (1 - scopeZoom))
      this.scopeMask.position.copyFrom(aim)
      this.scopeRing.position.copyFrom(aim)
    }

    const targets = this.targets(game.enemies)
    const light = lighting(game, motion)
    const lensRadius = scopeVisible ? this.scopeRadius * this.scopeMask.scale.x / scopeZoom : 0
    this.weather.draw(game, light, this.width, this.height, motion, scopeVisible, this.lowQuality)
    if (scopeVisible && light.rain) this.weather.clipRain(aim.x, aim.y, lensRadius)
    this.background.tint = this.scopedBackground.tint = light.background
    this.fence.normal.tint = this.fence.scoped.tint = light.surface
    this.weapons[game.weaponIndex].art.tint = shotAge < .075 && motion ? 0xffebce : light.surface
    this.shots.draw(playing ? effects.dt : 0, motion, this.lowQuality)
    this.drawStreet(game, light, motion)
    this.drawEnemies(game, targets, aim, lensRadius, light, motion)
    this.drawFence(game, targets, motion)
    this.weapon.visible = playing ? zoom < 1 : game.phase === 'ready'
    if (this.weapon.visible) {
      const weaponAim = playing ? aim : { x: this.width * 0.76, y: this.height * 0.61 }
      this.weapon.alpha = 1 - zoom
      this.drawWeapon(game, weaponAim, playing ? shotAge : Infinity, recoil, motion ? time : 0, effects.shotInterval, motion)
      this.weapon.y += (zoom + swap) * this.height * 0.27
    }
    this.reticle.visible = playing
    if (playing) {
      const spread = game.weaponIndex === shotgunIndex && !effects.armed
        ? this.height * scopeZoom : 0
      this.drawReticle(aim, zoom, hit, recoil, head, spread)
    }
    this.blast.visible = playing && effects.armed
    if (this.blast.visible) this.blast.position.copyFrom(aim)
    const flash = effects.explosion
    if (flash && playing) this.fire.draw(flash.x, flash.y, this.radius * 2, flash.age, 1, motion, 'grenade')
    this.damage.visible = game.impact > 0
    this.damage.alpha = game.impact * 1.35
    this.app.render()
    this.renderedFrames++
    this.dirty = false
  }

  // 围栏只在外观变化时重绘，攻击进度条则每帧重绘。
  private drawFence(game: Game, targets: Target[], motion: boolean) {
    this.fence.draw(game, this.width, this.height)
    this.effects.reset()
    for (const hit of game.impacts) {
      if (motion && hit.kind === 'spitter') {
        const { x } = this.project({ lane: hit.lane, progress: 1 })
        this.effects.splash(x, this.height * .89, game.elapsed - hit.time, this.lowQuality)
      }
    }
    const bars = this.warnings.clear()
    for (const { enemy, x, y, h } of targets) {
      if (enemy.death !== null) continue
      if (enemy.kind === 'screamer') {
        this.effects.scream(x, y - h * .86, h, enemy.age, motion)
      }
      if (enemy.hastened) this.effects.haste(x, y, h)
      const ranged = enemy.kind === 'spitter' && enemy.progress >= acidAttack.stop
      if (ranged && !enemy.hit) this.effects.charge(x, y - h * mouthHeight(enemy.attack), h, enemy.attack)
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
      // 只在发射时记录相对偏移，避免喷吐者晃动或死亡带偏弹道。
      let offset = this.launchOffsets.get(drop)
      if (offset === undefined) {
        const source = targets.find(({ enemy }) => enemy.kind === 'spitter' && enemy.lane === drop.lane)
        offset = source && start.h > 0 ? (source.x - start.x) / start.h : 0
        this.launchOffsets.set(drop, offset)
      }
      const originX = start.x + offset * start.h
      const originY = start.y - start.h * enemyTypes.spitter.height * mouthHeight(1)
      this.effects.spit(originX, originY, end.x, this.height * .89, this.height * .16, t, motion, this.lowQuality)
    }
    if (motion && game.openedPods && game.rushUntil > game.elapsed) {
      const age = game.elapsed - (game.rushUntil - pacing.rushDuration)
      const [progress, distance] = game.openedPods[0]
      for (const { side } of this.pods) {
        const lane = side * distance
        const { x, y, h } = this.project({ lane, progress })
        this.effects.shatter(x, y, h, lane, age, this.lowQuality)
      }
    }
  }

  private acquireSprite(enemy: Enemy, layer: Container) {
    const pool = enemy.kind === 'shield' ? this.spareShields : this.spareBodies
    const sprite = pool.pop() ?? this.enemyArt.create(enemy.kind)
    layer.addChild(sprite.root)
    sprite.root.visible = true
    return sprite
  }

  private recycleSprite(sprite: EnemySprite) {
    sprite.root.removeFromParent()
    sprite.root.visible = false
    const pool = sprite.shield ? this.spareShields : this.spareBodies
    // 两个视角共用空闲精灵，超过常用同屏规模的部分直接释放，保留共享纹理。
    if (pool.length < 28) pool.push(sprite)
    else sprite.root.destroy({ children: true })
  }

  private releaseEnemies() {
    for (const view of this.enemyViews.values()) {
      this.recycleSprite(view.normal)
      if (view.scoped) this.recycleSprite(view.scoped)
    }
    this.enemyViews.clear()
  }

  private drawEnemies(game: Game, targets: Target[], aim: Point, radius: number, light: Lighting, motion: boolean) {
    for (const { enemy, x, y, h } of targets) {
      let view = this.enemyViews.get(enemy)
      if (!view) {
        view = { normal: this.acquireSprite(enemy, this.enemies), seen: this.renderedFrames }
        this.enemyViews.set(enemy, view)
      }
      view.seen = this.renderedFrames
      const reaction = this.shots.reactions.get(enemy)
      this.enemyArt.pose(view.normal, enemy, x, y, h, light, motion, reaction)
      view.normal.root.alpha *= game.visibility(enemy)
      // 镜外目标无需第二套姿势。留出倒地、阴影及受击位移的余量。
      const inScope = radius > 0 && Math.abs(x - aim.x) <= radius + h * 1.5 &&
        y + h * .4 >= aim.y - radius && y - h * 1.3 <= aim.y + radius
      if (inScope) {
        const copy = view.scoped ??= this.acquireSprite(enemy, this.scopedEnemies)
        copy.root.visible = true
        this.enemyArt.pose(copy, enemy, x, y, h, light, motion, reaction)
        copy.root.alpha = view.normal.root.alpha
      } else if (view.scoped) view.scoped.root.visible = false
    }
    for (const [enemy, view] of this.enemyViews) {
      if (view.seen === this.renderedFrames) continue
      this.recycleSprite(view.normal)
      if (view.scoped) this.recycleSprite(view.scoped)
      this.enemyViews.delete(enemy)
    }
  }

  // 武器会轻微跟随瞄准点，静止时晃动，开枪时后坐，换弹时下沉。
  private drawWeapon(game: Game, aim: Point, shotAge: number, recoil: number, time: number, interval: number, motion: boolean) {
    const reloadProgress = game.reloading > 0 ? 1 - game.reloading / game.weapon.reload : 0
    const shotgun = game.weaponIndex === shotgunIndex
    const { dip, seat } = reloadMotion(motion ? reloadProgress : 0, shotgun)
    const slide = motion && shotgun ? pumpPosition(shotAge / interval) : 0
    this.weapons[shotgunIndex].forearm!.position.set(slide * 60, slide * 23)
    const settle = motion && shotAge < .46 ? Math.sin(shotAge * 28) * Math.exp(-9 * shotAge) * game.weapon.kick : 0
    const scale = Math.min(this.width / 510, this.height / 425, 2.2)
    const x = this.width - 145 * scale + (aim.x - this.width * 0.5) * 0.045
      + Math.sin(time * 1.12) * 1.5 + (recoil * 11 + dip * 28 - slide * 7) * scale
    // 竖屏按枪身比例限制下沉距离，避免枪身被触屏按钮完全遮住。
    const y = this.height + Math.min(this.height * .10, 43 * scale) + (aim.y - this.height * 0.5) * 0.08
      + Math.sin(time * 2.3) * 2 - (recoil * 12 - dip * 40 + seat * 8 - slide * 6) * scale
    this.weapon.position.set(x, y)
    this.weapon.scale.set(scale * (1 + recoil * .036))
    this.weapon.rotation = (aim.x - this.width * 0.5) / this.width * 0.16
      + recoil * .073 + settle * .028 - dip * .19 + seat * .045 - slide * .045
    this.weapons.forEach(({ art }, index) => { art.visible = index === game.weaponIndex })

    const { muzzle } = this.weapons[game.weaponIndex]
    const { core, glow, smoke, casing } = this.muzzleFlash
    // 同一发子弹的变化值保持固定，也不消耗玩法使用的随机数。
    const variation = Math.sin(game.waveStats.shots * 73.9)
    const ejection = shotAge - (shotgun ? pump.eject * interval : .014)
    core.visible = glow.visible = shotAge < .075
    smoke.visible = shotAge < .44
    casing.visible = motion && ejection >= 0 && ejection < .32
    if (core.visible) {
      const size = (shotgun ? 105 : 73) + variation * 10 + recoil * 9
      core.position.copyFrom(muzzle)
      core.rotation = -1.19 + variation * .14
      core.scale.set((variation > 0 ? 1 : -1) * size / 360, size / 322)
      core.alpha = 1 - (shotAge / .075) ** 2
      glow.position.copyFrom(muzzle)
      glow.scale.set(size / 72)
      glow.alpha = core.alpha * .64
    }
    if (smoke.visible) {
      smoke.position.set(muzzle.x - 52 * shotAge, muzzle.y - 45 * shotAge)
      smoke.rotation = -.65 + shotAge + variation * .2
      smoke.scale.set(.115 + shotAge * .39)
      smoke.alpha = .39 * (1 - shotAge / .44)
    }
    if (casing.visible) {
      casing.texture = shotgun ? this.muzzleFlash.shell : this.muzzleFlash.brass
      casing.scale.set(shotgun ? .105 : .073)
      casing.position.set(-15 + ejection * 470, -102 - ejection * 340 + ejection ** 2 * 850)
      casing.rotation = ejection * 23 + variation
      casing.alpha = Math.min(1, (.32 - ejection) * 9)
    }
  }

  private reticleShape?: { style: string; zoom: number; radius: number; spread: number }

  // 按所选样式绘制准星，开镜时加刻度，命中时加叉形标记。
  private drawReticle(aim: Point, zoom: number, hit: number, recoil: number, head: boolean, spread: number) {
    const graphic = this.reticle
    graphic.position.copyFrom(aim)
    // 位移只更新变换。命中和后坐期间逐帧重绘，结束后重新缓存静态形状。
    const shape = this.reticleShape
    if (hit > 0 || recoil > 0) this.reticleShape = undefined
    else if (shape && shape.style === this.crosshair && shape.zoom === zoom &&
      shape.radius === this.scopeRadius && shape.spread === spread) return
    else this.reticleShape = { style: this.crosshair, zoom, radius: this.scopeRadius, spread }

    const gap = 5 + recoil * (10 - zoom * 8)
    const reach = gap + 9 + zoom * (this.scopeRadius * 0.72 - gap - 9)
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
    if (spread) {
      for (let i = 1; i < scatter.length; i++) {
        const offset = scatter[i]
        graphic.circle(offset.x * spread, offset.y * spread, 1.6)
          .fill({ color: 0xffdb92, alpha: .86 }).stroke({ color: 0x1b140e, width: .8 })
      }
    }
  }
}
