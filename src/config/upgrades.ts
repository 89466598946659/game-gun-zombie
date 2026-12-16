// 价格以补给点计，每级对应一个价格。step 是每级增加的百分比。
export const repairCost = 30
export const upgrades = {
  armor: { name: '加固围栏', prices: [95, 165], step: 15 },
  obstacle: { name: '减速障碍', prices: [80, 145], step: 20 },
} as const
export type Upgrade = keyof typeof upgrades
// 敌人走过这个路程比例之后，障碍才开始减速。
export const obstacleStart = 0.7
export const repairAmount = 25
