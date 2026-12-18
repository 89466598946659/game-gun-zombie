export const maps = [
  { id: 'quarry', name: '废弃采石场', rule: '经典防守，每五波在雷暴中迎战监工。' },
  { id: 'forest', name: '森林公路', rule: '浓雾遮挡远敌。点按探照灯或按 L，优先击退橙色自爆者。' },
  { id: 'city', name: '城市街道', rule: '尸潮更加密集。射击红色油桶，引爆附近的自爆者。' },
  { id: 'hospital', name: '废弃医院', rule: '跑者密集。停电时点备用电源或按 L，优先击退紫衣尖叫者。' },
  { id: 'lab', name: '地下实验室', rule: '警报后两侧培养舱破裂。开镜击退绿色喷吐者，阻止远程攻击。' },
] as const
export type MapId = typeof maps[number]['id']
export const labPods = { lanes: [-.94, .94], progress: .27, warning: 2 } as const
export const lampDuration = 5
export const lampCooldown = 10
