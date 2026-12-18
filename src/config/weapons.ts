// capacity：弹匣容量。recover / reload：射击间隔和换弹秒数。price：补给点价格。
// scopeZoom：开镜倍率。kick：画面后坐力倍率。
// 数组顺序与 1-4 键、武器图片和枪声保持一致。
export const weapons = [
  { name: '巡逻卡宾枪', capacity: 10, damage: 1, recover: 0.24, reload: 1.05, price: 0, scopeZoom: 2.25, kick: 1 },
  { name: '连发步枪', capacity: 18, damage: 1, recover: 0.15, reload: 1.3, price: 55, scopeZoom: 1.75, kick: 0.68 },
  { name: '重型狙击枪', capacity: 5, damage: 3, recover: 0.58, reload: 1.5, price: 75, scopeZoom: 3.5, kick: 1.55 },
  { name: '泵动霰弹枪', capacity: 6, damage: 1, recover: .82, reload: 2.1, price: 105, scopeZoom: 1.4, kick: 1.9 },
] as const

export const shotgunIndex = 3
// 中心一发，内圈三发，外圈五发。以画布高度为基准，近处目标会接住更多弹丸。
export const scatter = [{ x: 0, y: 0 }]
for (const [count, radius] of [[3, .034], [5, .073]]) {
  for (let i = 0; i < count; i++) {
    const angle = 2 * Math.PI * i / count + radius * 10
    scatter.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * .78 })
  }
}
