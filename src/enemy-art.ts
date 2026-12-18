import { Assets, Container, Graphics, GraphicsContext, Rectangle, Sprite, Texture } from 'pixi.js'
import type { Reaction } from './shot-effects'
import { enraged, type Enemy, type EnemyKind } from './game'
import { acidAttack } from './config/enemies'
import shieldUrl from '../assets/images/shield.webp'
import screamer from '../assets/images/screamer.webp'
import spitter from '../assets/images/spitter.webp'
import bomber from '../assets/images/bomber.webp'
import walker from '../assets/images/walker.webp'
import runner from '../assets/images/runner.webp'
import boss from '../assets/images/foreman.webp'
import heavy from '../assets/images/heavy.webp'

export { shieldUrl }

// 依次为 x、y、宽、高和水平轴心。站立姿势的轴心对准头部。
const atlasFrames = {
  screamer: [
    [61,7,192,303,99], [381,7,186,303,93], [700,7,174,303,86], [1010,7,188,303,91],
    [75,321,188,303,87], [392,321,180,303,85], [700,321,181,303,90], [1005,321,191,303,98],
    [50,634,202,303,92], [351,650,212,287,92], [659,666,214,271,95], [994,685,201,252,87],
    [25,1012,243,215,122], [315,1052,301,175,150], [620,1100,313,125,156], [936,1123,318,102,159],
  ],
  spitter: [
    [68,5,187,310,94], [378,11,191,304,88], [690,14,200,301,93], [994,22,210,293,103],
    [52,334,217,294,108], [355,330,245,298,115], [664,325,245,303,118], [988,324,225,304,107],
    [58,632,234,311,95], [337,640,266,303,103], [657,661,253,282,91], [993,688,216,255,79],
    [12,1006,281,233,140], [317,1037,304,202,152], [632,1077,308,162,154], [943,1112,311,127,155],
  ],
  bomber: [
    [70, 6, 174, 301, 86], [380, 6, 183, 302, 90], [690, 6, 195, 302, 94], [1004, 6, 200, 302, 92],
    [60, 320, 195, 302, 97], [380, 320, 187, 302, 91], [680, 320, 200, 302, 104], [1006, 320, 192, 302, 90],
    [38, 628, 246, 309, 100], [337, 636, 272, 301, 102], [654, 668, 260, 269, 99], [985, 702, 225, 235, 86],
    [5, 1018, 264, 226, 132], [315, 1075, 299, 169, 150], [629, 1110, 304, 134, 152], [942, 1128, 310, 116, 155],
  ],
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
const stepRate = { screamer: 7, spitter: 7.5, bomber: 8.6, shield: 7, walker: 7.6, runner: 12.8, heavy: 5.4, boss: 6.4 }
const fallStart = 8

// TODO: 室内普通敌人和监工暂用矿场图集，补齐病号服和实验室防护服后按地图切换。
export const enemyImages = { screamer, spitter, bomber, walker, runner, heavy, boss }

export class EnemyArt {
  private readonly frames: Record<EnemyKind, Texture[]>
  private readonly shadow = new GraphicsContext()
    .ellipse(0, 0, 0.25, 0.037).fill('#0b110a24')
    .ellipse(0, 0, 0.18, 0.026).fill('#0b110a3e')

  constructor() {
    const textures = (kind: keyof typeof atlasFrames) => atlasFrames[kind].map(([x, y, width, height, headCenter]) => new Texture({
      source: Assets.get<Texture>(enemyImages[kind]).source,
      frame: new Rectangle(x, y, width, height),
      defaultAnchor: { x: headCenter / width, y: 1 },
    }))
    const standard = textures('walker')
    this.frames = { screamer: textures('screamer'), spitter: textures('spitter'), bomber: textures('bomber'), walker: standard, shield: standard, runner: textures('runner'), heavy: textures('heavy'), boss: textures('boss') }
  }

  // 精灵按一个单位的高度创建，pose 再按投影后的高度缩放。
  create(kind: EnemyKind) {
    const root = new Container()
    const body = new Sprite(this.frames[kind][0])
    root.addChild(new Graphics(this.shadow), body)
    const shield = kind === 'shield' ? root.addChild(new Sprite(Assets.get<Texture>(shieldUrl))) : undefined
    if (shield) {
      shield.anchor.set(.5, 0)
      shield.setSize(.47, .71)
      shield.y = -.82
    }
    return { root, body, shield }
  }

  // 选出行走、攻击、受击或倒地的画面帧，再摆放精灵。
  pose(art: EnemySprite, enemy: Enemy, x: number, y: number, height: number, motion: boolean, reaction?: Reaction) {
    const { root, body } = art
    if (art.shield) {
      art.shield.visible = enemy.shield > 0 && enemy.death === null
      art.shield.tint = enemy.hit > .12 ? 0xffbb70 : enemy.shield <= 2 ? 0xbd9170 : 0xffffff
      art.shield.rotation = Math.sin(enemy.age * 5) * .025
    }
    const frames = this.frames[enemy.kind]
    const death = enemy.death
    const walk = Math.floor(enemy.age * stepRate[enemy.kind] + enemy.id * 3) % 8
    // TODO: 有独立喷吐动作图后，替换蓄力时复用的受击姿势，并校准嘴部发射点。
    const attacking = enemy.progress === 1 || (enemy.kind === 'spitter' && enemy.progress >= acidAttack.stop)
    const pose = attacking ? (enemy.attack > 0.8 ? 9 : enemy.attack < 0.1 ? 10 : 0) : walk
    const fallTime = reaction?.head ? .065 : enemy.kind === 'heavy' || enemy.kind === 'boss' ? .095 : .08
    const frame = death !== null ? Math.min(frames.length - 1, fallStart + Math.floor(death / fallTime))
      : enemy.hit > 0 ? 8 + Math.floor((0.20 - enemy.hit) * 15) : pose
    const texture = frames[frame]
    root.position.set(x, y)
    root.scale.set(height)
    const fade = death === null ? 1 : Math.min(1, (3 - death) / 0.65)
    const dissolve = enemy.kind === 'bomber' && death !== null ? Math.max(0, 1 - death / .14) : 1
    root.alpha = (0.82 + enemy.progress * 0.18) * fade * dissolve
    root.zIndex = y
    body.texture = texture
    body.anchor.copyFrom(texture.defaultAnchor!)
    // 倒地时保持固定的像素比例，让躺倒的姿势贴近地面。
    const scale = 1 / (death === null ? texture.height : frames[0].height)
    // 每隔一个敌人左右翻转，避免尸群看起来千篇一律。
    body.scale.set(enemy.id % 2 ? -scale : scale, scale)
    const side = enemy.id % 2 ? -1 : 1
    const direction = reaction?.side ?? side
    const hitAge = death ?? (.2 - enemy.hit)
    const flinch = motion && hitAge < .2 ? Math.sin(Math.PI * Math.sqrt(hitAge / .2)) : 0
    const collapse = !motion || death === null ? 0 : Math.min(1, death / (fallTime * 6))
    const weight = enemy.kind === 'boss' || enemy.kind === 'heavy' ? .55 : 1
    const kick = flinch * weight * (reaction?.head ? 1.5 : 1)
    // 攻击前蓄势，落手时压低肩膀，脚底锚点保持固定。
    const strike = motion && death === null && enemy.progress === 1 && !enemy.hit
      ? Math.max(0, (enemy.attack - .76) / .24) - Math.max(0, 1 - enemy.attack / .13) : 0
    body.rotation = direction * (.043 * kick + .085 * Math.sin(Math.PI * collapse)) + side * strike * .043
    body.scale.y *= 1 + .04 * strike - .026 * kick
    body.x = direction * (.024 * kick + collapse * .085)
    body.y = -.02 * Math.sin(Math.PI * collapse)
    body.tint = enemy.hit > .15 && (death ?? 0) < .05 ? 0xffdfc8 : enemy.chilled > 0 ? 0x86ddff : enemy.hastened ? 0xffc0e6 : enemy.armor ? 0xa5d9ff : enraged(enemy) ? 0xff8966 : 0xe6e7dc
  }
}

export type EnemySprite = ReturnType<EnemyArt['create']>
