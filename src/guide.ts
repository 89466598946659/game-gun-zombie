import { enemyTypes, attackSeconds, type EnemyKind } from './config/enemies'
import { atlasFrames, enemyImages, shieldUrl, indoorArt, atlasKey } from './enemy-art'
import { weapons, scatter, shotgunIndex } from './config/weapons'
import { weaponPreview } from './weapon-art'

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

// 图鉴只解码选中的原图，不创建或长期持有战斗纹理。
async function picture(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

async function portrait(canvas: HTMLCanvasElement, kind: EnemyKind, indoor: boolean, current: () => boolean) {
  const art = atlasKey(kind, indoor)
  const [body, shield] = await Promise.all([picture(enemyImages[art]), kind === 'shield' ? picture(shieldUrl) : undefined])
  if (!current()) return
  const [x, y, w, h, pivot] = atlasFrames[art][0]
  const ctx = canvas.getContext('2d')!
  // 室内外图集的原始分辨率不同。统一脚底基线，按同一比例缩放身体、轴心和盾牌。
  const scale = Math.min((canvas.height - 16) / h, (canvas.width - 8) / w)
  const left = (canvas.width - w * scale) / 2
  const top = canvas.height - 6 - h * scale
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  ctx.translate(left, top)
  ctx.scale(scale, scale)
  ctx.drawImage(body, x, y, w, h, 0, 0, w, h)
  if (shield) ctx.drawImage(shield, pivot - h * .235, h * .18, h * .47, h * .71)
  ctx.restore()
  canvas.setAttribute('aria-label', entries[kind][0] + (indoor ? '室内造型' : ''))
}

export function setupGuide(dialog: HTMLDialogElement, isIndoor: () => boolean) {
  const categories = dialog.querySelectorAll<HTMLButtonElement>('.guide-switch button')
  const enemies = dialog.querySelector<HTMLElement>('#enemy-guide')!
  const arsenal = dialog.querySelector<HTMLElement>('#arsenal')!
  const openGuns = setupArsenal(arsenal)
  for (const tab of categories) {
    tab.onclick = () => {
      const guns = tab.getAttribute('aria-controls') === arsenal.id
      if (guns) openGuns()
      else show(selected)
      enemies.hidden = guns
      arsenal.hidden = !guns
      categories.forEach(button => button.setAttribute('aria-pressed', String(button === tab)))
      dialog.scrollTop = 0
    }
  }
  const roster = enemies.querySelector<HTMLElement>('#roster')!
  const canvas = dialog.querySelector('canvas')!
  const guise = dialog.querySelector<HTMLButtonElement>('#guise')!
  const kinds = Object.keys(entries) as EnemyKind[]
  let selected: EnemyKind = 'walker'
  let indoor = false
  let request = 0
  function show(kind: EnemyKind) {
    selected = kind
    const [name, role, behavior, tactic] = entries[kind]
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(kinds[i] === kind)))
    enemies.querySelector('h3')!.textContent = name
    dialog.querySelector('#guide-role')!.textContent = 'NO. 0' + (kinds.indexOf(kind) + 1) + '　/　' + role
    dialog.querySelector('#behavior')!.textContent = behavior
    dialog.querySelector('#tactic')!.textContent = tactic
    const { hp, damage } = enemyTypes[kind]
    const stats = [hp, damage, attackSeconds[kind] + ' 秒']
    enemies.querySelectorAll('dd').forEach((node, i) => node.textContent = String(stats[i]))
    guise.hidden = !Object.hasOwn(indoorArt, kind)
    guise.textContent = indoor ? '查看室外造型' : '查看室内造型'
    const id = ++request
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    canvas.setAttribute('aria-label', name + '加载中')
    ctx.fillStyle = '#b7c9d1'
    ctx.font = '15px sans-serif'
    ctx.fillText('加载中…', 100, 175)
    const current = () => request === id && dialog.open && !enemies.hidden
    void portrait(canvas, kind, indoor && !guise.hidden, current).catch(() => {
      if (!current()) return
      canvas.setAttribute('aria-label', name + '图片加载失败')
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.fillText('图片加载失败，请重新选择', 40, 175)
    })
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
    dialog.showModal()
    if (enemies.hidden) openGuns()
    else show(selected)
    dialog.scrollTop = 0
  }
}

const gunNotes = {
  巡逻卡宾枪: ['均衡点射', '开局自带，换弹最快。单发伤害不高，但一次爆头就能击倒普通僵尸。', '中距离点射普通僵尸的头部。跑者只需一枪，瞄准躯干更稳。'],
  连发步枪: ['持续火力', '弹匣最大，射击间隔最短。按住鼠标左键可连续开火，也容易打空弹匣。', '遇到成群跑者时，沿前排短促连射。趁两批敌人的空档换弹。'],
  重型狙击枪: ['远程精射', '开镜倍率最高，能一枪打碎盾牌。弹匣小，连续两枪之间需要更久。', '优先开镜处理远处的喷吐者和尖叫者。对付重型僵尸，瞄准头部可一枪击倒。'],
  泵动霰弹枪: ['近距击退', `每枪散射 ${scatter.length} 枚弹丸，可同时命中多个目标。距离越近，越容易让多枚弹丸命中同一只。`, '瞄准逼近围栏的尸群。命中近处非首领敌人的身体可以击退它，打断攻击蓄力。'],
} satisfies Record<typeof weapons[number]['name'], [string, string, string]>

function setupArsenal(panel: HTMLElement) {
  const list = panel.querySelector('#gun-list')!
  const preview = panel.querySelector('#gun-preview')!
  function select(index: number) {
    const gun = weapons[index]
    const [role, trait, tip] = gunNotes[gun.name]
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)))
    preview.replaceChildren(weaponPreview(index))
    panel.querySelector('#gun-role')!.textContent = `NO. 0${index + 1}　/　${role}`
    panel.querySelector('h3')!.textContent = gun.name
    panel.querySelector('#gun-trait')!.textContent = trait
    panel.querySelector('#gun-tip')!.textContent = tip
    const stats = [
      index === shotgunIndex ? `${gun.damage} × ${scatter.length}` : gun.damage,
      `${gun.capacity} 发`, `${gun.scopeZoom} 倍`, `${gun.recover} 秒`, `${gun.reload} 秒`,
      gun.price ? `${gun.price} 补给点` : '初始装备',
    ]
    panel.querySelectorAll('dd').forEach((node, i) => node.textContent = String(stats[i]))
  }
  const buttons = weapons.map((gun, index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = gun.name
    button.onclick = () => select(index)
    list.append(button)
    return button
  })
  return () => { if (!preview.childElementCount) select(0) }
}
