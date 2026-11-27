/**
 * 打单文件 exe。
 *
 * Node 26 的 `--build-sea` 把入口当 **CommonJS** 跑，且 SEA 里不能用动态 import
 * （会被当成内置模块名而报错）。所以工程里不能有顶层 await——启动逻辑都收在
 * index.js 的 boot() 里，这样就能直接用 esbuild 打成一份 CJS 塞进 exe。
 *
 * 产物：dist/cuko-provider-capy.exe
 * 运行时数据落在 exe 旁边的 cuko-api-provider-capy-data/。
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const DIST = path.join(ROOT, 'dist')
fs.rmSync(DIST, { recursive: true, force: true })
fs.mkdirSync(DIST, { recursive: true })

console.log('[1/3] esbuild 打包为 CJS …')
execSync([
  'npx --yes esbuild@0.25.0 index.js',
  '--bundle --platform=node --format=cjs --target=node22',
  '--outfile=' + JSON.stringify(path.join(DIST, 'app.cjs')),
  '--log-level=warning',
].join(' '), { cwd: ROOT, stdio: 'inherit' })

console.log('[2/3] 收集 ui 资源 …')
const assets = {}
const uiDir = path.join(ROOT, 'ui')
for (const name of fs.readdirSync(uiDir)) {
  const full = path.join(uiDir, name)
  if (fs.statSync(full).isFile()) assets['ui/' + name] = full
}
const assetDir = path.join(uiDir, 'assets')
if (fs.existsSync(assetDir)) {
  for (const name of fs.readdirSync(assetDir)) {
    const full = path.join(assetDir, name)
    if (fs.statSync(full).isFile()) assets['ui/assets/' + name] = full
  }
}

const seaConfig = {
  main: path.join(DIST, 'app.cjs'),
  output: path.join(DIST, 'cuko-provider-capy.exe'),
  disableExperimentalSEAWarning: true,
  assets,
}
const configPath = path.join(DIST, 'sea-config.json')
fs.writeFileSync(configPath, JSON.stringify(seaConfig, null, 2), 'utf8')

console.log('[3/3] 生成 exe …')
execSync('node --build-sea=' + JSON.stringify(configPath), { cwd: ROOT, stdio: 'inherit' })
console.log('完成: ' + seaConfig.output + ' (' + (fs.statSync(seaConfig.output).size / 1024 / 1024).toFixed(0) + ' MB)')
