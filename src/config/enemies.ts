export const enemyTypes = {
  walker: { speed: 0.052, hp: 2, damage: 8, bounty: 10, height: 1 },
  runner: { speed: 0.087, hp: 1, damage: 12, bounty: 13, height: 0.91 },
  boss: { speed: 0.039, hp: 60, damage: 32, bounty: 100, height: 1.48 },
  heavy: { speed: 0.038, hp: 5, damage: 21, bounty: 24, height: 1.2 },
}
export const attackSeconds = { walker: 2, runner: 1.5, heavy: 2.6, boss: 2.5 }
export type EnemyKind = keyof typeof enemyTypes
