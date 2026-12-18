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

  spit(x: number, y: number, radius: number, angle: number, motion: boolean) {
    const r = radius
    this.place(softLightTexture, x, y, r * 5, .46, 0, 0xb3f03d)
    if (motion) {
      for (let i = 1; i <= 8; i++) {
        const along = r * (.72 + i * .46)
        const side = r * Math.sin(i * 13.9) * i * .155
        this.place(acid, x - along * Math.cos(angle) - side * Math.sin(angle),
          y - along * Math.sin(angle) + side * Math.cos(angle), r * (1.4 - .13 * i), 1 - i * .09, angle)
      }
    }
    this.place(acid, x, y, r * 3.4, 1, angle, 0xffffff, r * 2.55)
  }

  splash(x: number, y: number, age: number) {
    const fade = Math.max(0, 1 - age / .55)
    this.place(softLightTexture, x, y, 85, fade * .8, 0, 0xb0dc4b, 42)
    const size = 32 + age * 94
    this.place(this.mist, x - age * 18, y - size * .38, size, fade * .68, -.18, 0xc4ef72)
    for (let i = 0; i < 12; i++) {
      const vx = Math.sin(i * 2.4) * 155
      const vy = -80 - (i * 47 % 170)
      this.place(acid, x + vx * age, y + vy * age + 510 * age ** 2,
        4 + i % 6, fade, Math.atan2(vy + 1020 * age, vx))
    }
  }
}
