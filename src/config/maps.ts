export const maps = [
  { id: 'quarry', name: '废弃采石场', rule: '经典防守，每五波在雷暴中迎战监工。' },
  { id: 'forest', name: '森林公路', rule: '浓雾遮挡远敌。点按探照灯或按 L，优先击退橙色自爆者。' },
  { id: 'city', name: '城市街道', rule: '尸潮更加密集。射击红色油桶，引爆附近的自爆者。' },
  { id: 'hospital', name: '废弃医院', rule: '跑者密集。停电时点备用电源或按 L，优先击退紫衣尖叫者。' },
  { id: 'lab', name: '地下实验室', rule: '两组培养舱先后破裂。开镜击退绿色喷吐者，阻止远程攻击。' },
] as const
export type MapId = typeof maps[number]['id']
export const podWarningTime = 2
export const lampDuration = 5
export const lampCooldown = 10

// 仅培养舱敌人从途中入场。节点为 [前进进度, 距中线的横向距离]，左右镜像。
export type Approach = readonly (readonly [number, number])[]
export const approaches = {
  pod: [[.27, .94], [.48, .59]],
  rearPod: [[.13, .77], [.36, .38]],
} as const satisfies Record<string, Approach>
