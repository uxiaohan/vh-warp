// 把 Vite 构建产物（dist）内联成单个 HTML，供预览空间与项目同步同一份编译产物。
// 用法：先 bun x vite build，再 bun scripts/inline-preview.mjs [输出路径]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
const dist = new URL('../frontend/dist/', import.meta.url).pathname
const out = process.argv[2] || join(process.env.HOME, 'workspace/your_files/vh-warp-preview-single/vh-warp-preview.html')
let html = readFileSync(join(dist, 'index.html'), 'utf8')
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) =>
  '<style>\n' + readFileSync(join(dist, href.replace(/^\//, '')), 'utf8') + '\n</style>')
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src) =>
  '<script type="module">\n' + readFileSync(join(dist, src.replace(/^\//, '')), 'utf8').replace(/<\/script>/g, '<\\/script>') + '\n</script>')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, html)
console.log(out, html.length, 'bytes')
