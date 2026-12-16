export const repairCost = 30
export const upgrades = {
  armor: { name: '加固围栏', prices: [95, 165], step: 15 },
  obstacle: { name: '减速障碍', prices: [80, 145], step: 20 },
} as const
export type Upgrade = keyof typeof upgrades
export const obstacleStart = 0.7
export const repairAmount = 25
