import { Assets, type Texture } from 'pixi.js'
import { enemyTypes, attackSeconds, type EnemyKind } from './config/enemies'
import { atlasFrames, enemyImages, shieldUrl } from './enemy-art'

const entries = {
  walker: ['普通僵尸', '近战', '沿路缓慢逼近，抵达围栏后会连续攻击。成群靠近时，前排会挡住后面的目标。', '用卡宾枪瞄准头部，一发就能击倒。跑者冲上来时，先转火跑者。'],
  runner: ['跑者', '突袭', '移动最快，贴近围栏后只需 1.5 秒就能打出第一击。', '瞄准躯干即可一枪击倒。遇到多只跑者时，先打离围栏最近的。'],
  heavy: ['重型僵尸', '重击', '步伐缓慢，能扛住多次命中。每次重击都能打掉未加固防线约五分之一的耐久。', '趁它还在远处，用重型狙击枪打头。近身时可用霰弹枪集中命中躯干。'],
  shield: ['持盾者', '防护', '盾牌有 4 点耐久，挡住对身体的射击，头部始终露在盾外。', '直接瞄准头部，或用狙击枪一发破盾。手雷爆炸也能绕过盾牌。'],
  bomber: ['自爆者', '范围爆炸', '胸口泛橙光，靠近围栏后蓄力自爆。提前击倒它，爆炸会对附近敌人造成 5 点伤害。', '等它走进尸群再引爆，还能点燃油桶。别等它贴近围栏才换弹。'],
  screamer: ['尖叫者', '群体加速', '让附近其他种类的僵尸加快 45% 的移动速度。多只尖叫者的效果不会叠加。', '看到紫衣尖叫者带着一群跑者时，优先击倒它，让尸群慢下来。'],
  spitter: ['喷吐者', '远程酸液', '走完 38% 的路程就停下，反复向围栏喷射酸液。已经飞出的酸液不会随它死亡而消失。', '留意远处停步、嘴部发亮的目标。趁它蓄力时开镜击倒。'],
  boss: ['监工', '首领', '随机获得铁甲、号令或猛攻。生命降到一半时狂暴，移动和攻击速度提高 65%。', '铁甲要先破甲，号令会让附近敌人加速，猛攻会缩短蓄力。留好时停，在它狂暴时集中火力。'],
} satisfies Record<EnemyKind, [string, string, string, string]>

const indoorArt = { walker: 'patient', shield: 'patient', runner: 'orderly', heavy: 'hazmat', boss: 'chief' } as const

// 只在切换条目时从战斗图集取首帧，不启动独立的动画循环。
function portrait(canvas: HTMLCanvasElement, kind: EnemyKind, indoor: boolean) {
  const art = indoor && Object.hasOwn(indoorArt, kind)
    ? indoorArt[kind as keyof typeof indoorArt] : kind === 'shield' ? 'walker' : kind
  const [x, y, w, h, pivot] = atlasFrames[art][0]
  const ctx = canvas.getContext('2d')!
  const image = (url: string) => Assets.get<Texture>(url).source.resource
  // 室内外图集的原始分辨率不同。统一脚底基线，按同一比例缩放身体、轴心和盾牌。
  const scale = Math.min((canvas.height - 16) / h, (canvas.width - 8) / w)
  const left = (canvas.width - w * scale) / 2
  const top = canvas.height - 6 - h * scale
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  ctx.translate(left, top)
  ctx.scale(scale, scale)
  ctx.drawImage(image(enemyImages[art]), x, y, w, h, 0, 0, w, h)
  if (kind === 'shield') ctx.drawImage(image(shieldUrl), pivot - h * .235, h * .18, h * .47, h * .71)
  ctx.restore()
  canvas.setAttribute('aria-label', entries[kind][0] + (indoor ? '室内造型' : ''))
}

export function setupGuide(dialog: HTMLDialogElement, isIndoor: () => boolean) {
  const roster = dialog.querySelector<HTMLElement>('#roster')!
  const canvas = dialog.querySelector('canvas')!
  const guise = dialog.querySelector<HTMLButtonElement>('#guise')!
  const kinds = Object.keys(entries) as EnemyKind[]
  let selected: EnemyKind = 'walker'
  let indoor = false
  function show(kind: EnemyKind) {
    selected = kind
    const [name, role, behavior, tactic] = entries[kind]
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(kinds[i] === kind)))
    dialog.querySelector('h3')!.textContent = name
    dialog.querySelector('#guide-role')!.textContent = 'NO. 0' + (kinds.indexOf(kind) + 1) + '　/　' + role
    dialog.querySelector('#behavior')!.textContent = behavior
    dialog.querySelector('#tactic')!.textContent = tactic
    const { hp, damage } = enemyTypes[kind]
    const stats = [hp, damage, attackSeconds[kind] + ' 秒']
    dialog.querySelectorAll('dd').forEach((node, i) => node.textContent = String(stats[i]))
    guise.hidden = !Object.hasOwn(indoorArt, kind)
    guise.textContent = indoor ? '查看室外造型' : '查看室内造型'
    portrait(canvas, kind, indoor && !guise.hidden)
  }
  const buttons = kinds.map((kind, i) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.index = '0' + (i + 1)
    button.textContent = entries[kind][0]
    button.onclick = () => show(kind)
    roster.append(button)
    return button
  })
  guise.onclick = () => {
    indoor = !indoor
    show(selected)
  }
  return () => {
    indoor = isIndoor()
    show(selected)
    dialog.showModal()
    dialog.scrollTop = 0
  }
}
