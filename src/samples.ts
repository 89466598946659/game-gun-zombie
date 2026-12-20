const files = import.meta.glob<string>('../assets/audio/*.mp3', { eager: true, query: '?url', import: 'default' })

// 循环音文件的首尾各补了一段循环内容，用来掩盖 MP3 编码延迟造成的接缝。
export const loopPadding = 0.25

export interface Sample { buffer: AudioBuffer, start: number }

async function read(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.arrayBuffer()
}

// 有些解码器会保留编码延迟，因此需要找到声音真正开始的位置。
function onset(buffer: AudioBuffer) {
  const data = buffer.getChannelData(0)
  let peak = 0
  for (const value of data) peak = Math.max(peak, Math.abs(value))
  const first = data.findIndex(value => Math.abs(value) > peak * 0.02)
  return Math.max(0, first / buffer.sampleRate - 0.002)
}

// 录音按文件名分组：step-1.mp3 和 step-2.mp3 都是 step 的变体。
export class Samples {
  private groups = new Map<string, Sample[]>()
  private last = new Map<string, Sample>()

  private beginBattle!: () => void
  private readonly battle = new Promise<void>(resolve => { this.beginBattle = resolve })

  loadBattle() { this.beginBattle() }

  async load(onLoopsReady: () => void) {
    // 离线音频上下文可以在首次点击解锁声音之前完成解码。
    const decoder = new OfflineAudioContext(1, 1, 44100)
    // 先取首次操作和战斗常用的录音。限制下载与解码的总并发，避免同时抢占主线程和网络。
    const priority = ['click', 'music-loop', 'start', 'shot-carbine', 'hit-head', 'reload-out', 'reload-in', 'wind-loop', 'rain-loop']
    const queue = Object.entries(files).map(([path, url]) => ({
      name: path.slice(path.lastIndexOf('/') + 1, -'.mp3'.length), url,
    }))
    const rank = (name: string) => {
      const index = priority.indexOf(name)
      return index < 0 ? priority.length : index
    }
    queue.sort((a, b) => rank(a.name) - rank(b.name))
    let loopsLeft = queue.filter(item => item.name.endsWith('-loop') && item.name !== 'music-loop').length
    const worker = async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const { name, url } = item
        if (name !== 'click' && name !== 'music-loop') await this.battle
        try {
          const buffer = await decoder.decodeAudioData(await read(url))
          const group = name.replace(/-\d+$/, '')
          this.groups.set(group, [...this.groups.get(group) ?? [], { buffer, start: onset(buffer) }])
        } catch (error) {
          console.warn(`音效 ${name} 加载失败，使用合成音`, error)
        }
        // 首页音乐和战斗环境音各就绪一次，不等待其他短音效。
        if (name === 'music-loop' || (name.endsWith('-loop') && --loopsLeft === 0)) onLoopsReady()
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker))
  }

  // 随机返回一个变体，避免连续重复。返回 undefined 时由调用方合成声音。
  pick(name: string) {
    const group = this.groups.get(name)
    if (!group) return
    const choices = group.length > 1 ? group.filter(sample => sample !== this.last.get(name)) : group
    const sample = choices[Math.floor(Math.random() * choices.length)]
    this.last.set(name, sample)
    return sample
  }
}
