import { Sprite, Texture } from 'pixi.js'

// 静态镜片与镜筒共用一张透明纹理；中心保持完全透明，放大倍率和遮罩独立于镜框。
export function scopeGlass() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 768
  const ctx = canvas.getContext('2d')!
  ctx.translate(384, 384)
  const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 352)
  for (const [at, color] of [[0, '#00000000'], [.56, '#00000000'], [.84, '#06172118'],
    [.96, '#02091164'], [1, '#000307ef']] as const) shade.addColorStop(at, color)
  ctx.fillStyle = shade
  ctx.beginPath()
  ctx.arc(0, 0, 352, 0, Math.PI * 2)
  ctx.fill()
  const metal = ctx.createLinearGradient(-170, -360, 245, 360)
  for (const [at, color] of [[0, '#c6b899'], [.12, '#5b5445'], [.29, '#272824'], [.48, '#0c0e0e'],
    [.69, '#45443d'], [.88, '#22201e'], [1, '#918267']] as const) metal.addColorStop(at, color)
  function arc(radius: number, width: number, color: string | CanvasGradient, start = 0, end = Math.PI * 2) {
    ctx.beginPath()
    ctx.arc(0, 0, radius, start, end)
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke()
  }
  arc(366, 35, '#100f0d')
  arc(367, 27, metal)
  ctx.setLineDash([2, 5])
  arc(368, 18, '#090c0eb0')
  ctx.setLineDash([])
  arc(377, 1.5, '#fcf3d973')
  arc(354, 3, '#05070b')
  arc(351, 2, '#b3eae080')
  ctx.shadowBlur = 15
  ctx.shadowColor = '#7ccbe1'
  arc(332, 6, '#a0d8ec42', 3.54, 4.72)
  arc(318, 2, '#b2e6fb62', 3.94, 4.36)
  arc(340, 5, '#ffd7a73b', .58, 1.85)
  const sprite = new Sprite(Texture.from(canvas))
  sprite.anchor.set(.5)
  return sprite
}
