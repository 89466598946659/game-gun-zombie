import { Container, Sprite, Texture } from 'pixi.js'
import { smokeTexture } from './weapon-art'
import { softLightTexture } from './weather'

// 只在初始化时绘制纹理。声波的上下缘淡出，保留脸部和头顶的读数。
function effectTexture(paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  paint(ctx)
  return Texture.from(canvas)
}

const wave = effectTexture(ctx => {
  const rim = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [at, color] of [[0, '#ae759900'], [.69, '#b175ad00'], [.81, '#673c6677'],
    [.84, '#ffeaffdb'], [.87, '#f9c4eda1'], [1, '#e396f000']] as const) rim.addColorStop(at, color)
  ctx.fillStyle = rim
  ctx.fillRect(0, 0, 128, 128)
  ctx.globalCompositeOperation = 'destination-in'
  const mask = ctx.createLinearGradient(0, 0, 0, 128)
  for (const at of [0, .5, 1]) mask.addColorStop(at, at === .5 ? '#fff' : '#fff0')
  ctx.fillStyle = mask
  ctx.fillRect(0, 0, 128, 128)
})

const acid = effectTexture(ctx => {
  const fluid = ctx.createRadialGradient(81, 47, 4, 79, 61, 47)
  fluid.addColorStop(0, '#ffffd7')
  fluid.addColorStop(.25, '#e7ff64')
  fluid.addColorStop(.66, '#8ab62a')
  fluid.addColorStop(.9, '#476218')
  fluid.addColorStop(1, '#c9ef42')
  ctx.fillStyle = fluid
  ctx.fill(new Path2D('M3 65 Q35 56 49 39 C76 6 120 23 122 59 C127 93 98 114 70 102 Q52 100 43 84 Z'))
  ctx.strokeStyle = '#ffffd0'
  ctx.lineWidth = 6
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(82, 63, 32, 4.95, 5.9)
  ctx.stroke()
})

const glass = effectTexture(ctx => {
  const edge = new Path2D('M7 87 L46 18 L119 6 L91 66 L47 118 Z')
  const face = ctx.createLinearGradient(20, 0, 99, 109)
  face.addColorStop(0, '#e9ffffee')
  face.addColorStop(.42, '#9de8e982')
  face.addColorStop(1, '#13505244')
  ctx.fillStyle = face
  ctx.fill(edge)
  ctx.strokeStyle = '#e5ffff'
  ctx.lineWidth = 6
  ctx.stroke(edge)
  ctx.fillStyle = '#ecffffa6'
  ctx.fill(new Path2D('M7 87 L119 6 L46 18 Z'))
})

const stain = effectTexture(ctx => {
  const film = ctx.createRadialGradient(62, 52, 3, 62, 52, 57)
  film.addColorStop(0, '#314900de')
  film.addColorStop(.56, '#81b509cc')
  film.addColorStop(.85, '#d5ff6de8')
  film.addColorStop(1, '#7aba0200')
  ctx.fillStyle = film
  ctx.fill(new Path2D('M4 57Q14 49 29 46Q37 20 60 36Q97 9 96 47L125 39L99 64Q78 66 83 111Q74 120 72 80Q60 57 49 90L44 69Q18 84 4 57'))
})

// 两个视角的精灵共享纹理和世界坐标，每帧只更新可见部分。
export class EnemyEffects {
  readonly normal = new Container()
  readonly scoped = new Container()
  private readonly mist = smokeTexture()
  private readonly pool: Sprite[][] = []
  private used = 0

  reset() {
    for (let i = 0; i < this.used; i++) for (const sprite of this.pool[i]) sprite.visible = false
    this.used = 0
  }

  private place(texture: Texture, x: number, y: number, size: number, alpha: number,
    rotation = 0, tint = 0xffffff, height = size) {
    const pair = this.pool[this.used++] ??= [this.normal, this.scoped].map(layer => {
      const sprite = layer.addChild(new Sprite())
      sprite.anchor.set(.5)
      return sprite
    })
    for (const sprite of pair) {
      sprite.visible = true
      sprite.texture = texture
      sprite.position.set(x, y)
      sprite.scale.set(size / 128, height / 128)
      sprite.rotation = rotation
      sprite.tint = tint
      sprite.alpha = alpha
    }
  }

  scream(x: number, y: number, h: number, age: number, motion: boolean) {
    for (const shift of [0, .5]) {
      const t = ((motion ? age * 1.15 : .22) + shift) % 1
      const size = h * (.32 + .85 * t)
      this.place(wave, x, y, size, Math.sin(t * Math.PI) * .94, 0, 0xffffff, size * .74)
    }
  }

  haste(x: number, y: number, h: number) {
    this.place(softLightTexture, x, y, h * .73, .53, 0, 0xd989bd, h * .12)
  }

  shatter(x: number, floor: number, h: number, lane: number, age: number, low: boolean) {
    if (age >= .95) return
    const fade = Math.min(1, (.95 - age) / .35)
    for (let i = 0; i < (low ? 7 : 14); i++) {
      const seed = i * 2.4 + lane * 7
      const t = age - (i % 4) * .018
      if (t < 0) continue
      const drift = Math.sin(seed) * (.35 + i % 5 * .24)
      const lift = .32 + (i * 7 % 11) * .075
      const speed = .35 + (i % 3) * .43
      const landing = (speed + Math.sqrt(speed * speed + 14 * lift)) / 7
      const flight = Math.min(t, landing)
      const height = lift + speed * flight - 3.5 * flight * flight
      const spin = seed + flight * (7 + i % 5 * 4)
      const size = h * (.075 + .023 * (i % 5))
      const edge = t < landing ? .14 + Math.abs(Math.cos(spin)) * .72 : .18
      this.place(glass, x + h * drift * flight, floor - height * h, size, fade * (.52 + .45 * edge),
        t < landing ? spin : drift * .16, i % 4 ? 0xd4ffff : 0xffb3a2, size * edge)
    }
  }

  charge(x: number, y: number, h: number, progress: number) {
    const buildup = Math.max(0, (progress - .58) / .42)
    if (!buildup) return
    this.place(softLightTexture, x, y, h * .33, buildup * .68, 0, 0xb1f440)
    this.place(acid, x, y, h * (.045 + .07 * buildup), buildup, Math.PI / 2)
  }

  spit(x: number, y: number, endX: number, endY: number, arc: number, t: number, motion: boolean, low: boolean) {
    const r = 4 + 7 * t
    const dx = endX - x
    const dy = endY - y
    // 沿同一条弧线回采液滴。起飞时尾迹从嘴边逐渐拉长，不穿过发射点。
    for (let i = motion ? (low ? 4 : 8) : 0; i >= 0; i--) {
      const u = t - i * .013
      if (u < 0) continue
      const angle = Math.atan2(dy - Math.cos(u * Math.PI) * Math.PI * arc, dx)
      const px = x + dx * u + r * Math.sin(i * 7.3) * i * .12
      const py = y + dy * u - Math.sin(u * Math.PI) * arc + r * i * i * .007
      if (i === 0) this.place(softLightTexture, px, py, r * 5, .48, 0, 0xb3f03d)
      const size = r * (i ? 1.65 - i * .14 : 3.4)
      this.place(acid, px, py, size, 1 - i * .09, angle, 0xffffff, size * .75)
    }
  }

  splash(x: number, y: number, age: number, low: boolean) {
    const fade = Math.max(0, 1 - age / .55)
    const spread = Math.min(1, age * 12)
    this.place(stain, x, y + 8 + age * 18, 32 + 72 * spread, Math.sqrt(fade), 0, 0xffffff, 34 + age * 66)
    this.place(softLightTexture, x, y, 85, fade * .8, 0, 0xb0dc4b, 42)
    const size = 32 + age * 94
    this.place(this.mist, x - age * 18, y - size * .38, size, fade * .68, -.18, 0xc4ef72)
    for (let i = 0; i < (low ? 6 : 12); i++) {
      const vx = Math.sin(i * 2.4) * 155
      const vy = -80 - (i * 47 % 170)
      this.place(acid, x + vx * age, y + vy * age + 510 * age ** 2,
        4 + i % 6, fade, Math.atan2(vy + 1020 * age, vx))
    }
  }
}
