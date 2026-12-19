import { Assets, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js'
import { smokeTexture } from './weapon-art'
import { softLightTexture } from './weather'
import explosionUrl from '../assets/images/explosion.webp'
export { explosionUrl }

const profiles = {
  barrel: { tint: 0xffebc7, smoke: 0x392f27, radius: 1, rise: .72, duration: .88, debris: 0xffbc49 },
  bomber: { tint: 0xff855b, smoke: 0x752d28, radius: .94, rise: .36, duration: .63, debris: 0x732319 },
  grenade: { tint: 0xffedce, smoke: 0x97785a, radius: .66, rise: .25, duration: .43, debris: 0x594334 },
}
export type BlastKind = keyof typeof profiles
export class ExplosionLayer {
  readonly root = new Container()
  private readonly sparks = new Graphics()
  private readonly pool: Sprite[][] = []
  private readonly frames = Array.from({ length: 9 }, (_, i) => new Texture({
    source: Assets.get<Texture>(explosionUrl).source,
    frame: new Rectangle(i % 3 * 300 + 2, Math.floor(i / 3) * 300 + 2, 296, 296),
  }))
  private readonly plume = smokeTexture()
  private used = 0

  reset() {
    if (!this.used) return
    this.sparks.clear()
    for (let i = 0; i < this.used; i++) for (const sprite of this.pool[i]) sprite.visible = false
    this.used = 0
  }

  draw(x: number, y: number, size: number, age: number, seed: number, motion: boolean, kind: BlastKind) {
    if (this.used >= 16) return
    const pair = this.pool[this.used++] ?? this.create()
    const profile = profiles[kind]
    const t = Math.min(1, age / profile.duration)
    const life = Math.min(1, age / .9)
    const turn = Math.sin(seed * 127)
    size *= 1 + turn * .085
    const smoke = pair[3]
    smoke.visible = motion
    if (motion) {
      const dust = kind === 'grenade'
      smoke.tint = profile.smoke
      smoke.position.set(x + turn * size * life * .16, y + size * (.21 - life * (dust ? .2 : .55)))
      smoke.rotation = turn * .35
      smoke.alpha = Math.min(1, life * 8) * (1 - life) * .92
      const scale = size * (.32 + Math.sqrt(life)) / 322
      smoke.scale.set(scale * (dust ? 1.45 : .88), scale * (dust ? .59 : 1))
    }
    const embers = pair[4]
    embers.visible = motion && kind === 'barrel'
    if (embers.visible) {
      embers.texture = this.frames[3 + Math.floor(age * 16) % 3]
      embers.position.set(x, y + size * .17)
      embers.scale.set(size * .55 / 296, size * (.47 - .24 * life) / 296)
      embers.alpha = Math.min(1, life * 6, (1 - life) * 4)
    }
    const reflection = pair[2]
    reflection.visible = motion && t < .45
    if (reflection.visible) {
      reflection.position.set(x, y + size * .32)
      reflection.scale.set(size * 2.1 / 128, size * .46 / 128)
      reflection.alpha = .62 * (1 - t / .45) ** 2
    }
    const frame = motion ? Math.min(8, 9 * Math.sqrt(t)) : 4
    const radius = size * profile.radius * (motion ? .38 + .62 * (1 - Math.exp(-14 * t)) : .76)
    for (let i = 0; i < 2; i++) {
      const sprite = pair[i]
      sprite.visible = t < 1
      sprite.tint = profile.tint
      sprite.texture = this.frames[Math.min(8, Math.floor(frame) + i)]
      sprite.position.set(x, y - (motion ? size * t * profile.rise : 0))
      sprite.rotation = turn * .24
      sprite.scale.set((seed > 0 ? 1 : -1) * radius / 296, radius / 296)
      sprite.alpha = (i ? frame % 1 : 1 - frame % 1) * (1 - t ** 1.6) * (motion ? 1 : .6)
    }
    if (!motion || age > .56) return
    // 每次爆炸只有两套笔触，同色碎片合并描边，保留每条轨迹的速度和落地时间。
    for (let group = 0; group < 2; group++) {
      const fragment = kind !== 'barrel' && group === 1
      const trail = fragment ? .012 : .027
      let visible = false
      for (let i = 0; i < 26; i++) {
        if (Number(i % 3 !== 0) !== group) continue
        const angle = i * 2.4 + seed * 7
        const speed = size * (1.1 + (i * 17 % 11) * .22)
        const vx = Math.cos(angle) * speed * (kind === 'grenade' ? 1.32 : 1)
        const vy = Math.sin(angle) * speed - size * .5
        const px = x + vx * age
        const py = y + vy * age + size * age ** 2 * 2.4
        if (py > y + size * .32) continue
        visible = true
        this.sparks.moveTo(px, py).lineTo(px - vx * trail, py - (vy + 4.8 * size * age) * trail)
      }
      if (visible) this.sparks.stroke({ color: fragment ? profile.debris : group ? 0xffbd55 : 0xffedb2,
        width: Math.max(1, size * (fragment ? .023 : .009)), alpha: 1 - age / .56 })
    }
  }

  private create() {
    const reflection = new Sprite(softLightTexture)
    reflection.tint = 0xff9138
    reflection.blendMode = 'add'
    const pair = [new Sprite(), new Sprite(), reflection, new Sprite(this.plume), new Sprite()]
    for (const sprite of pair) sprite.anchor.set(.5)
    this.root.addChild(reflection, pair[3], pair[0], pair[1], pair[4], this.sparks)
    this.pool.push(pair)
    return pair
  }
}
