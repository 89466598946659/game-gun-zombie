// speed：每秒前进的路程比例。damage：每次攻击对围栏的伤害。
// bounty：击杀获得的分数和补给点。height：相对普通僵尸的身高比例。
export const enemyTypes = {
  screamer: { speed: .048, hp: 3, damage: 9, bounty: 22, height: 1.02 },
  spitter: { speed: .064, hp: 3, damage: 9, bounty: 24, height: 1.09 },
  bomber: { speed: 0.066, hp: 3, damage: 25, bounty: 20, height: 1.06 },
  walker: { speed: 0.052, hp: 2, damage: 8, bounty: 10, height: 1 },
  shield: { speed: 0.048, hp: 2, damage: 12, bounty: 18, height: 1 },
  runner: { speed: 0.087, hp: 1, damage: 12, bounty: 13, height: 0.91 },
  boss: { speed: 0.039, hp: 60, damage: 32, bounty: 100, height: 1.48 },
  heavy: { speed: 0.038, hp: 5, damage: 21, bounty: 24, height: 1.2 },
}
export const acidAttack = { stop: .38, flight: .75 }
// 到达攻击位置后，每次攻击所需的蓄力秒数。
export const attackSeconds = { screamer: 2, spitter: 3.6, bomber: 1.2, shield: 2, walker: 2, runner: 1.5, heavy: 2.6, boss: 2.5 }
export type EnemyKind = keyof typeof enemyTypes
