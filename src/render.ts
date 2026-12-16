import { Application, Assets, Container, GraphicsContext, FillGradient, Graphics, Sprite, type Texture } from 'pixi.js'
import quarryUrl from '../assets/quarry.webp'
import { enemyTypes, type Enemy, type Game } from './game'
import { EnemyArt, type EnemySprite } from './enemy-art'
import { loadWeapons, createMuzzleFlash } from './weapon-art'

export interface Point { x: number; y: number }
interface Target { enemy: Enemy; x: number; y: number; h: number }

interface EnemyView {
  normal: EnemySprite
  scoped: EnemySprite
}

export class Renderer {
  private readonly scene = new Container()
  private readonly scopeScene = new Container()
  private readonly backdrop = new Graphics()
  private readonly shade = new Graphics()
  private readonly scopeMask = new Graphics()
  private readonly scopeRing = new Graphics()
  private readonly enemies = new Container({ sortableChildren: true })
  private readonly scopedEnemies = new Container({ sortableChildren: true })
  private readonly enemyViews = new Map<number, EnemyView>()
  private readonly fence = new GraphicsContext()
  private readonly warnings = new GraphicsContext()
  private fenceState = ''
  private readonly weapon = new Container()
  private readonly muzzleFlash = createMuzzleFlash()
  private readonly reticle = new Graphics()
  private readonly damage = new Graphics()
  private damageGradient?: FillGradient
  private readonly background: Sprite
  private readonly scopedBackground: Sprite
  private width = 0
  private height = 0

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
    const [texture, enemyArt, weapons] = await Promise.all([
      Assets.load<Texture>(quarryUrl),
      EnemyArt.load(),
      loadWeapons(),
    ])
    return new Renderer(app, viewport, texture, enemyArt, weapons)
  }

  private constructor(
    private readonly app: Application,
    private readonly viewport: HTMLElement,
    texture: Texture,
    private readonly enemyArt: EnemyArt,
    private readonly weapons: Awaited<ReturnType<typeof loadWeapons>>,
  ) {
    this.background = new Sprite(texture)
    this.scopedBackground = new Sprite(texture)
    this.scene.addChild(this.background, this.enemies, new Graphics(this.fence), new Graphics(this.warnings))
    this.scopeScene.addChild(this.backdrop, this.scopedBackground, this.scopedEnemies,
      new Graphics(this.fence), new Graphics(this.warnings))
    this.scopeScene.mask = this.scopeMask
    const { core, smoke, casing } = this.muzzleFlash
    this.weapon.addChild(...this.weapons.map(weapon => weapon.art), smoke, core, casing)
    app.stage.eventMode = 'none'
    app.stage.addChild(this.scene, this.shade, this.scopeScene, this.scopeMask, this.scopeRing,
      this.weapon, this.reticle, this.damage)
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
    this.app.renderer.resize(width, height, Math.min(2, devicePixelRatio || 1))

    const scale = Math.max(width / this.background.texture.width, height / this.background.texture.height)
    for (const background of [this.background, this.scopedBackground]) {
      background.scale.set(scale)
      background.position.set((width - background.width) / 2, (height - background.height) * 0.54)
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

  private targets(enemies: Enemy[]): Target[] {
    return enemies.map(enemy => {
      const depth = 1 / (1 - enemy.progress * 0.88)
      const h = this.height * (0.055 + 0.048 * depth) * enemyTypes[enemy.kind].height
      const laneWidth = Math.min(this.width * 0.36, this.height * 0.68)
      const x = this.width * 0.51 + laneWidth * enemy.lane * (0.23 + enemy.progress * 0.77)
        + Math.sin(enemy.age * 1.8 + enemy.id) * h * 0.11 * Math.min(1, (1 - enemy.progress) * 6)
      const y = this.height * 0.56 + this.height * 0.38 * (depth - 1) / (1 / 0.12 - 1)
      return { enemy, x, y, h }
    }).sort((a, b) => a.y - b.y)
  }

  targetAt(enemies: Enemy[], aim: Point) {
    for (const target of this.targets(enemies).reverse()) {
      const { enemy, x, y, h } = target
      if (enemy.death !== null) continue
      const relativeY = (y - aim.y) / h
      const width = enemy.kind === 'heavy' || enemy.kind === 'boss' ? 1.2 : 1
      const dx = Math.abs(aim.x - x) / (h * width)
      if (relativeY >= 0.83 && relativeY <= 1.02 && dx < 0.095) return { enemy, head: true }
      if (relativeY >= 0 && relativeY < 0.85 && dx < (relativeY < 0.38 ? 0.14 : 0.205)) {
        return { enemy, head: false }
      }
    }
  }

  draw(game: Game, aim: Point, effects: {
    zoom: number; shotAge: number; hit: number; head: boolean; time: number; swap: number; motion: boolean
  }) {
    const { zoom, shotAge, hit, head, time, swap, motion } = effects
    if (!this.width || !this.height) return
    const playing = game.phase === 'playing'
    const scopeVisible = playing && zoom > 0
    const recoil = playing && motion && shotAge < 0.35
      ? (1 - Math.exp(-190 * (shotAge + 0.008))) * Math.exp(-17 * shotAge) * game.weapon.kick
      : 0
    this.shade.visible = scopeVisible
    this.scopeScene.visible = scopeVisible
    this.scopeRing.visible = scopeVisible
    if (scopeVisible) {
      // Scaling around the aim point keeps the center of the scope on the same target.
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
    this.drawEnemies(targets)
    this.drawFence(game, targets)
    this.weapon.visible = playing ? zoom < 1 : game.phase === 'ready'
    if (this.weapon.visible) {
      const weaponAim = playing ? aim : { x: this.width * 0.76, y: this.height * 0.61 }
      this.weapon.alpha = 1 - zoom
      this.drawWeapon(game, weaponAim, playing ? shotAge : Infinity, recoil, motion ? time : 0)
      this.weapon.y += (zoom + swap) * this.height * 0.27
    }
    this.reticle.visible = playing
    if (playing) this.drawReticle(aim, zoom, hit, recoil, head)
    this.damage.visible = game.impact > 0
    this.damage.alpha = game.impact * 1.35
    this.app.render()
  }

  private drawFence(game: Game, targets: Target[]) {
    const { armor, obstacle } = game.levels
    const state = [armor, obstacle, Math.ceil(game.health / 25)].join('-')
    if (state !== this.fenceState) {
      this.fenceState = state
      const g = this.fence.clear()
      const w = this.width
      const y = this.height * 0.89
      const rail = armor ? '#484d48' : '#4a3829'
      const trim = armor ? '#949888' : '#8e7553'
      const count = Math.max(4, Math.round(w / 135))
      const span = w / count
      // Separate planks keep the damage visible even when the HUD is out of sight.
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
      if (enemy.death !== null || enemy.progress < 1) continue
      const top = y - h - 14
      const width = Math.min(64, this.width * 0.1)
      bars.rect(x - width / 2 - 2, top - 2, width + 4, 8).fill('#17140f')
        .rect(x - width / 2, top, width * enemy.attack, 4).fill(enemy.attack > 0.7 ? '#ff6042' : '#ffc16b')
    }
  }

  private drawEnemies(targets: Target[]) {
    const active = new Set<number>()
    for (const [index, target] of targets.entries()) {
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
      this.enemyArt.pose(view.normal, enemy, x, y, h, index)
      this.enemyArt.pose(view.scoped, enemy, x, y, h, index)
    }
    for (const [id, view] of this.enemyViews) {
      if (active.has(id)) continue
      view.scoped.root.destroy({ children: true })
      view.normal.root.destroy({ children: true })
      this.enemyViews.delete(id)
    }
  }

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
      casing.position.set(16 + shotAge * 410, -90 - shotAge * 177 + shotAge ** 2 * 620)
      casing.rotation = shotAge * 23
      casing.alpha = 1 - shotAge / 0.28
    }
  }

  private drawReticle(aim: Point, zoom: number, hit: number, recoil: number, head: boolean) {
    const gap = 5 + recoil * (10 - zoom * 8)
    const reach = gap + 9 + zoom * (this.scopeRadius * 0.72 - gap - 9)
    const graphic = this.reticle
    graphic.position.copyFrom(aim)
    graphic.clear()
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
