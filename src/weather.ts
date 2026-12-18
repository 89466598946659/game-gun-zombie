import { Container, Graphics, GraphicsContext, Sprite, Texture } from 'pixi.js'
import { cone, droplet, mist, strikes } from './atmosphere'
import type { Lighting } from './lighting'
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
function glow(parent: Container, texture = softLightTexture) {
  const sprite = new Sprite(texture)
  sprite.anchor.set(0.5)
  parent.addChild(sprite)
  return sprite
}

function place(sprite: Sprite, x: number, y: number, w: number, h: number, tint: number, alpha: number) {
  sprite.position.set(x, y)
  sprite.setSize(w, h)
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
    const bolt = glow(back, strikes[0])
    const beam = glow(back, cone)
    const road = glow(back)
    const haze = Array.from({ length: 12 }, (_, i) => glow(back, i > 6 ? mist : softLightTexture))
    const veil = glow(front, mist)
    const beacons = [glow(front), glow(front)]
    const reflections = [glow(back), glow(back)]
    front.addChild(new Graphics(this.particles), new Graphics(this.lights))
    return { back, front, haze, beam, road, bolt, veil, beacons, reflections }
  }

  readonly lens = new Container()
  private readonly drops = Array.from({ length: 8 }, () => glow(this.lens, droplet))
  readonly normal = this.view()
  readonly scoped = this.view()

  private illuminate(view: Weather['normal'], game: Game, light: Lighting, w: number, h: number, low: boolean) {
    const { time, wave, storm, rain, flash, outage, lab, alert, search, warning } = light
    const forest = game.map === 'forest'
    const indoor = game.plan.indoor
    const { beam, road, haze, bolt, veil } = view
    bolt.visible = flash > 0
    if (bolt.visible) {
      const index = Math.floor(time / 9)
      bolt.texture = strikes[index % strikes.length]
      place(bolt, w * (index % 2 ? .36 : .64), h * .14, h * .29, h * .34, 0xffffff, flash)
    }
    for (const [i, lamp] of view.beacons.entries()) {
      const reflection = view.reflections[i]
      const red = lab || outage || storm
      const tint = red ? 0xff3c21 : indoor ? 0xa6edff : 0xffbe6d
      if (indoor) {
        const strength = red ? warning : .15
        const x = w * (i ? .82 : .18)
        place(lamp, x, h * .21, w * .51, h * .56, tint, strength * .82)
        // TODO: 目前按地面透视估算警灯倒影，补充室内地面遮罩后避开设备和墙面。
        place(reflection, x, h * .74, w * .26, h * .49, tint, strength * .48)
      } else {
        const x = i ? w - 15 : 15
        const strength = storm ? .53 + .25 * Math.sin(time * 3.8) : .33
        place(lamp, x, h * .88, 130, 105, tint, rain ? strength : 0)
        place(reflection, x, h * .84, 60, 120, tint, rain ? strength * .32 : 0)
        if (rain && view === this.normal) {
          this.lights.roundRect(x - 6, h * .89 - 15, 12, 15, 3).fill('#21252a')
            .roundRect(x - 4, h * .89 - 13, 8, 9, 2).fill(tint)
        }
      }
    }
    beam.visible = search
    road.visible = search || indoor
    veil.visible = forest
    for (let i = 1; i < haze.length; i++) haze[i].visible = !indoor && (!low || i < 4 || i === 8)
    if (indoor) {
      const warm = light.hospital && game.light > 0
      const tint = warm ? 0xffdb96 : 0xbafaff
      const strength = outage ? 0 : warm ? .55 : alert ? .07 : .22
      place(haze[0], w * .5, h * .1, w * .85, h * .6, tint, strength)
      place(road, w * .5, h * .68, w * .48, h * .39, tint, strength * .5)
      return
    }
    if (search) {
      place(beam, w * .51, h * .665, Math.min(w * 1.46, h * 1.7), h * .53, 0xffedb8, .47)
      place(road, w * .51, h * .69, w * .88, h * .29, 0xffedb8, .41)
    }
    const sunset = wave < 2
    place(haze[0], w * .58, h * .14, w * .78, h * .56,
      sunset ? 0xff993e : 0x7c9fc7, sunset ? .16 + wave * .18 : .11)
    if (forest) {
      place(haze[1], w * .5, h * .52, w * 1.45, h * .51, search ? 0xffefb6 : 0xd4ebed, search ? .21 : .76)
      place(veil, w * (.5 + .11 * Math.sin(time * .22)), h * .534, w * 1.56, h * .19, 0xd3e7e4, search ? .05 : .33)
    } else {
      place(haze[1], w * .5, h * .54, w * .84, h * .26, 0xd6e3db, rain ? .41 : .15)
    }
    for (let i = 2; i < haze.length; i++) {
      if (!haze[i].visible) continue
      const p = (i * .618 + time * .041) % 1
      const smoke = i < 7 && !forest
      const x = smoke ? .74 - p * .16 : (i * .73 + time * .016) % 1.6 - .3
      const y = smoke ? .38 - p * .3 : .47 + Math.sin(i * 4 + time * .3) * .065
      const size = smoke ? h * (.1 + p * .26) : w * .81
      const alpha = smoke ? Math.sin(p * Math.PI) * .31 : search ? .045 : forest || wave === 2 ? .23 : .075
      place(haze[i], w * x, h * y, size, smoke ? size : h * .22, smoke ? 0x24272a : 0xd1e2da, alpha)
    }
  }

  draw(game: Game, light: Lighting, w: number, h: number, motion: boolean, scoped: boolean, lowQuality: boolean) {
    const { time, wave, rain, storm, flash } = light
    const frame = `${light.background}/${game.map}/${light.search}/${wave}/${time}/${w}/${h}/${motion}/${scoped}/${lowQuality}`
    if (frame === this.lastFrame) return
    this.lastFrame = frame
    const sky = this.sky.clear()
    const air = this.particles.clear()
    this.lights.clear()
    if (!game.plan.indoor && wave >= 2) sky.rect(0, 0, w, h).fill({ color: 0x122645, alpha: rain ? .23 : .12 })
    if (flash) sky.rect(0, 0, w, h).fill({ color: 0xc4ddff, alpha: flash * .3 })
    this.illuminate(this.normal, game, light, w, h, lowQuality)
    if (scoped) this.illuminate(this.scoped, game, light, w, h, lowQuality)

    const count = Math.floor(Math.min(w, 1280) * (lowQuality ? .4 : 1) / (storm ? 5 : rain ? 9 : 27))
    this.particleCount = count
    this.lens.visible = rain && motion && !lowQuality && !scoped
    if (this.lens.visible) {
      for (const [i, drop] of this.drops.entries()) {
        const phase = time * .16 + i * .618
        const age = phase % 1
        const edge = .03 + (i * .093 + Math.floor(phase) * .057) % .13
        const size = 9 + i * 1.2
        place(drop, w * (i % 2 ? edge : 1 - edge), h * (.09 + i * .091 + age ** 3 * .09),
          size, size * 1.55, 0xffffff, .46 * Math.sin(age * Math.PI))
      }
      this.particleCount += this.drops.length
    }
    // 分两层一次描边，近处的雨丝更长，飞尘大小和漂移速度随景深变化。
    for (let layer = 0; layer < 2; layer++) {
      for (let i = layer; i < count; i += 2) {
        const speed = .54 + (i * .327 % .63) + .32 * layer
        const v = (i * .75488 + time * speed * (rain ? 1.06 : .037)) % 1
        const x = ((i * .61803 + 1 + (rain ? -.13 * v : time * .023 + .023 * Math.sin(i + time))) % 1) * w
        const y = (rain ? v : .82 - v * .58) * h
        if (rain) air.moveTo(x, y).lineTo(x - 3 * speed, y + (8 + layer * 6) * speed)
        else air.circle(x, y, speed * .95)
      }
      if (rain) air.stroke({ color: 0xc5ddf3, alpha: (storm ? .19 : .14) + layer * .1, width: .58 + .38 * layer })
      else air.fill({ color: game.plan.indoor ? 0xd1e8e8 : 0xffdea2, alpha: .16 + layer * .14 })
    }
    if (motion && rain && !lowQuality) {
      const splashes = Math.floor(count / 8)
      for (let i = 0; i < splashes; i++) {
        const phase = time * 2.2 + i * .618
        const age = phase % 1
        const x = (i * .381 + Math.floor(phase) * .773) % 1 * w
        const y = h * (.59 + .3 * ((i * .781 + Math.floor(phase) * .39) % 1))
        const r = 1 + age * 7
        air.ellipse(x, y, r, .23 * r).stroke({width: .9, color: 0xc8e7ff, alpha: .38 * (1 - age)})
      }
      this.particleCount += splashes
    }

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
  }
}
