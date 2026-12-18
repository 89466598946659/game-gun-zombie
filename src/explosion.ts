import { Assets, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js'
import { softLightTexture } from './weather'
import explosionUrl from '../assets/images/explosion.webp'
export { explosionUrl }

// 同一套火焰序列供普通画面和镜内使用。火球先扩张，浓烟随后上浮。
export class ExplosionLayer {
  readonly root = new Container()
  private readonly sparks = new Graphics()
  private readonly pool: Sprite[][] = []
  private readonly frames = Array.from({ length: 9 }, (_, i) => new Texture({
    source: Assets.get<Texture>(explosionUrl).source,
    frame: new Rectangle(i % 3 * 300 + 2, Math.floor(i / 3) * 300 + 2, 296, 296),
  }))
  private used = 0

  reset() {
    this.sparks.clear()
    for (let i = 0; i < this.used; i++) for (const sprite of this.pool[i]) sprite.visible = false
    this.used = 0
  }

  draw(x: number, y: number, size: number, age: number, seed: number, motion: boolean) {
    if (this.used >= 16) return
    const pair = this.pool[this.used++] ?? this.create()
    const t = Math.min(1, age / .9)
    const reflection = pair[2]
    reflection.visible = motion && t < .45
    if (reflection.visible) {
      reflection.position.set(x, y + size * .32)
      reflection.scale.set(size * 2.1 / 128, size * .46 / 128)
      reflection.alpha = .62 * (1 - t / .45) ** 2
    }
    const frame = motion ? Math.min(8, 9 * Math.sqrt(t)) : 4
    const radius = size * (motion ? .38 + .62 * (1 - Math.exp(-14 * t)) : .76)
    for (let i = 0; i < 2; i++) {
      const sprite = pair[i]
      sprite.visible = true
      sprite.texture = this.frames[Math.min(8, Math.floor(frame) + i)]
      sprite.position.set(x, y - (motion ? size * t * .64 : 0))
      sprite.rotation = Math.sin(seed * 127) * .24
      sprite.scale.set((seed > 0 ? 1 : -1) * radius / 296, radius / 296)
      sprite.alpha = (i ? frame % 1 : 1 - frame % 1) * (1 - t ** 1.6) * (motion ? 1 : .6)
    }
    if (!motion || age > .56) return
    for (let i = 0; i < 26; i++) {
      const angle = i * 2.4 + seed * 7
      const speed = size * (1.1 + (i * 17 % 11) * .22)
      const vx = Math.cos(angle) * speed
      const vy = Math.sin(angle) * speed - size * .5
      const px = x + vx * age
      const py = y + vy * age + size * age ** 2 * 2.4
      if (py > y + size * .32) continue
      this.sparks.moveTo(px, py).lineTo(px - vx * .027, py - (vy + 4.8 * size * age) * .027)
        .stroke({ color: i % 3 ? 0xffbd55 : 0xffedb2, width: Math.max(1, size * .009), alpha: 1 - age / .56 })
    }
  }

  private create() {
    const reflection = new Sprite(softLightTexture)
    reflection.tint = 0xff9138
    reflection.blendMode = 'add'
    const pair = [new Sprite(), new Sprite(), reflection]
    for (const sprite of pair) sprite.anchor.set(.5)
    this.root.addChild(reflection, pair[0], pair[1], this.sparks)
    this.pool.push(pair)
    return pair
  }
}
