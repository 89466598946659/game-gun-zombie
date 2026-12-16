import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  build: {
    modulePreload: false,
    rolldownOptions: {
      output: { format: 'iife' },
      // 传统脚本没有模块元数据，也没有单独加载的代码块。
      transform: { define: { 'import.meta': '{}' } },
    },
  },
  plugins: [
    viteSingleFile(),
    {
      name: 'outpost-classic-entry',
      apply: 'build',
      enforce: 'post',
      generateBundle: {
        order: 'post',
        handler(_, bundle) {
          const page = bundle['index.html']
          if (page?.type !== 'asset' || typeof page.source !== 'string') return
          // 把打包后的传统脚本移到界面之后，脚本一执行就能启动游戏。
          const entry = page.source.match(/<script type="module"(?: crossorigin)?>([\s\S]*?)<\/script>/)
          if (!entry) this.error('Cannot find the inlined game script')
          page.source = page.source.replace(entry[0], '')
            .replace('</body>', () => `<script>${entry[1]}</script>\n  </body>`)
        },
      },
    },
  ],
})
