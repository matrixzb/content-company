#!/bin/sh
# tests/smoke.sh — 仓库根冒烟（PLAN-ROLEFLOW-PLUGIN.md §9 `:284`：一条 shell 冒烟，无构建步骤）
# 只跑「装不装得上、接不接得上」这类一眼判定；行为细节归各自的 .test.mjs。
# 用法：sh tests/smoke.sh    （任何一步红就退出，并打第几步）
set -eu
cd "$(dirname "$0")/.."

n=0
step() { n=$((n + 1)); printf '\n[%d] %s\n' "$n" "$1"; }
fail() { printf '✗ 第 %d 步失败：%s\n' "$n" "$1" >&2; exit 1; }

# 断言测试日志绿：不锁报告器格式。Node 的 spec 报告器打 `ℹ fail 0`，
# TAP 打 `# fail 0` —— 原来这里写死 `# fail 0`，结果三步全红而测试其实全绿。
# 顺带堵另一个洞：用例数为 0 时 `fail 0` 也成立，所以必须确认 test 数 > 0。
assert_green() {
  grep -Eq '(ℹ|#) fail 0' "$1" || fail "$2 有失败用例"
  grep -Eq '(ℹ|#) tests [1-9]' "$1" || fail "$2 一个用例都没跑（测试目录没被扫到）"
}

# 文件清单从盘上派生，不手写：手写清单会凭印象写出盘上不存在的路径
# （原来这两步里 `roleflow/manifest-check.mjs`、`roleflow-identity/lib/panel.mjs` 都不存在，
#   `roleflow/lib/soa.mjs` 真名是 `soa.js` —— 结果第 1 步从来没绿过）。
roleflow_sources() { find "$1" -name '*.js' -o -name '*.mjs' | grep -v '/tests/' | sort; }

step "语法：roleflow 全部源文件 node --check"
found=0
for f in $(roleflow_sources roleflow); do
  found=$((found + 1))
  node --check "$f" || fail "$f 语法错"
done
[ "$found" -ge 5 ] || fail "roleflow 只扫到 $found 个源文件，清单派生错了"

step "语法：roleflow-identity 全部源文件 node --check"
found=0
for f in $(roleflow_sources roleflow-identity); do
  found=$((found + 1))
  node --check "$f" || fail "$f 语法错"
done
[ "$found" -ge 3 ] || fail "roleflow-identity 只扫到 $found 个源文件，清单派生错了"

step "身份层测试（node --test roleflow-identity/tests/）"
node --test roleflow-identity/tests/ >/tmp/roleflow-smoke-identity.log 2>&1 \
  || { tail -25 /tmp/roleflow-smoke-identity.log; fail "身份层测试红"; }
assert_green /tmp/roleflow-smoke-identity.log "身份层"

step "角色/岗位/状态机测试（node --test roleflow/tests/）"
node --test roleflow/tests/ >/tmp/roleflow-smoke-role.log 2>&1 \
  || { tail -40 /tmp/roleflow-smoke-role.log; fail "roleflow 测试红"; }
assert_green /tmp/roleflow-smoke-role.log "roleflow"

step "跨层接线锁（node --test tests/roleflow-identity.test.js）"
node --test tests/roleflow-identity.test.js >/tmp/roleflow-smoke-cross.log 2>&1 \
  || { tail -25 /tmp/roleflow-smoke-cross.log; fail "主插件↔身份层契约红"; }
assert_green /tmp/roleflow-smoke-cross.log "跨层契约"

step "工具面：注册名与描述符一致，且关键字段齐（17 个）"
node -e '
import("./roleflow/index.js").then(async (m) => {
  const { TOOL_DEFINITIONS } = await import("./roleflow/lib/descriptors.mjs");
  const want = [
    "roleflow_role_list","roleflow_role_grant","roleflow_role_revoke","roleflow_role_delegate",
    "roleflow_role_holds","roleflow_soa_check","roleflow_soa_violations",
    "roleflow_position_grant","roleflow_position_list","roleflow_position_revoke",
    "roleflow_task_create","roleflow_task_claim","roleflow_task_advance","roleflow_task_transfer",
    "roleflow_task_board","roleflow_commit","roleflow_permission_check",
  ];
  const got = TOOL_DEFINITIONS.map((d) => d.name);
  const miss = want.filter((x) => !got.includes(x));
  const extra = got.filter((x) => !want.includes(x));
  if (miss.length || extra.length) {
    console.error(JSON.stringify({ miss, extra })); process.exit(1);
  }
  // 字段名以Descriptors为准：这个仓库的 TOOL_DEFINITIONS 只有
  // name / description / parameters / output 四个字段（不是 inputSchema/jsonSchema/sideEffects/readOnly
  // —— 那套是凭印象写的，结果 16 个工具全被判坏）。
  const bad = TOOL_DEFINITIONS.filter((d) =>
    !d.name || !d.description
    || typeof d.parameters !== "object" || d.parameters.type !== "object" || !d.parameters.properties
    || !d.output);
  if (bad.length) { console.error(bad.map((d) => d.name).join(",")); process.exit(1); }
  console.log("工具 17 个，字段齐");
}).catch((e) => { console.error(String(e && e.stack || e)); process.exit(1); });
' || fail "工具名漂移或字段缺失（改工具要同步本步的名单）"

step "存储：roleflow/lib 不引 fs（D23：落库只走宿主内置 kv）"
if grep -rnE "from ['\"](node:)?fs['\"]|require\(['\"]fs['\"]\)" roleflow/lib roleflow/index.js; then
  fail "lib 里出现 fs —— 存储必须走 kv store"
fi
echo "无 fs 依赖"

step "存储：WHERE 不带裸 id（21 列单键分片 id:type:id）"
if grep -rnE "WHERE[^\`]*[^:a-zA-Z_]id\s*=" roleflow/lib/store.mjs roleflow/lib/host.mjs; then
  fail "出现裸 id 谓词 —— 会静默查不到（见 roleflow/tests/taskflow.test.mjs 的两段式用例）"
fi
echo "谓词均带类型前缀"

step "口径：状态机与 PLAN 状态链逐态一致（现居 PLAN:206；改一边必须改另一边）"
node -e '
const fs = require("fs");
(async () => {
  const { MACHINES } = await import("./roleflow/lib/taskflow.mjs");
  const planText = fs.readFileSync("docs/PLAN-ROLEFLOW-PLUGIN.md", "utf8");
  const plan = planText.split("\n");
  // 状态链按内容定位，不写死行号：原来写死 plan[29]（=PLAN:30），文档一加段它就指到别的段落，
  // 于是把一句引用文字当成状态名去查 MACHINES —— 假红。真实状态链在 PLAN:206。
  const at = plan.findIndex((l) => /^\s*待办\s*→/.test(l));
  if (at < 0) { console.error("PLAN 里找不到状态链行（以「待办 →」开头）"); process.exit(1); }
  // PLAN 只写主干（那一行），打回/需人工写在下面两行注释里，所以取 4 行窗口一起比。
  const window = plan.slice(at, at + 4).join(" ");
  const chain = plan[at].split("→").map((x) => x.trim()).filter(Boolean);
  const m = MACHINES.task;
  // MACHINES.task 的键是 initial/states/transitions/claim，状态名在 states 里。
  // 原来直接查 MACHINES.task[st]，等于查 `task["待办"]` —— 永远 undefined，于是第一步必红。
  const missingInCode = chain.filter((st) => !m.states.includes(st));
  if (missingInCode.length) { console.error("PLAN 有此态、代码没有：" + missingInCode.join(",")); process.exit(1); }
  for (const st of ["打回", "需人工"]) {
    if (!m.states.includes(st)) { console.error("代码里没有 " + st + "，但状态机设计里有它"); process.exit(1); }
    if (!window.includes(st)) { console.error("PLAN 未声明 " + st + "，代码却有 —— 文档漂移"); process.exit(1); }
  }
  // 主干顺序也要一致：顺序改了就是流程改了
  const forward = m.states.filter((st) => chain.includes(st));
  if (forward.join("→") !== chain.join("→")) {
    console.error("主干顺序不一致：PLAN「" + chain.join("→") + "」 vs 代码「" + forward.join("→") + "」"); process.exit(1);
  }
  // claim 语义：初始态经 claim 进入主干第二态
  if (m.claim[m.initial] !== chain[1]) {
    console.error("claim 语义漂移：" + m.initial + " --claim--> " + m.claim[m.initial] + "，主干第二态是 " + chain[1]); process.exit(1);
  }
  console.log("状态逐态对齐（含顺序与 claim），task 线态数 " + m.states.length);
})();
' || fail "状态机与 PLAN 状态链不同步"

step "文档：README 与 PLAN 在位（§11 风险条要能找到出处）"
[ -s roleflow/README.md ] || fail "roleflow/README.md 缺失或为空"
[ -s docs/PLAN-ROLEFLOW-PLUGIN.md ] || fail "docs/PLAN-ROLEFLOW-PLUGIN.md 缺失"
grep -q "roleflow_commit" roleflow/README.md || fail "README 未写 commit 两段式（宿主无原生回路的代价必须写在脸上）"

step "面板：读接口路径两包各挂各的（D19）"
node -e '
(async () => {
  const a = await import("./roleflow/index.js");
  const b = await import("./roleflow-identity/index.js");
  // 只按「包各自导出哪些读接口路径」比，不锁键名（roleflow 用 overview，identity 用 persons）
  const pa = Object.values(a.ROUTES || {});
  const pb = Object.values(b.ROUTES || {});
  if (!pa.length || !pb.length) { console.error(JSON.stringify({ pa, pb })); process.exit(1); }
  const clash = pa.filter((p) => pb.includes(p));
  if (clash.length) { console.error("两包挂到同一个路径：" + clash.join(", ")); process.exit(1); }
  console.log(pa.join(",") + " ⊥ " + pb.join(","));
})();
' || fail "两包路由相同或缺失（面板会互相覆盖）"

# 12. 面板文案点名的工具必须真的注册过（凭印象写文案，见 lessons/L11）
step "面板文案里的工具名全部在册"
node -e '
const fs = require("node:fs");
import("./roleflow/lib/descriptors.mjs").then((m) => {
  const known = new Set(m.TOOL_DEFINITIONS.map((t) => t.name));
  const cited = [...new Set((fs.readFileSync("roleflow/client.js", "utf8").match(/roleflow_[a-z_]+/g) || []))];
  const fake = cited.filter((n) => !known.has(n));
  if (!cited.length) { console.error("client.js 里一个工具名都没提，守卫空转"); process.exit(1); }
  if (fake.length) { console.error("文案点了不存在的工具：" + fake.join(", ")); process.exit(1); }
  console.log("面板文案引用的 " + cited.length + " 个工具名全部在册（注册工具共 " + known.size + " 个）");
}).catch((e) => { console.error(e.message); process.exit(1); });
' || fail "面板文案引用了不存在的工具名"

printf '\n✓ 冒烟全绿：%d 步\n' "$n"
