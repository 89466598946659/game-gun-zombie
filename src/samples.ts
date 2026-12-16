const files = import.meta.glob<string>('../assets/audio/*.mp3', { eager: true, query: '?url', import: 'default' })

// 循环音文件的首尾各补了一段循环内容，用来掩盖 MP3 编码延迟造成的接缝。
export const loopPadding = 0.25

export interface Sample { buffer: AudioBuffer, start: number }

async function read(url: string) {
  if (!url.startsWith('data:')) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response.arrayBuffer()
  }
  // 单文件版本可能在禁用 fetch 的 WebView 中运行，内联数据也会受限。
  const binary = atob(url.slice(url.indexOf(',') + 1))
  return Uint8Array.from(binary, char => char.charCodeAt(0)).buffer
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

  async load() {
    // 离线音频上下文可以在首次点击解锁声音之前完成解码。
    const decoder = new OfflineAudioContext(1, 1, 44100)
    await Promise.all(Object.entries(files).map(async ([path, url]) => {
      const name = path.slice(path.lastIndexOf('/') + 1, -'.mp3'.length)
      try {
        const buffer = await decoder.decodeAudioData(await read(url))
        const group = name.replace(/-\d+$/, '')
        this.groups.set(group, [...this.groups.get(group) ?? [], { buffer, start: onset(buffer) }])
      } catch (error) {
        console.warn(`音效 ${name} 加载失败，使用合成音`, error)
      }
    }))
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
