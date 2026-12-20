import { Assets, Container, Rectangle, Sprite, Texture } from 'pixi.js'
import { groundOffset, lowerEdge, type Support } from './grounding'
import type { Lighting } from './lighting'
import { softLightTexture } from './weather'
import patient from '../assets/images/patient.webp'
import orderly from '../assets/images/orderly.webp'
import hazmat from '../assets/images/hazmat.webp'
import chief from '../assets/images/chief.webp'
import type { Reaction } from './shot-effects'
import { enraged, type Enemy, type EnemyKind } from './game'
import { acidAttack } from './config/enemies'
import shieldUrl from '../assets/images/shield.webp'
import screamer from '../assets/images/screamer.webp'
import spitterAttack from '../assets/images/spitter-attack.webp'
import spitter from '../assets/images/spitter.webp'
import bomber from '../assets/images/bomber.webp'
import walker from '../assets/images/walker.webp'
import runner from '../assets/images/runner.webp'
import boss from '../assets/images/foreman.webp'
import heavy from '../assets/images/heavy.webp'

export { shieldUrl }

// 依次为 x、y、宽、高和水平轴心。站立姿势的轴心对准头部。
export const atlasFrames = {
  patient: [
    [81,6,125,251,55], [300,8,129,245,61], [529,10,129,247,57], [756,13,133,244,55],
    [78,261,131,244,52], [303,259,133,245,52], [531,261,130,244,49], [761,260,130,245,51],
    [57,508,172,240,56], [278,507,194,241,64], [509,516,183,231,58], [739,530,177,215,59],
    [51,770,168,200,84], [269,796,189,173,94], [500,835,187,133,93], [727,866,193,103,96],
  ],
  orderly: [
    [79,11,122,245,58], [298,12,130,236,65], [529,13,130,242,62], [756,13,136,243,61],
    [72,264,137,240,58], [300,263,135,238,55], [528,263,135,242,54], [757,263,130,242,56],
    [57,511,170,241,52], [278,510,186,238,63], [510,519,184,229,61], [740,537,173,210,61],
    [46,770,172,201,86], [266,788,187,184,93], [498,839,183,130,91], [727,866,196,102,98],
  ],
  hazmat: [
    [71,6,138,246,65], [295,7,144,242,70], [522,10,147,244,70], [751,11,145,242,66],
    [67,258,143,245,63], [294,256,144,246,62], [522,257,146,247,59], [752,258,144,246,60],
    [45,505,184,241,63], [269,506,201,241,70], [491,512,206,234,74], [729,524,198,221,71],
    [37,764,178,207,89], [259,780,199,190,99], [493,831,194,140,97], [724,860,198,111,99],
  ],
  chief: [
    [63,4,160,241,75], [284,5,164,240,82], [513,8,163,238,81], [737,11,175,235,85],
    [60,252,166,238,78], [292,254,163,236,74], [520,252,155,240,70], [744,254,165,238,77],
    [40,496,198,241,78], [261,500,213,237,82], [489,507,232,229,77], [719,521,217,213,79],
    [24,750,208,219,104], [254,773,210,196,105], [486,815,235,155,117], [719,842,218,129,109],
  ],
  screamer: [
    [61,7,192,303,99], [381,7,186,303,93], [700,7,174,303,86], [1010,7,188,303,91],
    [75,321,188,303,87], [392,321,180,303,85], [700,321,181,303,90], [1005,321,191,303,98],
    [50,634,202,303,92], [351,650,212,287,92], [659,666,214,271,95], [994,685,201,252,87],
    [25,1012,243,215,122], [315,1052,301,175,150], [620,1100,313,125,156], [936,1123,318,102,159],
  ],
  spitterAttack: [
    [59,47,151,283,75], [311,30,183,300,90], [533,21,259,309,130], [826,56,214,274,113],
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

// 站定、吸气、鼓腮、前探。嘴部高度按各帧脚底到嘴的距离归一化。
const mouthHeights = [.84, .90, .916, .82] as const
function spitFrame(attack: number) {
  return attack >= .966 ? 3 : attack >= .81 ? 2 : attack >= .58 ? 1 : 0
}

export function mouthHeight(attack: number) {
  return mouthHeights[spitFrame(attack)]
}

export const enemyImages = { spitterAttack, patient, orderly, hazmat, chief, screamer, spitter, bomber, walker, runner, heavy, boss }

export const indoorArt = { walker: 'patient', shield: 'patient', runner: 'orderly', heavy: 'hazmat', boss: 'chief' } as const
export function atlasKey(kind: EnemyKind, indoor: boolean) {
  return indoor && Object.hasOwn(indoorArt, kind)
    ? indoorArt[kind as keyof typeof indoorArt] : kind === 'shield' ? 'walker' : kind
}

type Atlas = keyof typeof atlasFrames

export class EnemyArt {
  private readonly frames = new Map<Atlas, Texture[]>()
  private readonly supports = new Map<Texture, Support[]>()

  private textures(kind: Atlas) {
    const cached = this.frames.get(kind)
    if (cached) return cached
    // 加载时共用一块临时画布，每个死亡帧只读一次。镜内外共用支撑点。
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const source = Assets.get<Texture>(enemyImages[kind]).source
    const frames = atlasFrames[kind].map(([x, y, width, height, headCenter], index) => {
      const texture = new Texture({
        source, frame: new Rectangle(x, y, width, height),
        defaultAnchor: { x: headCenter / width, y: 1 },
      })
      if (index >= fallStart) {
        if (canvas.width < width) canvas.width = width
        if (canvas.height < height) canvas.height = height
        ctx.clearRect(0, 0, width, height)
        ctx.drawImage(source.resource, x, y, width, height, 0, 0, width, height)
        const pixels = ctx.getImageData(0, 0, width, height).data
        this.supports.set(texture, lowerEdge(pixels, width, height, headCenter))
      }
      return texture
    })
    this.frames.set(kind, frames)
    return frames
  }

  prepare(kinds: readonly EnemyKind[], indoor: boolean) {
    for (const kind of kinds) {
      this.textures(atlasKey(kind, indoor))
      if (kind === 'spitter') this.textures('spitterAttack')
    }
  }

  clear() {
    for (const frames of this.frames.values()) for (const texture of frames) texture.destroy()
    this.frames.clear()
    this.supports.clear()
  }

  // 精灵按一个单位的高度创建，pose 再按投影后的高度缩放。
  create(kind: EnemyKind) {
    const root = new Container()
    const body = new Sprite()
    const shadow = new Sprite(body.texture)
    const contact = new Sprite(softLightTexture)
    contact.anchor.set(.5)
    shadow.tint = 0x050710
    contact.tint = 0x090a0b
    root.addChild(shadow, contact, body)
    const shield = kind === 'shield' ? root.addChild(new Sprite(Assets.get<Texture>(shieldUrl))) : undefined
    if (shield) {
      shield.anchor.set(.5, 0)
      shield.setSize(.47, .71)
      shield.y = -.82
    }
    return { root, body, shield, shadow, contact }
  }

  // 选出行走、攻击、受击或倒地的画面帧，再摆放精灵。
  pose(art: EnemySprite, enemy: Enemy, x: number, y: number, height: number, light: Lighting, motion: boolean, reaction?: Reaction) {
    const { root, body } = art
    if (art.shield) {
      art.shield.visible = enemy.shield > 0 && enemy.death === null
      art.shield.tint = enemy.hit > .12 ? 0xffbb70 : enemy.shield <= 2 ? 0xbd9170 : 0xffffff
      const sway = motion ? Math.sin(enemy.age * 5 + enemy.id) : 0
      const recoil = motion ? Math.sin(Math.PI * enemy.hit / .2) : 0
      art.shield.rotation = sway * .025 + recoil * .044
      art.shield.position.set(sway * .012, -.82 + recoil * .025)
    }
    const frames = this.textures(atlasKey(enemy.kind, light.hospital || light.lab))
    const death = enemy.death
    const walk = Math.floor(enemy.age * stepRate[enemy.kind] + enemy.id * 3) % 8
    const spitting = enemy.kind === 'spitter' && enemy.progress >= acidAttack.stop
    const pose = enemy.progress === 1 ? (enemy.attack > 0.8 ? 9 : enemy.attack < 0.1 ? 10 : 0) : walk
    const fallTime = reaction?.head ? .065 : enemy.kind === 'heavy' || enemy.kind === 'boss' ? .095 : .08
    const frame = death !== null ? Math.min(frames.length - 1, fallStart + Math.floor(death / fallTime))
      : enemy.hit > 0 ? 8 + Math.floor((0.20 - enemy.hit) * 15) : pose
    const texture = spitting && death === null && !enemy.hit
      ? this.textures('spitterAttack')[spitFrame(enemy.attack)] : frames[frame]
    root.position.set(x, y)
    root.scale.set(height)
    const fade = death === null ? 1 : Math.min(1, (3 - death) / 0.65)
    const dissolve = enemy.kind === 'bomber' && death !== null ? Math.max(0, 1 - death / .14) : 1
    root.alpha = (0.82 + enemy.progress * 0.18) * fade * dissolve
    root.zIndex = y
    root.tint = light.outage ? 0xaebed1 : light.surface
    const prone = death === null ? 0 : Math.min(1, death / (fallTime * 6))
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
    body.y = death === null ? 0 : groundOffset(this.supports.get(texture)!, body.scale.x, body.scale.y, body.rotation)
    // 柔影随躯干横移，躺平后沿地面展开。减少动态效果时也跟随实际姿势。
    art.contact.position.set(body.x, -.025 * prone)
    art.contact.setSize(.52 + prone * (texture.width * scale * 1.24 - .52), .075 + .09 * prone)
    art.contact.alpha = .83
    // 最后两帧用贴近身体的轮廓暗边，避免把躺平的尸体再倒映到地面。
    const shadow = art.shadow
    shadow.texture = texture
    shadow.anchor.copyFrom(body.anchor)
    if (prone === 1) {
      shadow.position.set(body.x, body.y + .012)
      shadow.scale.copyFrom(body.scale)
      shadow.skew.x = 0
      shadow.alpha = .5
    } else {
      const cast = light.shadow * 2 * (1 - prone)
      const depth = .075 + Math.abs(cast) * .14
      shadow.position.set(body.x, 0)
      shadow.scale.set(body.scale.x, -scale * Math.hypot(cast, depth))
      shadow.skew.x = Math.atan2(cast, depth)
      shadow.alpha = (light.search ? .52 : light.outage ? .18 : .32) * (1 - .55 * prone)
    }
    body.tint = enemy.hit > .15 && (death ?? 0) < .05 ? 0xffdfc8 : enemy.chilled > 0 ? 0x86ddff : enemy.hastened ? 0xffc0e6 : enemy.armor ? 0xa5d9ff : enraged(enemy) ? 0xff8966 : 0xe6e7dc
  }
}

export type EnemySprite = ReturnType<EnemyArt['create']>
