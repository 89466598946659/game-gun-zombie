import { Assets, Container, Rectangle, Sprite, Texture } from 'pixi.js'
import muzzleUrl from '../assets/images/muzzle.webp'
import { softLightTexture } from './weather'
import shotgun from '../assets/images/shotgun.webp'
import carbine from '../assets/images/carbine.webp'
import burst from '../assets/images/burst.webp'
import marksman from '../assets/images/marksman.webp'

export { muzzleUrl }

export function smokeTexture() {
  return new Texture({ source: Assets.get<Texture>(muzzleUrl).source, frame: new Rectangle(305, 0, 295, 322) })
}

// x 和 y 是枪口在图片中的相对位置。顺序与 config/weapons.ts 一致。
const designs = [
  { url: carbine, x: 0.115, y: 0.16 },
  { url: burst, x: 0.25, y: 0.26 },
  { url: marksman, x: 0.03, y: 0.08 },
  { url: shotgun, x: .081, y: .178, layered: true },
]

export const weaponImages = designs.map(design => design.url)

// 补给面板和图鉴共用静止姿势，霰弹枪的三层动作图由 CSS 叠放。
export function weaponPreview(index: number) {
  const { url, layered } = designs[index]
  if (layered) {
    const preview = document.createElement('span')
    preview.className = 'shotgun-preview'
    preview.style.setProperty('--atlas', `url("${url}")`)
    return preview
  }
  const image = document.createElement('img')
  image.src = url
  image.alt = ''
  return image
}

export function createWeapons() {
  return designs.map(({ url, x, y, layered }) => {
    const texture = Assets.get<Texture>(url)
    const art = new Container()
    const width = texture.width
    const height = layered ? 507 : texture.height
    // 霰弹枪图集从上到下为枪管、前手与护木、机匣与后手。
    let forearm: Sprite | undefined
    for (let i = 0; i < (layered ? 3 : 1); i++) {
      const layer = layered ? new Texture({
        source: texture.source, frame: new Rectangle(0, i * 512, width, height),
      }) : texture
      const sprite = art.addChild(new Sprite(layer))
      sprite.anchor.set(.5, 1)
      if (i === 1) forearm = sprite
    }
    art.scale.set(365 / width)
    return { art, forearm, muzzle: { x: (x - .5) * 365, y: (y - 1) * height * 365 / width } }
  })
}

// 四种特效共用图集，枪口对齐焰根，弹壳围绕自身中心翻滚。
export function createMuzzleFlash() {
  const source = Assets.get<Texture>(muzzleUrl).source
  const frame = (x: number, y: number, w: number, h: number) =>
    new Texture({ source, frame: new Rectangle(x, y, w, h) })
  const core = new Sprite(frame(0, 0, 300, 322))
  core.anchor.set(.5, .96)
  core.blendMode = 'add'
  const glow = new Sprite(softLightTexture)
  glow.anchor.set(.5)
  glow.tint = 0xffab51
  glow.blendMode = 'add'
  const smoke = new Sprite(smokeTexture())
  smoke.anchor.set(.43, .96)
  const brass = frame(12, 412, 278, 82)
  const shell = frame(312, 398, 275, 112)
  const casing = new Sprite(brass)
  casing.anchor.set(.5)
  return { core, glow, smoke, casing, brass, shell }
}
