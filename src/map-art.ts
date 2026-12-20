import quarry from '../assets/images/quarry.webp'
import forest from '../assets/images/forest.webp'
import city from '../assets/images/city.webp'
import hospital from '../assets/images/hospital.webp'
import lab from '../assets/images/lab.webp'
import podUrl from '../assets/images/pod.webp'
import drumUrl from '../assets/images/fuel-drum.webp'
import { Assets, Container, Graphics, Sprite, type Texture } from 'pixi.js'

const previews = import.meta.glob<string>('../assets/images/previews/*.webp', { eager: true, query: '?url', import: 'default' })
export const mapPreview = (map: string) => previews[`../assets/images/previews/${map}.webp`]

export const backgrounds = { quarry, forest, city, hospital, lab }
export { drumUrl, podUrl }

// 竖版原图中桶身宽约为自身高度的 60%，不把两侧留白算入命中区。
export const drumHalfWidth = .3
export function fuelDrum() {
  const root = new Container()
  const drum = new Sprite(Assets.get<Texture>(drumUrl))
  drum.anchor.set(.5, 1)
  drum.scale.set(1 / drum.texture.height)
  root.addChild(new Graphics().ellipse(0, 0, .41, .08).fill('#170e0b88'), drum)
  return root
}
