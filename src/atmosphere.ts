import { Texture } from 'pixi.js'

// 软边光束、雾带和闪电在启动时生成一次。独立种子避免干扰波次随机序列。
function paint(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  return Texture.from(canvas)
}

function noise(seed: number) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647
}

export const cone = paint(384, 256, ctx => {
  for (let y = 0; y < 256; y++) {
    const t = y / 256
    const r = 40 + 152 * t
    const light = ctx.createLinearGradient(192 - r, 0, 192 + r, 0)
    light.addColorStop(0, '#fff0')
    light.addColorStop(.22, '#fff9')
    light.addColorStop(.5, '#fff')
    light.addColorStop(.78, '#fff9')
    light.addColorStop(1, '#fff0')
    ctx.globalAlpha = Math.min(1, t * 9, (1 - t) * 4) * (1 - t * .6)
    ctx.fillStyle = light
    ctx.fillRect(0, y, 384, 1)
  }
})

export const mist = paint(512, 128, ctx => {
  const random = noise(314)
  for (let i = 0; i < 135; i++) {
    const x = 64 + random() * 384
    const y = 41 + random() * 46
    const r = 14 + random() * 26
    const puff = ctx.createRadialGradient(x, y, 0, x, y, r)
    puff.addColorStop(0, '#ffffff45')
    puff.addColorStop(1, '#fff0')
    ctx.fillStyle = puff
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
})

function lightning(seed: number) {
  return paint(320, 384, ctx => {
    const random = noise(seed)
    function fork(x: number, y: number, steps: number, drift: number, width: number) {
      ctx.beginPath()
      ctx.moveTo(x, y)
      const branches = []
      for (let i = 0; i < steps; i++) {
        x += drift + (random() - .5) * 15
        y += 2 + random() * 5
        ctx.lineTo(x, y)
        if (width > 1 && random() < .095) branches.push({ x, y })
      }
      ctx.lineWidth = width
      ctx.strokeStyle = width > 1 ? '#f8fdff' : '#cde3ffac'
      ctx.shadowColor = '#90c7ff'
      ctx.shadowBlur = width * 7
      ctx.stroke()
      ctx.shadowBlur = width * 2
      ctx.stroke()
      for (const point of branches) fork(point.x, point.y, 9 + random() * 18, random() < .5 ? -4 : 4, .85)
    }
    fork(185, -6, 79, -.65, 2.2)
    ctx.globalCompositeOperation = 'destination-in'
    const fade = ctx.createLinearGradient(0, 0, 0, 384)
    fade.addColorStop(.65, '#fff')
    fade.addColorStop(1, '#fff0')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 320, 384)
  })
}

export const strikes = [lightning(787), lightning(313), lightning(592)]

// 镜面水珠仅保留明暗边缘，不遮盖下方场景。
export const droplet = paint(48, 64, ctx => {
  const rim = ctx.createRadialGradient(23, 30, 10, 24, 32, 23)
  rim.addColorStop(0, '#15213500')
  rim.addColorStop(.65, '#09182699')
  rim.addColorStop(.86, '#cef2ff94')
  rim.addColorStop(1, '#cef2ff00')
  ctx.fillStyle = rim
  ctx.fillRect(0, 0, 48, 64)
  ctx.beginPath()
  ctx.arc(24, 32, 16, 3.6, 4.52)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 3
  ctx.stroke()
})
