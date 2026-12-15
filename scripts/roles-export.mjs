#!/usr/bin/env node
// scripts/roles-export.mjs — 把 expert-orchestrator 运行时的八岗 persona（custom-experts.json）
// 导出成仓内 `roles/web-novel/*.md`（schema: expert/v1），作为可版本化的唯一真相源。
//
// 为什么要有这一步：custom-experts.json 活在 ~/.dsh 运行时里，不可 diff、不可回滚；
// 而 tooling/add.mjs 只能往 npm 包内的 library-data/curated/custom/ 写（升级会被覆盖，
// 且要发布新版本才生效）。⇒ 真相源放仓内，宿主侧走「本地目录源」入库（见 scripts/roles-install.mjs）。
//
// 红线：只读 ~/.dsh，只写仓内 roles/web-novel/；不写 ~/.dsh 任何路径；不 git。
// 退出码：0 成功 / 1 校验或读取失败 / 2 参数用法错误
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const SRC = path.join(os.homedir(), '.dsh/.agent-presets/expert-orchestrator/expert-sources/custom-experts.json')
const OUT_DIR = path.join(process.cwd(), 'roles', 'web-novel')
const DIVISIONS = new Set([
  'backend', 'frontend', 'mobile', 'infra-devops', 'data-ai', 'qa-testing', 'security',
  'product', 'design-ux', 'project-management', 'operations-growth', 'research-analysis',
  'documentation-writing', 'sales-customer', 'legal-compliance', 'other',
])

// 中文名 → 稳定 kebab id（expert/v1 的 id 必须是 ^[a-z0-9][a-z0-9-]{1,62}$）。
// 改名只改 title_zh，id 不动，免得引用断链。
const ID_MAP = {
  网文总编: ['webnovel-chief-editor', 'Web Novel Editor-in-Chief', '总编'],
  网文主笔: ['webnovel-lead-writer', 'Web Novel Lead Writer', '主笔'],
  设定圣经管理员: ['webnovel-bible-keeper', 'Setting Bible Keeper', '设定圣经'],
  网文运营: ['webnovel-operations', 'Web Novel Operations', '运营'],
  'AI 读者模拟组': ['webnovel-reader-sim', 'AI Reader Simulation Panel', '读者模拟'],
  连续性校对: ['webnovel-continuity-qa', 'Continuity Proofreader', '连续性校对'],
  网文审稿人: ['webnovel-reviewer', 'Web Novel Reviewer', '审稿'],
  去味改写: ['webnovel-humanizer', 'AI-Trace Rewriter', '去味改写'],
}

// 逐字搬运用的 description 英译只翻中文 summary，不改写、不加戏。
const SUMMARY_EN = {
  网文总编: 'Greenlight decisions, volume approval, serial sign-off, ending-anchor gatekeeping.',
  网文主笔: 'Writes chapters per volume outline, 2000-2400 chars per chapter, owns in-volume closure and hook placement.',
  设定圣经管理员: 'Maintains term_id, register variants and power ceilings; the only seat allowed to edit the bible.',
  网文运营: 'Reader-retention feedback, pacing tables and recommendation-slot gates (real-data track vs simulation track).',
  'AI 读者模拟组': 'Reports only where readers drop off and why they churn, judged against the pacing tier.',
  连续性校对: 'Six-category per-chapter scan: term drift, power overreach, resurrections, timeline, OOC, redundant exposition.',
  网文审稿人: 'Pass / cut / merge / reject against numeric hard gates; sole arbiter of paragraph variance and redundant exposition.',
  去味改写: 'Rewrites machine traces against the four-layer ban list, editing only flagged lines with fixed thresholds.',
}

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
if (args.some(a => a !== '--dry-run')) {
  console.error('用法：node scripts/roles-export.mjs [--dry-run]'); process.exit(2)
}
if (!fs.existsSync(SRC)) { console.error(`✗ 找不到来源：${SRC}`); process.exit(1) }

const raw = JSON.parse(fs.readFileSync(SRC, 'utf8'))
const list = Array.isArray(raw) ? raw : raw.customExperts
if (!Array.isArray(list)) { console.error('✗ custom-experts.json 结构不认识（应为数组或 {customExperts:[]}）'); process.exit(1) }

const problems = []
for (const e of list) {
  if (!ID_MAP[e.name]) problems.push(`未知席位名「${e.name}」，先在 ID_MAP 里登记 id/英文名`)
  if (!DIVISIONS.has(e.division)) problems.push(`${e.name}: division「${e.division}」不在 16 个一级职业里`)
  if (!String(e.prompt ?? '').trim()) problems.push(`${e.name}: prompt 为空，不收`)
  if (!String(e.description ?? '').trim()) problems.push(`${e.name}: description 为空，不收`)
}
if (problems.length) {
  console.error(`✗ 导出前校验失败（${problems.length} 项）：\n  - ${problems.join('\n  - ')}`); process.exit(1)
}

const q = s => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
const written = []
for (const e of list) {
  const [id, titleEn, role] = ID_MAP[e.name]
  const lines = [
    '---',
    'schema: expert/v1',
    `id: ${id}`,
    `title_zh: ${q(e.name)}`,
    `title_en: ${q(titleEn)}`,
    `occupation: ${q(e.division)}`,
    `role: ${q(role)}`,
    `summary_zh: ${q(e.description)}`,
    `summary_en: ${q(SUMMARY_EN[e.name])}`,
    'origin:',
    '  source: "custom"',
    `  collected_at: ${q(e.updatedAt ?? e.createdAt)}`,
    '  taxonomy_source: "config/taxonomy.yml（16 个一级职业）"',
    '---',
    '',
    `# ${e.name} / ${titleEn}`,
    '',
    '## 说明（zh）',
    '',
    e.description.trim(),
    '',
    '## Description (en)',
    '',
    SUMMARY_EN[e.name],
    '',
    '## Persona',
    '',
    e.prompt.trim(),
    '',
    '## 来源（迁移记录）',
    '',
    '- 由 `scripts/roles-export.mjs` 从运行时 `expert-sources/custom-experts.json` 导出。',
    `- 原 slug：\`${e.slug}\`（persona 正文逐字搬运，未改写）`,
    `- 原条目 createdAt ${e.createdAt} / updatedAt ${e.updatedAt}`,
    '',
  ]
  const body = lines.join('\n').replace(/\n+$/, '\n')
  const outFile = path.join(OUT_DIR, `${id}.md`)
  if (dryRun) { written.push([outFile, body.length]); continue }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.writeFileSync(outFile, body, 'utf8')
  written.push([outFile, body.length])
}
for (const [f, n] of written) console.log(`✓ ${path.relative(process.cwd(), f)}（${n} chars）`)
console.log(`${dryRun ? '（--dry-run，未写盘）' : ''}共 ${written.length} 条 → ${OUT_DIR}`)
console.log('未做的事：没写 ~/.dsh，没动 custom-experts.json，没跑入库（入库见 scripts/roles-install.mjs）。')
