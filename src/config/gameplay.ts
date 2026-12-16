// 连杀允许的最长击杀间隔（秒），以及连杀带来的加分。
export const streakWindow = 3.5
export const streakBonusStep = 5
export const maxStreakBonus = 20
// 时长以秒为单位。
export const freezeDuration = 3
export const waveBonus = 15
// 爆头的额外奖励和伤害倍率。
export const criticalBonus = 5
export const criticalMultiplier = 2
// 监工血量降到一半及以下时，移动和攻击速度的倍率。
export const rageSpeed = 1.65
export const switchDelay = 0.2
// 勋章目标：命中率百分比和连杀数。
export const accuracyGoal = 80
export const streakGoal = 6

// 每波一枚勋章，按波次排列。对应的判定规则在 Game.challenge。
export const medals = [
  { name: '稳扎稳打', goal: `命中率达到 ${accuracyGoal}%` },
  { name: '势如破竹', goal: `达成 ${streakGoal} 连杀` },
  { name: '固若金汤', goal: '本波防线零损伤' },
  { name: '逆流而上', goal: '本波不用时停' },
  { name: '拒之门外', goal: '监工抵达围栏前将其击退' },
] as const
