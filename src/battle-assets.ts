import { Assets, type Texture } from 'pixi.js'
import { barricadeUrl } from './barricade'
import { backgrounds, drumUrl, podUrl } from './map-art'
import { enemyImages, atlasKey, shieldUrl } from './enemy-art'
import { muzzleUrl, weaponImages } from './weapon-art'
import { explosionUrl } from './explosion'
import type { EnemyKind, Game } from './game'
import type { MapId } from './config/maps'

// 与图鉴、地图和 CSS 使用相同的同源图片请求模式。
Assets.setPreferences({ preferCreateImageBitmap: false, crossOrigin: null })

export function waveAssets(map: MapId, roster: readonly EnemyKind[]) {
  const indoor = map === 'hospital' || map === 'lab'
  const urls = new Set<string>()
  for (const kind of roster) {
    urls.add(enemyImages[atlasKey(kind, indoor)])
    if (kind === 'shield') urls.add(shieldUrl)
    if (kind === 'spitter') urls.add(enemyImages.spitterAttack)
  }
  return [...urls]
}

export function deploymentAssets(game: Game) {
  const { map, plan } = game
  // 极速增援由计时器驱动，不能在倒计时期间等待网络。
  const roster: EnemyKind[] = game.rapid ? ['walker', 'runner', 'heavy', 'shield', 'boss'] : plan.roster
  if (game.rapid && map !== 'quarry') roster.push('bomber')
  if (game.rapid && plan.indoor) roster.push('screamer', 'spitter')
  const urls = [backgrounds[map], barricadeUrl, muzzleUrl, explosionUrl, ...weaponImages, ...waveAssets(map, roster)]
  if (map === 'city') urls.push(drumUrl)
  if (map === 'lab') urls.push(podUrl)
  return { urls, roster }
}

const scoped = new Set([...Object.values(backgrounds), ...Object.values(enemyImages), podUrl, drumUrl, shieldUrl])
const wanted = new Set<string>()
let cleanup = Promise.resolve()

function release(urls: string[]) {
  if (!urls.length) return
  cleanup = cleanup.then(() => Assets.unload(urls)).catch(error => console.warn('旧地图纹理释放失败', error))
}

// 预载和正式部署共用 Pixi 缓存。失败的纹理可在下一次部署时重试。
export async function loadTextures(urls: string[], progress?: (fraction: number) => void) {
  for (const url of urls) wanted.add(url)
  await cleanup
  let done = 0
  const results = await Promise.allSettled(urls.map(async url => {
    if (!wanted.has(url)) return
    await Assets.load<Texture>(url)
    // 切图或取消后才返回的慢请求也要释放。
    if (scoped.has(url) && !wanted.has(url)) release([url])
    progress?.(++done / urls.length)
  }))
  const failure = results.find(result => result.status === 'rejected')
  if (failure) throw failure.reason
}

// 调用前须解除场景和对象池对旧纹理的引用。常驻武器和特效由渲染器复用。
export function retainDeployment(urls: string[]) {
  wanted.clear()
  for (const url of urls) wanted.add(url)
  release([...scoped].filter(url => !wanted.has(url) && Assets.cache.has(url)))
}
