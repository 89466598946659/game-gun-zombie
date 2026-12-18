import { Assets, FillGradient, Graphics, Sprite, type Texture } from 'pixi.js'
import shotgun from '../assets/images/shotgun.webp'
import carbine from '../assets/images/carbine.webp'
import burst from '../assets/images/burst.webp'
import marksman from '../assets/images/marksman.webp'

// x 和 y 是枪口在图片中的相对位置。顺序与 config/weapons.ts 一致。
const designs = [
  { url: carbine, x: 0.115, y: 0.16 },
  { url: burst, x: 0.25, y: 0.26 },
  { url: marksman, x: 0.03, y: 0.08 },
  { url: shotgun, x: .088, y: .128 },
]

export const weaponImages = designs.map(design => design.url)

export function createWeapons() {
  return designs.map(({ url, x, y }) => {
    const art = new Sprite(Assets.get<Texture>(url))
    art.anchor.set(0.5, 1)
    art.scale.set(365 / art.texture.width)
    return { art, muzzle: { x: (x - 0.5) * art.width, y: (y - 1) * art.height } }
  })
}

function surface(light: string, mid: string, dark: string) {
  return new FillGradient({
    start: { x: 0.15, y: 0 }, end: { x: 0.82, y: 0.95 },
    colorStops: [{ offset: 0, color: light }, { offset: 0.39, color: mid }, { offset: 1, color: dark }],
  })
}

// 枪口火光、烟雾和抛出弹壳的矢量图形，动画由渲染器控制。
export function createMuzzleFlash() {
  const core = new Graphics()
    .ellipse(3, -9, 14, 22).fill('#ffa75445')
    .poly([-5, 4, -13, -17, -37, -42, -9, -32, -14, -62, 1, -43, 17, -47, 13, -28,
      29, -21, 14, -15, 11, 0]).fill('#ffad57d9')
    .poly([-4, 0, -6, -17, -17, -26, -4, -24, -4, -40, 4, -28, 12, -32, 10, -19, 14, -13, 6, -3]).fill('#fff3cd')
    .moveTo(-20, -36).lineTo(-30, -47).moveTo(20, -32).lineTo(25, -43)
    .stroke({ color: '#ffd38b', width: 1.2 })
  const smoke = new Graphics()
    .ellipse(-6, -18, 12, 19).fill('#c5c0aa26')
    .ellipse(-12, -32, 16, 22).fill('#c5c0aa21')
    .ellipse(2, -5, 11, 13).fill('#d5c7aa2a')
  const casing = new Graphics()
    .roundRect(-8, -3, 16, 6, 1.4).fill(surface('#e0c28a', '#aa8550', '#5e4a30'))
    .rect(-6, -2.8, 1.3, 5.6).fill('#513e2e')
    .moveTo(-3, -1.5).lineTo(6, -1.5).stroke({ color: '#efcf94b0', width: 0.8 })
  return { core, smoke, casing }
}
