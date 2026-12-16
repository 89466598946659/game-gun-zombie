import { Assets, Container, Graphics, GraphicsContext, Rectangle, Sprite, Texture } from 'pixi.js'
import { enraged, type Enemy, type EnemyKind } from './game'
import walker from '../assets/walker.webp'
import runner from '../assets/runner.webp'
import boss from '../assets/foreman.webp'
import heavy from '../assets/heavy.webp'

// 依次为 x、y、宽、高和水平轴心。站立姿势的轴心对准头部。
const atlasFrames = {
  walker: [
    [111, 5, 151, 323, 74], [396, 4, 156, 316, 78], [692, 10, 158, 318, 75], [982, 14, 162, 314, 74],
    [106, 331, 167, 316, 70], [398, 328, 163, 316, 65], [691, 329, 163, 320, 64], [986, 330, 156, 317, 66],
    [84, 653, 209, 310, 72], [365, 651, 236, 312, 90], [667, 661, 227, 300, 79], [961, 690, 221, 266, 110],
    [74, 993, 204, 260, 102], [355, 1023, 233, 228, 116], [652, 1076, 234, 173, 117], [952, 1119, 237, 130, 118],
  ],
  runner: [
    [94, 13, 173, 348, 88], [395, 15, 166, 345, 77], [679, 15, 176, 346, 89], [976, 15, 175, 338, 82],
    [85, 371, 185, 333, 94], [391, 372, 170, 337, 82], [688, 370, 166, 339, 77], [969, 371, 169, 338, 90],
    [55, 714, 206, 317, 102], [352, 716, 251, 313, 102], [655, 734, 257, 297, 94], [962, 756, 245, 274, 122],
    [53, 1043, 251, 209, 126], [346, 1068, 243, 190, 122], [642, 1111, 245, 148, 122], [936, 1135, 249, 123, 124],
  ],
  boss: [
    [67, 5, 183, 296, 92], [381, 6, 183, 296, 90], [696, 5, 184, 297, 89], [1010, 5, 181, 298, 87],
    [69, 320, 180, 298, 89], [379, 319, 186, 298, 93], [693, 319, 185, 298, 92], [1008, 319, 183, 297, 90],
    [47, 633, 226, 301, 105], [352, 648, 242, 287, 106], [659, 671, 256, 265, 110], [971, 698, 252, 238, 126],
    [25, 1020, 265, 219, 132], [337, 1055, 269, 186, 134], [638, 1095, 290, 146, 145], [943, 1127, 304, 115, 152],
  ],
  heavy: [
    [77, 4, 222, 318, 105], [376, 7, 216, 317, 104], [670, 9, 223, 315, 106], [971, 7, 223, 317, 97],
    [77, 326, 224, 315, 100], [371, 328, 232, 317, 106], [669, 329, 227, 315, 108], [970, 331, 231, 314, 113],
    [61, 651, 250, 315, 120], [352, 651, 263, 315, 126], [654, 658, 262, 309, 122], [950, 687, 270, 281, 135],
    [46, 1001, 265, 257, 132], [334, 1023, 265, 235, 132], [620, 1063, 287, 187, 144], [922, 1107, 310, 146, 155],
  ],
} as const
// 行走动画每秒播放的帧数。每张图集的第 1、2 行是行走循环，
// 第 3、4 行是倒地过程，其中开头几帧也用作受击和攻击姿势。
const stepRate = { walker: 7.6, runner: 12.8, heavy: 5.4, boss: 6.4 }
const fallStart = 8

export const enemyImages = { walker, runner, heavy, boss }

export class EnemyArt {
  private readonly frames: Record<EnemyKind, Texture[]>
  private readonly shadow = new GraphicsContext()
    .ellipse(0, 0, 0.25, 0.037).fill('#0b110a24')
    .ellipse(0, 0, 0.18, 0.026).fill('#0b110a3e')

  constructor() {
    const textures = (kind: EnemyKind) => atlasFrames[kind].map(([x, y, width, height, headCenter]) => new Texture({
      source: Assets.get<Texture>(enemyImages[kind]).source,
      frame: new Rectangle(x, y, width, height),
      defaultAnchor: { x: headCenter / width, y: 1 },
    }))
    this.frames = { walker: textures('walker'), runner: textures('runner'), heavy: textures('heavy'), boss: textures('boss') }
  }

  // 精灵按一个单位的高度创建，pose 再按投影后的高度缩放。
  create(kind: EnemyKind) {
    const root = new Container()
    const body = new Sprite(this.frames[kind][0])
    root.addChild(new Graphics(this.shadow), body)
    return { root, body }
  }

  // 选出行走、攻击、受击或倒地的画面帧，再摆放精灵。
  pose(art: EnemySprite, enemy: Enemy, x: number, y: number, height: number, depthOrder: number) {
    const { root, body } = art
    const frames = this.frames[enemy.kind]
    const death = enemy.death
    const walk = Math.floor(enemy.age * stepRate[enemy.kind] + enemy.id * 3) % 8
    const attacking = enemy.progress === 1
    const pose = attacking ? (enemy.attack > 0.8 ? 9 : enemy.attack < 0.1 ? 10 : 0) : walk
    const frame = death !== null ? Math.min(frames.length - 1, fallStart + Math.floor(death / 0.08))
      : enemy.hit > 0 ? 8 + Math.floor((0.20 - enemy.hit) * 15) : pose
    const texture = frames[frame]
    root.position.set(x, y)
    root.scale.set(height)
    const fade = death === null ? 1 : Math.min(1, (3 - death) / 0.65)
    root.alpha = (0.82 + enemy.progress * 0.18) * fade
    root.zIndex = depthOrder
    body.texture = texture
    body.anchor.copyFrom(texture.defaultAnchor!)
    // 倒地时保持固定的像素比例，让躺倒的姿势贴近地面。
    const scale = 1 / (death === null ? texture.height : frames[0].height)
    // 每隔一个敌人左右翻转，避免尸群看起来千篇一律。
    body.scale.set(enemy.id % 2 ? -scale : scale, scale)
    const side = enemy.id % 2 ? -1 : 1
    const flinch = death === null ? Math.sin(Math.PI * enemy.hit / 0.2) : 0
    const collapse = death === null ? 0 : Math.min(1, death / 0.56)
    body.rotation = side * (0.035 * flinch + 0.045 * Math.sin(Math.PI * collapse))
    body.x = side * (0.04 * flinch + collapse * 0.06)
    body.y = -0.018 * Math.sin(Math.PI * collapse)
    body.tint = enemy.hit > 0.13 && (death ?? 0) < 0.07 ? 0xffb097 : enraged(enemy) ? 0xff8966 : 0xe6e7dc
  }
}

export type EnemySprite = ReturnType<EnemyArt['create']>
