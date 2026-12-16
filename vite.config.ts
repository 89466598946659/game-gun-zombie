import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  build: {
    modulePreload: false,
    rolldownOptions: {
      output: { format: 'iife' },
      // The classic bundle has no module metadata or separately loaded chunks.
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
          // Move the bundled classic script after the UI so it can start as soon as it runs.
          const entry = page.source.match(/<script type="module"(?: crossorigin)?>([\s\S]*?)<\/script>/)
          if (!entry) this.error('Cannot find the inlined game script')
          page.source = page.source.replace(entry[0], '')
            .replace('</body>', () => `<script>${entry[1]}</script>\n  </body>`)
        },
      },
    },
  ],
})
