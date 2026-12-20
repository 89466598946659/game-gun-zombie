import { Assets, Sprite, Texture } from 'pixi.js'
import type { Game } from './game'
import barricadeUrl from '../assets/images/barricade.webp'
export { barricadeUrl }

// 同一张窄条纹理供普通视角和瞄准镜复用，仅在状态或尺寸变化时重绘。
export class Barricade {
  private readonly canvas = document.createElement('canvas')
  private readonly texture = Texture.from(this.canvas)
  readonly normal = new Sprite(this.texture)
  readonly scoped = new Sprite(this.texture)
  private state = ''

  draw(game: Game, width: number, height: number) {
    const { armor, obstacle } = game.levels
    const state = [width, height, armor, obstacle, game.barrier > 0, Math.ceil(game.health / 25)].join('-')
    if (state === this.state) return
    this.state = state
    const source = Assets.get<Texture>(barricadeUrl).source.resource
    // 图集坐标按 1536 × 1024 原稿标注，发布纹理等比缩放。
    const ratio = source.width / 1536
    // 高度随画面增大，全屏时围栏不会显得过矮。
    const h = Math.max(48, Math.min(140, height * .12))
    const y = Math.round(height * .89)
    const top = Math.floor(y - h * .43)
    const count = Math.max(3, Math.round(width / (h * 2.22)))
    const span = width / count
    const ctx = this.canvas.getContext('2d')!
    // 画布超过约 2700 像素宽时，部分浏览器上传 GPU 后只显示左侧一部分，全屏时围栏会被截短。
    // 宽度限制在 2048 像素以内，按统一比例缩放。
    const density = Math.min(2, 2048 / width)
    this.canvas.width = Math.round(width * density)
    this.canvas.height = Math.round((height - top) * density)
    ctx.scale(this.canvas.width / width, this.canvas.height / (height - top))
    ctx.translate(0, y - top)
    const paint = (sx: number, sy: number, sw: number, sh: number, x: number, y: number, w: number, h: number) =>
      ctx.drawImage(source, sx * ratio, sy * ratio, sw * ratio, sh * ratio, x, y, w, h)
    if (game.barrier) {
      for (let i = 0; i < count; i += 3) {
        paint(0, 786, 1536, 215, i * span, -h * .42, span * 3 + 1, h * .93)
      }
    }
    const posts = [21, 516, 1018, 1514]
    for (let i = 0; i < count; i++) {
      ctx.save()
      ctx.translate(i * span, 0)
      ctx.scale(span / 512, h / 240)
      if (game.health <= 75 - (i % 4) * 25) {
        // 断口留出不规则缺口，下半截仍保持在防线上。
        ctx.clip(new Path2D('M0 0H208L138 40L190 46L96 93L146 88L112 122H380L344 77L416 93L302 24L371 34L357 0H513V240H0Z'))
      }
      // 在立柱中央拼接，避免每三个板块之间出现双立柱。
      const left = posts[i % 3]
      const right = posts[i % 3 + 1]
      paint(left, armor ? 412 : 88, right - left, armor ? 289 : 238, 0, 0, 513, 240)
      if (armor >= 2) paint(489, 418, 54, 273, 240, 0, 49, 240)
      for (let n = 0; n < obstacle; n++) {
        paint(0, 417, 47, 278, 68 + n * 47, 4, 34, 236)
      }
      ctx.restore()
    }
    this.texture.source.resize(this.canvas.width, this.canvas.height)
    this.texture.source.update()
    this.texture.update()
    for (const view of [this.normal, this.scoped]) {
      view.position.set(0, top)
      view.setSize(width, height - top)
    }
  }
}
