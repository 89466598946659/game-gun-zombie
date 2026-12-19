import { GraphicsContext } from 'pixi.js'
import type { Enemy, ShotTarget, Game } from './game'

export interface Trace extends ShotTarget {
  x: number
  y: number
  size: number
  side: number
}

interface Impact {
  x: number
  y: number
  size: number
  side: number
  kind: 'shield' | 'head' | 'body' | 'ground'
  age: number
  seed: number
}

export interface Reaction { side: number; head: boolean }

// 命中反馈固定在开火瞬间的世界坐标，不跟随准星或被击退的目标。
export class ShotEffects {
  readonly graphics = new GraphicsContext()
  readonly reactions = new WeakMap<Enemy, Reaction>()
  private readonly marks: Impact[] = []

  clear() {
    this.marks.length = 0
    this.graphics.clear()
  }

  record(game: Game, traces: Trace[], height: number) {
    for (const [i, trace] of traces.entries()) {
      const { x, y, enemy, head, side, size } = trace
      const result = game.pelletResults[i]
      if (result === 'barrel') continue
      const missed = result === 'miss'
      // 仅在路面上扬尘。连锁爆炸或前一颗弹丸已经击倒的目标不再触发反馈。
      if (missed && (enemy || trace.barrel || y < height * .57 || y > height * .89)) continue
      const metal = result === 'shield' || result === 'break'
      if (enemy && !metal) this.reactions.set(enemy, { head, side })
      this.marks.push({
        x, y, side, size: Math.min(1.6, Math.max(.45, size / 165)) * (traces.length > 1 ? .7 : 1),
        kind: missed ? 'ground' : metal ? 'shield' : head ? 'head' : 'body',
        age: 0, seed: game.waveStats.shots * 3.71 + i * 17.13,
      })
    }
    if (this.marks.length > 36) this.marks.splice(0, this.marks.length - 36)
  }

  draw(dt: number, motion: boolean, low: boolean) {
    if (!this.marks.length) return
    const g = this.graphics.clear()
    for (let n = this.marks.length - 1; n >= 0; n--) {
      const mark = this.marks[n]
      const { x, y, side, kind, size, seed } = mark
      const metal = kind === 'shield'
      const ground = kind === 'ground'
      const head = kind === 'head'
      const t = mark.age += dt
      if (t >= .32 || !motion) {
        this.marks.splice(n, 1)
        continue
      }
      const fade = (1 - t / .32) ** 1.5
      const count = (head || metal ? 16 : 10) * (low ? .5 : 1)
      for (let i = 0; i < count; i++) {
        const angle = seed + i * 2.4
        const speed = (115 + Math.sin(i * 31.7 + seed) * 84) * size * (metal ? 2 : head ? 1.45 : 1)
        const vx = (Math.cos(angle) + side * .38) * speed
        const vy = (Math.sin(angle) - (ground ? 1.2 : .55)) * speed
        const px = x + vx * t
        const py = y + vy * t + size * 525 * t * t
        if (ground && py > y + 3) continue
        const color = metal ? (i % 2 ? 0xffb643 : 0xffefae)
          : ground ? 0xc2ab87 : i % 4 ? 0x601e18 : head ? 0xb94328 : 0xb89166
        const trail = metal ? .026 : .013
        const width = size * (metal ? 1.4 : 1.1 + i % 3 * .58)
        g.moveTo(px, py).lineTo(px - vx * trail, py - (vy + size * 1050 * t) * trail)
          .stroke({ color, alpha: fade, width, cap: 'round' })
      }
    }
  }
}
