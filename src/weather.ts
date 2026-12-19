import { Container, Graphics, GraphicsContext, Sprite, Texture } from 'pixi.js'
import { cone, droplet, mist, reflections as floors, strikes } from './atmosphere'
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
  private skyState = ''
  private lampState = ''
  // 雨丝只改变位置，按视口需要创建。最大 1280 / 5 = 256 条，两个视角共用白纹理。
  private readonly streaks: { normal: Sprite; scoped?: Sprite; speed: number }[] = []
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
    const rainLayer = front.addChild(new Container())
    front.addChild(new Graphics(this.particles), new Graphics(this.lights))
    return { back, front, rainLayer, haze, beam, road, bolt, veil, beacons, reflections }
  }

  readonly lens = new Container()
  private readonly drops = Array.from({ length: 8 }, () => glow(this.lens, droplet))
  readonly normal = this.view()
  readonly scoped = this.view()

  // 与背景共用裁切坐标，横竖屏下都让灯影落在地面。
  private room = { x: 0, y: 0, width: 0, height: 0 }

  alignRoom(background: Sprite) {
    const { x, y, width, height } = background
    this.room = { x, y, width, height }
    this.lastFrame = ''
  }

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
        const room = this.room
        const x = room.x + room.width * (i ? .82 : .18)
        place(lamp, x, room.y + room.height * .21, room.width * .51, room.height * .56, tint, strength * .82)
        reflection.texture = lab ? floors.lab : floors.hospital
        place(reflection, room.x + room.width * (i ? .75 : .25), room.y + room.height * .75,
          room.width * .5, room.height * .42, tint, strength * .63)
        reflection.scale.x = (i ? -1 : 1) * Math.abs(reflection.scale.x)
      } else {
        reflection.texture = softLightTexture
        reflection.scale.x = Math.abs(reflection.scale.x)
        const x = i ? w - 15 : 15
        const strength = storm ? .53 + .25 * Math.sin(time * 3.8) : .33
        place(lamp, x, h * .88, 130, 105, tint, rain ? strength : 0)
        place(reflection, x, h * .84, 60, 120, tint, rain ? strength * .32 : 0)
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

  // 时停时天气不推进，镜头仍可移动，单独更新镜内可见雨丝。
  clipRain(x: number, y: number, radius: number) {
    for (const streak of this.streaks) {
      const { normal } = streak
      const visible = normal.visible && Math.abs(normal.x - x) <= radius + 6 &&
        normal.y <= y + radius && normal.y >= y - radius - 22
      if (visible) {
        if (!streak.scoped) {
          const copy = streak.scoped = this.scoped.rainLayer.addChild(new Sprite(Texture.WHITE))
          copy.anchor.x = .5
          copy.rotation = normal.rotation
          copy.scale.copyFrom(normal.scale)
          copy.tint = normal.tint
        }
        const copy = streak.scoped
        copy.position.copyFrom(normal)
        copy.alpha = normal.alpha
        copy.visible = true
      } else if (streak.scoped) streak.scoped.visible = false
    }
  }

  private rainStreaks(count: number, time: number, w: number, h: number, storm: boolean) {
    for (let i = 0; i < Math.max(count, this.streaks.length); i++) {
      const layer = i % 2
      let streak = this.streaks[i]
      if (!streak) {
        const speed = .54 + i * .327 % .63 + .32 * layer
        const normal = this.normal.rainLayer.addChild(new Sprite(Texture.WHITE))
        const length = 8 + layer * 6
        normal.anchor.x = .5
        normal.rotation = Math.atan2(3, length)
        normal.setSize(.58 + .38 * layer, Math.hypot(3, length) * speed)
        normal.tint = 0xc5ddf3
        streak = { normal, speed }
        this.streaks.push(streak)
      }
      streak.normal.visible = i < count
      if (i >= count) continue
      const v = (i * .75488 + time * streak.speed * 1.06) % 1
      const x = (i * .61803 + 1 - .13 * v) % 1 * w
      streak.normal.position.set(x, v * h)
      streak.normal.alpha = (storm ? .19 : .14) + layer * .1
    }
  }

  draw(game: Game, light: Lighting, w: number, h: number, motion: boolean, scoped: boolean, lowQuality: boolean) {
    const { time, wave, rain, storm, flash } = light
    const frame = `${light.background}/${game.map}/${light.search}/${wave}/${time}/${w}/${h}/${motion}/${scoped}/${lowQuality}`
    if (frame === this.lastFrame) return
    this.lastFrame = frame
    const air = this.particles.clear()
    const skyState = `${game.plan.indoor}/${wave}/${flash}/${w}/${h}`
    if (skyState !== this.skyState) {
      this.skyState = skyState
      const sky = this.sky.clear()
      if (!game.plan.indoor && wave >= 2) sky.rect(0, 0, w, h).fill({ color: 0x122645, alpha: rain ? .23 : .12 })
      if (flash) sky.rect(0, 0, w, h).fill({ color: 0xc4ddff, alpha: flash * .3 })
    }
    const lampState = `${rain}/${storm}/${w}/${h}`
    if (lampState !== this.lampState) {
      this.lampState = lampState
      this.lights.clear()
      if (rain) for (const x of [15, w - 15]) {
        this.lights.roundRect(x - 6, h * .89 - 15, 12, 15, 3).fill('#21252a')
          .roundRect(x - 4, h * .89 - 13, 8, 9, 2).fill(storm ? 0xff3c21 : 0xffbe6d)
      }
    }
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
    this.normal.rainLayer.visible = this.scoped.rainLayer.visible = rain
    if (rain) this.rainStreaks(count, time, w, h, storm)
    else {
      for (let layer = 0; layer < 2; layer++) {
        for (let i = layer; i < count; i += 2) {
          const speed = .54 + i * .327 % .63 + .32 * layer
          const v = (i * .75488 + time * speed * .037) % 1
          const x = (i * .61803 + 1 + time * .023 + .023 * Math.sin(i + time)) % 1 * w
          air.circle(x, (.82 - v * .58) * h, speed * .95)
        }
        air.fill({ color: game.plan.indoor ? 0xd1e8e8 : 0xffdea2, alpha: .16 + layer * .14 })
      }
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
      const pieces = lowQuality ? 6 : 12
      this.particleCount += pieces
      const t = game.elapsed - hit.time
      const fade = Math.max(0, 1 - t / .55)
      const x = w * .51 + hit.lane * Math.min(w * .36, h * .68)
      for (let i = 0; i < pieces; i++) {
        const seed = i * 2.4 + hit.time * 7
        const vx = Math.cos(seed) * (105 + i * 13)
        const vy = -100 - i * 53 % 220
        const px = x + vx * t
        const py = h * .89 + vy * t + 560 * t * t
        if (game.levels.armor) {
          // 火星沿速度方向拖尾，降温后只剩暗橙色。
          const trail = .045 * fade
          air.moveTo(px - vx * trail, py - (vy + 1120 * t) * trail).lineTo(px, py)
            .stroke({ color: 0xff8a35, width: 1.5, alpha: fade })
          air.circle(px, py, 1.4).fill({ color: 0xfff1b1, alpha: fade * fade })
        } else {
          const angle = seed + t * (i % 2 ? 14 : -19)
          const dx = Math.cos(angle) * (4 + i % 5)
          const dy = Math.sin(angle) * (4 + i % 5)
          air.poly([px + dx, py + dy, px - dx - dy * .25, py - dy + dx * .25,
            px - dx * .6 + dy * .3, py - dy * .6 - dx * .3], true)
            .fill({ color: i % 3 ? 0xe4b57e : 0x996442, alpha: fade })
        }
      }
    }
  }
}
