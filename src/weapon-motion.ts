// 时间按开火时实际射击间隔计算，加速强化下也能在下一发前完成上膛。
export const pump = { pull: .27, eject: .44, lock: .68 }

function ease(value: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return t * t * (3 - 2 * t)
}

export function pumpPosition(progress: number) {
  return ease(progress, pump.pull, pump.eject) - ease(progress, .5, pump.lock)
}

export function recoilAt(age: number, index: number) {
  const decay = [16, 21, 10, 12][index]
  if (age > .55) return 0
  return (1 - Math.exp(-150 * (age + .004))) * Math.exp(-decay * age)
}

// 先侧倾，再在装入时产生短促的回弹，最后回到瞄准位置。
export function reloadMotion(t: number, shotgun: boolean) {
  const dip = ease(t, 0, .29) - ease(t, .73, 1)
  const seat = shotgun ? Math.sin(t * Math.PI * 6) * dip : Math.sin(Math.PI * ease(t, .49, .65))
  return { dip, seat }
}
