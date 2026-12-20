// 价格以补给点计，每级对应一个价格。steps 是每级增加的百分比。
// 战役只开放前两级。无尽生存后期补给点富余，再开放两级，效果减半以免围栏过强。
export const repairCost = 30
export const upgrades = {
  armor: { name: '加固围栏', prices: [95, 165, 320, 520], steps: [15, 15, 10, 10] },
  obstacle: { name: '减速障碍', prices: [80, 145, 280, 460], steps: [20, 20, 10, 10] },
} as const
export type Upgrade = keyof typeof upgrades
export const campaignUpgradeLevel = 2

// 指定等级的累计百分比。
export function upgradeEffect(key: Upgrade, level: number) {
  return upgrades[key].steps.slice(0, level).reduce((total, step) => total + step, 0)
}
// 敌人走过这个路程比例之后，障碍才开始减速。
export const obstacleStart = 0.7
export const repairAmount = 25
