// 达到上限后退出抽取池。补给类奖励可重复获得。
export const perks = {
  magazine: ['扩容弹匣', '全武器弹匣容量 +30%', 3],
  reload: ['快速换弹', '换弹时间 −20%', 3],
  rapid: ['快速射击', '射击间隔 −12%', 3],
  fort: ['加固工事', '防线上限和当前值 +20', 4],
  medic: ['战地维修', '每次守住一波恢复 10 点', 3],
  precision: ['精准猎手', '爆头伤害倍率 +0.5', 3],
  ice: ['寒冰弹', '命中后减速 35%，持续 2 秒', 1],
  refund: ['弹药回收', '爆头击杀返还一发子弹', 1],
  supply: ['战术储备', '每波开始补充一枚手雷', 1],
  time: ['时间猎手', '时停中爆头延长 0.3 秒，每波最多延长 2 秒', 1],
  frenzy: ['连杀狂热', '连杀达到 3 时射击间隔 −20%', 1],
  revive: ['最后防线', '本局首次失守时恢复 30 点防线', 1],
  shatter: ['碎冰弹', '连续命中同一目标增伤 1，搭配寒冰弹可对所有减速目标增伤', 1],
  reserves: ['应急装填', '发动时停立即装满当前弹匣，搭配扩容弹匣还会装满其他武器', 1],
  salvage: ['回收工事', '每 5 连杀恢复 4 点防线，搭配战地维修时溢出转为路障', 1],
  cache: ['应急物资', '立即获得 100 补给点', Infinity],
  cover: ['沙袋掩体', '下一波额外吸收 30 点伤害', Infinity],
  aid: ['急救补给', '恢复 30 点，溢出转为路障耐久', Infinity],
} as const
export type Perk = keyof typeof perks
export const items = {
  grenade: { name: '手雷', price: 60, limit: 3, hint: 'G 选中，再点击投掷 · 范围伤害 8' },
  barrier: { name: '临时路障', price: 80, limit: 2, hint: 'B 部署 · 本波吸收 40 点伤害' },
} as const
export type Item = keyof typeof items
