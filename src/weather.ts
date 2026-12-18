import { Container, Graphics, GraphicsContext, Sprite, Texture } from 'pixi.js'
import type { Game } from './game'

// 主画面和瞄准镜共用同一份图形和柔光纹理。
function softLight() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, '#ffffff')
  gradient.addColorStop(0.42, '#ffffff70')
  gradient.addColorStop(1, '#ffffff00')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  return Texture.from(canvas)
}

export const softLightTexture = softLight()
// 各波次的背景色调，从黄昏到雷暴。
const skyTint = [0xffefdc, 0xffba92, 0x9ca7bb, 0x6782aa, 0x606d95]

function glow(parent: Container) {
  const sprite = new Sprite(softLightTexture)
  sprite.anchor.set(0.5)
  parent.addChild(sprite)
  return sprite
}

function place(sprite: Sprite, x: number, y: number, w: number, h: number, tint: number, alpha: number) {
  sprite.position.set(x, y)
  sprite.scale.set(w / 128, h / 128)
  sprite.tint = tint
  sprite.alpha = alpha
}

export class Weather {
  particleCount = 0
  private readonly particles = new GraphicsContext()
  private lastFrame = ''
  private readonly sky = new GraphicsContext()
  private readonly lights = new GraphicsContext()

  private view() {
    const back = new Container()
    const front = new Container()
    back.addChild(new Graphics(this.sky))
    const beam = Array.from({ length: 7 }, () => glow(back))
    const haze = Array.from({ length: 16 }, () => glow(back))
    front.addChild(new Graphics(this.particles))
    const beacons = [glow(front), glow(front)]
    front.addChild(new Graphics(this.lights))
    return { back, front, haze, beacons, beam }
  }

  readonly normal = this.view()
  readonly scoped = this.view()

  draw(game: Game, w: number, h: number, motion: boolean, scoped: boolean, lowQuality: boolean) {
    const wave = game.plan.weather
    const time = motion ? game.elapsed : 0
    // 暂停、时停或显示静态菜单时，不重建图形。
    const alert = game.podWarning || game.rushUntil > game.elapsed
    const tint = game.map === 'hospital' ? game.blackout ? 0x384657 : 0xe0fcff
      : game.map === 'lab' ? alert ? 0xff9690 : 0xd7f6ff : skyTint[wave]
    const frame = `${tint}/${alert}/${game.map}/${game.light > 0}/${wave}/${time}/${w}/${h}/${motion}/${scoped}/${lowQuality}`
    if (frame === this.lastFrame) return tint
    this.lastFrame = frame
    const sky = this.sky.clear()
    const air = this.particles.clear()
    const lamps = this.lights.clear()
    const rain = !game.plan.indoor && wave >= 3
    const storm = !game.plan.indoor && wave === 4
    // 闪电每 9 秒一次，在第 4 秒最亮。audio.ts 随后播放雷声。
    const flash = storm ? Math.max(0, 1 - Math.abs(time % 9 - 4) / 0.34) : 0
    if (!game.plan.indoor && wave >= 2) sky.rect(0, 0, w, h).fill({ color: 0x122645, alpha: rain ? 0.23 : 0.12 })
    if (flash) {
      sky.rect(0, 0, w, h).fill({ color: 0xc4ddff, alpha: flash * 0.24 })
      const x = w * (Math.floor(time / 9) % 2 ? 0.38 : 0.63)
      sky.moveTo(x, 0).lineTo(x - 0.04 * h, 0.08 * h).lineTo(x - 0.02 * h, 0.07 * h)
        .lineTo(x - 0.09 * h, 0.18 * h).moveTo(x - 0.04 * h, 0.08 * h).lineTo(x - 0.08 * h, 0.11 * h)
        .stroke({ color: 0xeaf5ff, alpha: flash * 0.82, width: 1.4 })
    }

    // haze[0] 是日月光晕，haze[1] 是地面薄雾，2-8 是烟囱的烟，其余是飘动的雾。
    for (const view of scoped ? [this.normal, this.scoped] : [this.normal]) {
      if (game.plan.indoor) {
        for (const sprite of [...view.haze, ...view.beam]) sprite.visible = false
        const red = game.map === 'lab' || game.blackout
        const pulse = motion ? Math.sin(time * (alert ? 5 : 2)) * .12 : 0
        for (const [i, lamp] of view.beacons.entries()) {
          place(lamp, w * (i ? .83 : .17), h * .19, w * .68, h * .65,
            red ? 0xff2814 : 0xb6ffff, (red ? alert ? .72 : .4 : .16) + pulse)
        }
        const overhead = view.haze[0]
        overhead.visible = true
        place(overhead, w * .5, h * .13, w * .86, h * .64, 0xbafaff, game.blackout ? 0 : game.light ? .52 : .19)
        continue
      }
      for (const sprite of view.haze) sprite.visible = true
      view.beam.forEach((sprite, i) => {
        sprite.visible = game.map === 'forest' && game.light > 0
        if (sprite.visible) place(sprite, w * .51, h * (.52 + i * .07),
          w * (.98 - i * .12), h * .32, 0xffe8a8, .18 - i * .012)
      })
      const sunset = wave < 2
      place(view.haze[0], w * 0.58, h * 0.14, w * 0.78, h * 0.56,
        sunset ? 0xff993e : 0x7c9fc7, sunset ? 0.16 + wave * 0.18 : 0.11)
      // 用一层地面薄雾衬出远处的轮廓，但不遮住敌人。
      place(view.haze[1], w * 0.5, h * 0.54, w * 0.84, h * 0.26, 0xd6e3db, rain ? 0.41 : 0.15)
      if (game.map === 'forest') {
        place(view.haze[1], w * .5, h * .52, w * 1.45, h * .51,
          game.light ? 0xffefb6 : 0xd4ebed, game.light ? .35 : .86)
      }
      for (let i = 2; i < view.haze.length; i++) {
        const p = (i * 0.618 + time * 0.041) % 1
        const smoke = i < 9 && game.map !== 'forest'
        const x = smoke ? 0.74 - p * 0.16 : (i * 0.73 + time * 0.016) % 1.4 - 0.2
        const y = smoke ? 0.38 - p * 0.3 : 0.46 + Math.sin(i * 4 + time * 0.3) * 0.065
        const size = smoke ? h * (0.1 + p * 0.26) : w * 0.54
        place(view.haze[i], w * x, h * y, size, smoke ? size : h * 0.18,
          smoke ? 0x24272a : 0xd1e2da, smoke ? Math.sin(p * Math.PI) * 0.31 : wave === 2 ? 0.32 : 0.07)
      }
      for (const [i, lamp] of view.beacons.entries()) {
        const x = i ? w - 15 : 15
        const intensity = storm ? 0.53 + 0.32 * Math.sin(time * 3.8) : 0.33
        place(lamp, x, h * 0.88, 130, 105, storm ? 0xff3311 : 0xffb44c, rain ? intensity : 0)
        if (rain && view === this.normal) {
          lamps.roundRect(x - 6, h * 0.89 - 15, 12, 15, 3).fill('#21252a')
            .roundRect(x - 4, h * 0.89 - 13, 8, 9, 2).fill(storm ? '#ff4b29' : '#ffca76')
        }
      }
    }

    const count = Math.floor(Math.min(w, 1280) * (lowQuality ? 0.4 : 1) / (storm ? 5 : rain ? 9 : 27))
    this.particleCount = count
    // 位置直接由序号和时间算出，不必保存每个粒子的状态。
    for (let i = 0; i < count; i++) {
      const speed = 0.6 + (i * 0.327 % 1)
      const v = (i * 0.75488 + time * speed * (rain ? 1.32 : 0.037)) % 1
      const x = ((i * 0.61803 + 1 + (rain ? -0.13 * v : time * 0.023)) % 1) * w
      const y = (rain ? v : 0.82 - v * 0.58) * h
      if (rain) air.moveTo(x, y).lineTo(x - 3 * speed, y + 11 * speed)
      else air.circle(x, y, speed)
    }
    if (rain) air.stroke({ color: 0xc5ddf3, alpha: storm ? 0.28 : 0.21, width: 0.85 })
    else air.fill({ color: 0xffdea2, alpha: 0.32 })

    // 围栏最近受到攻击时飞溅的碎屑。
    for (const hit of game.impacts) {
      if (hit.kind === 'spitter') continue
      if (!motion) break
      this.particleCount += 12
      const t = game.elapsed - hit.time
      const x = w * 0.51 + hit.lane * Math.min(w * 0.36, h * 0.68)
      for (let i = 0; i < 12; i++) {
        const dx = Math.cos(i * 2.4) * (75 + i * 13)
        const px = x + dx * t
        const py = h * 0.89 - (110 + i * 18) * t + 560 * t * t
        const a = i + t * 15
        air.moveTo(px, py).lineTo(px + 7 * Math.cos(a), py + 7 * Math.sin(a))
          .stroke({ color: game.levels.armor ? 0xffcc76 : 0xcda06c, width: 2 + i % 3, alpha: 1 - t / 0.56 })
      }
    }
    return tint
  }
}
