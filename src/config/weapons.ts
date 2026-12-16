// capacity：弹匣容量。recover / reload：射击间隔和换弹秒数。price：补给点价格。
// scopeZoom：开镜倍率。kick：画面后坐力倍率。
// 数组顺序与 1-3 键、武器图片和枪声保持一致。
export const weapons = [
  { name: '巡逻卡宾枪', capacity: 10, damage: 1, recover: 0.24, reload: 1.05, price: 0, scopeZoom: 2.25, kick: 1 },
  { name: '连发步枪', capacity: 18, damage: 1, recover: 0.15, reload: 1.3, price: 55, scopeZoom: 1.75, kick: 0.68 },
  { name: '重型狙击枪', capacity: 5, damage: 3, recover: 0.58, reload: 1.5, price: 75, scopeZoom: 3.5, kick: 1.55 },
] as const
