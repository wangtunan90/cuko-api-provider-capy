/**
 * 生成免安装便携包（dist/portable）。
 *
 * 为什么不只发单文件 exe：
 *   1. 杀软对自制 exe 误报率高，node.exe 是官方签名的
 *   2. 更新时只需覆盖 index.js / src，不用让用户重下 37MB
 *
 * Windows 包里带 node.exe；macOS / Linux 包要求用户自己装 node，
 * 所以只在 Windows 产物里放运行时。
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT = path.join(ROOT, 'dist', 'portable')
const NODE_EXE = 'C:\\d\\DevelopmentTools\\node\\node.exe'

fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })

// 程序文件
for (const name of ['index.js', 'package.json']) {
  fs.copyFileSync(path.join(ROOT, name), path.join(OUT, name))
}
for (const dir of ['src', 'ui']) {
  fs.cpSync(path.join(ROOT, dir), path.join(OUT, dir), { recursive: true })
}

// 三平台启动脚本
fs.writeFileSync(path.join(OUT, 'windows点击启动.bat'), [
  '@echo off',
  'chcp 65001 >nul',
  'title cuko-provider-capy',
  'cd /d "%~dp0"',
  'echo 正在启动 cuko-provider-capy ...',
  'if exist node.exe (',
  '  node.exe index.js',
  ') else (',
  '  echo 未找到 node.exe，请确认文件完整',
  ')',
  'pause',
  '',
].join('\r\n'), 'utf8')

fs.writeFileSync(path.join(OUT, 'mac点击启动.command'), [
  '#!/bin/bash',
  'cd "$(dirname "$0")" || exit 1',
  'echo "正在启动 cuko-provider-capy ..."',
  'if command -v node >/dev/null 2>&1; then',
  '  node index.js',
  'else',
  '  echo "未检测到 Node.js，请先安装：https://nodejs.org/"',
  '  echo "（macOS 也可以用 brew install node）"',
  'fi',
  'read -n 1 -s -r -p "按任意键关闭..."',
  '',
].join('\n'), 'utf8')

fs.writeFileSync(path.join(OUT, 'linux点击启动.sh'), [
  '#!/bin/bash',
  'cd "$(dirname "$0")" || exit 1',
  'echo "正在启动 cuko-provider-capy ..."',
  'if command -v node >/dev/null 2>&1; then',
  '  node index.js',
  'else',
  '  echo "未检测到 Node.js，请先安装：https://nodejs.org/"',
  '  echo "（Debian/Ubuntu: sudo apt install nodejs；Fedora: sudo dnf install nodejs）"',
  'fi',
  'read -n 1 -s -r -p "按任意键关闭..."',
  '',
].join('\n'), 'utf8')

// Windows 运行时（若存在）
if (fs.existsSync(NODE_EXE)) {
  fs.copyFileSync(NODE_EXE, path.join(OUT, 'node.exe'))
  console.log('已打包 node.exe')
} else {
  console.warn('未找到 node.exe，Windows 包需要用户自行安装 Node.js')
}

const total = fs.readdirSync(OUT, { recursive: true })
  .map((f) => path.join(OUT, f))
  .filter((f) => fs.existsSync(f) && fs.statSync(f).isFile())
  .reduce((a, f) => a + fs.statSync(f).size, 0)
console.log('完成: ' + OUT + ' (' + (total / 1024 / 1024).toFixed(1) + ' MB)')
