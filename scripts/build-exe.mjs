/**
 * 打 Windows 单文件 exe（Node SEA）。
 *
 * 完全对齐参考项目 cuko-api-quick/scripts/build-exe.mjs 的做法：
 *   1. esbuild 打成单个 **ESM** 文件
 *   2. SEA 配置里写 `mainFormat: 'module'` —— 没有这一项，Node 会把入口当 CJS 跑，
 *      于是顶层 await / import.meta 全都不行（我为此绕了很多弯路）
 *   3. --build-sea 注入 node 二进制
 *
 * 不加管理员清单：参考项目也没有，普通权限就能正常打开浏览器。
 *
 * 产物：dist/cuko-provider-capy.exe
 * 运行时数据落在 exe 旁边的 cuko-api-provider-capy-data/。
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const BUILD = path.join(ROOT, 'build')
const DIST = path.join(ROOT, 'dist')
const BUNDLE = path.join(BUILD, 'sea-main.mjs')
const SEA_CONFIG = path.join(BUILD, 'sea-config.json')
const EXE = path.join(DIST, 'cuko-provider-capy.exe')

for (const dir of [BUILD, DIST]) fs.rmSync(dir, { recursive: true, force: true })
fs.mkdirSync(BUILD, { recursive: true })
fs.mkdirSync(DIST, { recursive: true })

const appVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version
console.log('[1/3] esbuild 打包为 ESM …（版本 ' + appVersion + '）')
execSync([
  'npx --yes esbuild@0.25.0 index.js',
  '--bundle --platform=node --format=esm --target=node22',
  '--define:__APP_VERSION__=' + JSON.stringify(JSON.stringify(appVersion)),
  '--outfile=' + JSON.stringify(BUNDLE),
  '--log-level=warning',
].join(' '), { cwd: ROOT, stdio: 'inherit' })
console.log('  bundle: ' + (fs.statSync(BUNDLE).size / 1024).toFixed(0) + ' KB')

console.log('[2/3] 收集 ui 资源 …')
const assets = {}
for (const name of fs.readdirSync(path.join(ROOT, 'ui'))) {
  const full = path.join(ROOT, 'ui', name)
  if (fs.statSync(full).isFile()) assets['ui/' + name] = full
}
const assetDir = path.join(ROOT, 'ui', 'assets')
if (fs.existsSync(assetDir)) {
  for (const name of fs.readdirSync(assetDir)) {
    const full = path.join(assetDir, name)
    if (fs.statSync(full).isFile()) assets['ui/assets/' + name] = full
  }
}

fs.writeFileSync(SEA_CONFIG, JSON.stringify({
  main: BUNDLE,
  mainFormat: 'module',
  output: EXE,
  disableExperimentalSEAWarning: true,
  assets,
}, null, 2), 'utf8')

console.log('[3/3] 生成 exe …')
execSync('node --build-sea=' + JSON.stringify(SEA_CONFIG), { cwd: ROOT, stdio: 'inherit' })
console.log('完成: ' + EXE + ' (' + (fs.statSync(EXE).size / 1024 / 1024).toFixed(1) + ' MB)')
