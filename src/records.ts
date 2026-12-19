import { medals } from './config/gameplay.ts'
import { maps } from './config/maps.ts'
import type { Game, WaveResult } from './game.ts'

const scoreKey = 'outpost-07.high-score'
const waveKey = 'outpost-07.endless-wave'
const careerKey = 'outpost-07.career-v1'
type Store = Pick<Storage, 'getItem' | 'setItem'>

function counter(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0
}

function read(store: Store, key: string) {
  try { return store.getItem(key) } catch { return null }
}

function readCareer(store: Store) {
  let saved
  try { saved = JSON.parse(read(store, careerKey) ?? 'null') } catch { saved = null }
  const wins = counter(saved?.wins)
  // 旧存档只有采石场，历史通关次数再多也只解锁下一张图。
  const cleared = Number.isInteger(saved?.cleared) && saved.cleared >= 0 && saved.cleared <= maps.length
    ? Number(saved.cleared) : Number(wins > 0)
  return {
    wins, cleared, streak: counter(saved?.streak),
    earned: medals.map((_, i) => Array.isArray(saved?.earned) && saved.earned[i] === true),
  }
}

// 延迟访问 localStorage，部分浏览器在读取属性时就会抛出异常。
const browserStore: Store = {
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
}

export function createRecords(store: Store = browserStore) {
  let best = counter(Number(read(store, scoreKey)))
  let bestWave = counter(Number(read(store, waveKey)))
  const career = readCareer(store)
  const settled = new WeakSet<WaveResult>()

  function write(key: string, value: string) {
    try { store.setItem(key, value) } catch {
      // 禁止存储或空间不足时，内存中的进度仍可用。
    }
  }

  function saveScore(game: Game) {
    if (game.endless || counter(game.score) <= best) return
    best = game.score
    write(scoreKey, String(best))
  }

  function saveWave(game: Game) {
    const result = game.results.at(-1)
    // 同一份战报即使被界面多次展示也只结算一次，不阻止旧波次回收。
    if (!result || settled.has(result)) return
    settled.add(result)
    if (game.endless) {
      if (result.cleared && game.wave + 1 > bestWave) {
        bestWave = game.wave + 1
        write(waveKey, String(bestWave))
      }
      return
    }
    if (result.medal) career.earned[game.wave] = true
    if (game.phase === 'won') {
      career.wins = Math.min(Number.MAX_SAFE_INTEGER, career.wins + 1)
      if (maps[career.cleared]?.id === game.map) career.cleared++
    }
    career.streak = Math.max(career.streak, result.bestStreak)
    write(careerKey, JSON.stringify(career))
  }

  return {
    get best() { return best },
    get bestWave() { return bestWave },
    get career(): Readonly<typeof career> { return career },
    saveScore, saveWave,
  }
}

export type Records = ReturnType<typeof createRecords>
