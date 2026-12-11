/**
 * tests/gate-evidence.test.js — 闸的读盘证据（G-script 引用式 / B7 参考图 / B10 BGM / B11 预演）。
 *
 * 断言全部是**对象级**的：断具体 status 值、断具体 source/文件路径、断计数，
 * 不写「字段存在就算过」那种假绿。
 * 三条主情形：全部命中 / 全部缺失 / 部分命中。另加两条口径断言：
 *  - B7 缺读盘函数时必须 unknown（证明公司侧没写第二套对照）；
 *  - 读盘必须是只读的：不许凭空造出目录。
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  gateEvidence,
  scriptGateEvidence,
  artifactEvidence,
  bgmEvidence,
  preflightEvidence,
  doubaoStateHome,
  doubaoSlug,
} from "../lib/gate-evidence.js";
import { seatArtifactRow, guardAcceptance } from "../lib/tools.js";

function workspace() {
  const root = mkdtempSync(join(tmpdir(), "cc-gate-evidence-"));
  return {
    root,
    doubao: join(root, "doubao-video"),
    canvas: join(root, "infinite-canvas"),
    works: join(root, "works"),
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

/** 豆包状态文件：字段名照 dsh-doubao-video/lib/index.mjs:854（script.approvedAt）与 :1770（scriptReviewedAt）抄，不自己编。 */
function writeDoubaoState(doubaoHome, project, state) {
  const dir = join(doubaoHome, "projects");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${doubaoSlug(project)}.json`);
  writeFileSync(file, JSON.stringify(state, null, 2), "utf8");
  return file;
}

function fakeWork(name, refs) {
  const dir = join(workspaceRoot.works, name);
  mkdirSync(dir, { recursive: true });
  for (const rel of refs) {
    const abs = join(dir, rel);
    mkdirSync(join(abs, ".."), { recursive: true });
    writeFileSync(abs, "x", "utf8");
  }
  return dir;
}

let workspaceRoot = workspace();

const SEATS = [
  { slug: "assets", name: "素材", stage: "assets", output_contract: { kind: "file", paths: ["refs/角色-甲.png", "refs/场景-村口.png"] } },
  { slug: "draft", name: "写手", stage: "draft", output_contract: { kind: "file", paths: ["draft.md"] } },
];

test("全部命中：G-script 引用豆包通过记录，B7/B10/B11 读盘为 present", () => {
  workspaceRoot = workspace();
  const { doubao, canvas, works } = workspaceRoot;
  const stateFile = writeDoubaoState(doubao, "甲剧", {
    script: {
      id: "SC-1",
      approvedAt: "2026-12-01T00:00:00.000Z",
      segments: [{ shots: [{}, {}, {}] }, { shots: [{}] }],
    },
    scriptReviewedAt: "2026-12-01T01:00:00.000Z",
    pending: { 1: { startedAt: "t", confirmedAt: "t2" } },
  });
  mkdirSync(join(doubao, "bgm"), { recursive: true });
  writeFileSync(join(doubao, "bgm", "雨夜.mp3"), "x", "utf8");
  mkdirSync(join(canvas, "projects", "p1", "craft", "3dbox"), { recursive: true });
  writeFileSync(join(canvas, "projects", "p1", "craft", "3dbox", "box-1.json"), "{}", "utf8");
  const workDir = fakeWork("甲剧", ["refs/角色-甲.png", "refs/场景-村口.png", "draft.md"]);

  const ev = gateEvidence({
    work: "甲剧",
    workDir,
    seats: SEATS,
    artifactRow: seatArtifactRow,
    config: { doubaoStateDir: doubao, canvasStateDir: canvas },
  });

  assert.equal(ev.work, "甲剧");
  // G-script：引用式，具体 source + 具体通过时间 + 段/镜计数
  assert.equal(ev.scriptGate.status, "referenced");
  assert.equal(ev.scriptGate.source, stateFile);
  assert.equal(ev.scriptGate.at, "2026-12-01T00:00:00.000Z");
  assert.equal(ev.scriptGate.reviewedAt, "2026-12-01T01:00:00.000Z");
  assert.equal(ev.scriptGate.segments, 2);
  assert.equal(ev.scriptGate.shots, 4);
  assert.equal(ev.scriptGate.shotChecks, 1);
  assert.match(ev.scriptGate.note, /未复核 12 字段/); // 绝不代替豆包声称已校验
  // B7：两个席位声明的 5 条路径都在盘上
  assert.equal(ev.artifactRefs.status, "present");
  assert.equal(ev.artifactRefs.expected, 3);
  assert.equal(ev.artifactRefs.found, 3);
  assert.equal(ev.artifactRefs.missing, 0);
  assert.deepEqual(ev.artifactRefs.rows[0].found, ["refs/角色-甲.png", "refs/场景-村口.png"]);
  // B10
  assert.equal(ev.bgmRefs.status, "present");
  assert.equal(ev.bgmRefs.count, 1);
  assert.deepEqual(ev.bgmRefs.files, ["雨夜.mp3"]);
  assert.equal(ev.bgmRefs.dir, join(doubao, "bgm"));
  // B11：只报存在性，不判质量
  assert.equal(ev.preflight.status, "present");
  assert.deepEqual(ev.preflight.specFiles, [join(canvas, "projects", "p1", "craft", "3dbox", "box-1.json")]);
  assert.match(ev.preflight.note, /不判预演质量/);
  // notes：面板直接显示，四条判定都在
  assert.equal(ev.notes.length, 5);
  assert.match(ev.notes[0], /^G-script（引用式，Q6）：已引用豆包通过记录/);
  assert.match(ev.notes[1], /^B7 参考图（读盘，复用 seatArtifactRow）：present/);
  // 纯 JSON：无 undefined，可 round-trip
  assert.equal(JSON.stringify(ev).includes("undefined"), false);
  assert.deepEqual(JSON.parse(JSON.stringify(ev)), ev);
  workspaceRoot.cleanup();
});

test("全部缺失：一律 unknown/missing + 非空 note，且绝不 throw、绝不造目录", () => {
  workspaceRoot = workspace();
  const { doubao, canvas, works } = workspaceRoot;
  const workDir = join(works, "没开工的剧"); // 目录刻意不存在

  let ev;
  assert.doesNotThrow(() => {
    ev = gateEvidence({
      work: "没开工的剧",
      workDir,
      seats: SEATS,
      artifactRow: seatArtifactRow,
      config: { doubaoStateDir: doubao, canvasStateDir: canvas },
    });
  });

  assert.equal(ev.scriptGate.status, "unknown");
  assert.equal(ev.scriptGate.source, join(doubao, "projects", "没开工的剧.json"));
  assert.ok(ev.scriptGate.note.length > 0);
  assert.match(ev.scriptGate.note, /doubao_script_submit/); // 告诉人去哪儿补
  assert.equal(ev.artifactRefs.status, "unknown");
  assert.match(ev.artifactRefs.note, /作品目录不存在/);
  assert.equal(ev.bgmRefs.status, "unknown");
  assert.equal(ev.bgmRefs.count, 0);
  assert.deepEqual(ev.bgmRefs.files, []);
  assert.match(ev.bgmRefs.note, /doubao_bgm/); // 缺失给流程提示，不报错
  assert.equal(ev.preflight.status, "unknown");
  assert.ok(ev.preflight.note.length > 0);
  assert.match(ev.preflight.note, /canvas_director_stage/);
  for (const n of ev.notes) assert.ok(n && n.length > 0, "note 不能为空");
  // 只读：不许把缺失的目录凭空 mkdir 出来
  assert.equal(existsSync(join(doubao, "bgm")), false);
  assert.equal(existsSync(join(canvas, "craft")), false);
  assert.equal(existsSync(workDir), false);
  assert.deepEqual(JSON.parse(JSON.stringify(ev)), ev);
  workspaceRoot.cleanup();
});

test("部分命中：脚本引用到了但可见闸没过；BGM 空目录=missing；预演 unknown；B7 missing", () => {
  workspaceRoot = workspace();
  const { doubao, canvas, works } = workspaceRoot;
  const stateFile = writeDoubaoState(doubao, "半程剧", {
    script: { approvedAt: "2026-12-02T00:00:00.000Z", segments: [{ shots: [{}] }] },
    // 刻意不写 scriptReviewedAt：脚本可见闸没过
  });
  mkdirSync(join(doubao, "bgm"), { recursive: true }); // 目录在、没有音频
  const workDir = join(works, "半程剧");
  mkdirSync(workDir, { recursive: true }); // 一个产物都没落盘

  const ev = gateEvidence({
    work: "半程剧",
    workDir,
    seats: SEATS,
    artifactRow: seatArtifactRow,
    config: { doubaoStateDir: doubao, canvasStateDir: canvas },
  });

  assert.equal(ev.scriptGate.status, "referenced");
  assert.equal(ev.scriptGate.source, stateFile);
  assert.equal(ev.scriptGate.reviewedAt, null);
  assert.match(ev.scriptGate.note, /scriptReviewedAt 为空/);
  assert.equal(ev.artifactRefs.status, "missing");
  assert.equal(ev.artifactRefs.found, 0);
  assert.equal(ev.artifactRefs.missing, 3);
  assert.equal(ev.bgmRefs.status, "missing");
  assert.equal(ev.bgmRefs.dir, join(doubao, "bgm"));
  assert.match(ev.bgmRefs.note, /存在但为空/);
  assert.equal(ev.preflight.status, "unknown");
  assert.deepEqual(ev.preflight.specFiles, []);
  assert.equal(ev.notes.length, 5);
  workspaceRoot.cleanup();
});

test("B7 只此一套对照：没注入 seatArtifactRow 时必须 unknown，公司侧不自己对照", () => {
  workspaceRoot = workspace();
  const { doubao, canvas, works } = workspaceRoot;
  const workDir = fakeWork("只有素材的剧", ["refs/角色-甲.png"]);

  const ev = gateEvidence({ work: "只有素材的剧", workDir, seats: SEATS, config: { doubaoStateDir: doubao, canvasStateDir: canvas } });
  assert.equal(ev.artifactRefs.status, "unknown");
  assert.equal(ev.artifactRefs.rows.length, 0);
  assert.match(ev.artifactRefs.note, /seatArtifactRow/);
  // 别的闸不受影响
  assert.equal(ev.scriptGate.status, "unknown");
  assert.equal(ev.bgmRefs.status, "unknown");
  workspaceRoot.cleanup();
});

test("目录取法：config 字段优先，其次 DOUBAO_HOME，都没给才落 ~/.dsh/doubao-video", () => {
  workspaceRoot = workspace();
  assert.equal(doubaoStateHome({ doubaoStateDir: "/tmp/x" }), "/tmp/x");
  const saved = process.env.DOUBAO_HOME;
  process.env.DOUBAO_HOME = workspaceRoot.doubao;
  try {
    assert.equal(doubaoStateHome({}), workspaceRoot.doubao);
  } finally {
    if (saved === undefined) delete process.env.DOUBAO_HOME;
    else process.env.DOUBAO_HOME = saved;
  }
  assert.match(doubaoStateHome({}), /doubao-video$/);
  workspaceRoot.cleanup();
});

test("状态文件存在但没有 script：unknown，且不得声称已校验", () => {
  workspaceRoot = workspace();
  const { doubao } = workspaceRoot;
  writeDoubaoState(doubao, "未提交", { script: null, scriptReviewedAt: "2026-12-03T00:00:00.000Z" });
  const ev = scriptGateEvidence({ project: "未提交", home: doubao });
  assert.equal(ev.status, "unknown");
  assert.equal(ev.checks.scriptSubmit, false);
  assert.equal(ev.checks.scriptReview, true); // 只如实报读到的字段，不拼成「已通过」
  assert.equal(ev.at, null);
  assert.match(ev.note, /script\.approvedAt 缺失/);
  workspaceRoot.cleanup();
});

test("坏 JSON / 半个文件都不炸：读不动就是 unknown", () => {
  workspaceRoot = workspace();
  const { doubao, canvas } = workspaceRoot;
  const dir = join(doubao, "projects");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${doubaoSlug("坏文件")}.json`), "{ not json", "utf8");
  const ev = scriptGateEvidence({ project: "坏文件", home: doubao });
  assert.equal(ev.status, "unknown");
  assert.ok(ev.note.length > 0);

  const bgm = bgmEvidence({ home: join(doubao, "不存在的子目录") });
  assert.equal(bgm.status, "unknown");
  assert.equal(bgm.count, 0);

  const pf = preflightEvidence({ canvasDir: join(canvas, "不存在") });
  assert.equal(pf.status, "unknown");
  assert.ok(pf.checked.length >= 1);

  const art = artifactEvidence({ seats: [], workDir: doubao, artifactRow: seatArtifactRow });
  assert.equal(art.status, "unknown");
  assert.equal(art.seatsChecked, 0);
  workspaceRoot.cleanup();
});

test("读盘证据不看席位回抄：stage_log 里写了路径也不改变判定", () => {
  workspaceRoot = workspace();
  const { doubao, canvas, works } = workspaceRoot;
  const workDir = join(works, "回抄剧");
  mkdirSync(workDir, { recursive: true });
  const fakeSeat = {
    slug: "assets",
    stage: "assets",
    outputs: [{ path: join(workDir, "refs/不存在.png") }], // 回抄的路径（自我声明）
    output_contract: { kind: "file", paths: ["refs/不存在.png"] }, // 盘上没有
  };
  const row = seatArtifactRow(fakeSeat, workDir);
  assert.deepEqual(row.missing, ["refs/不存在.png"]);
  const art = artifactEvidence({ seats: [fakeSeat], workDir, artifactRow: seatArtifactRow });
  assert.equal(art.status, "missing");
  assert.equal(art.found, 0);
  assert.equal(art.missing, 1);
  assert.match(art.note, /不由席位自报/);
  const ev = gateEvidence({ work: "回抄剧", workDir, seats: [fakeSeat], artifactRow: seatArtifactRow, config: { doubaoStateDir: doubao, canvasStateDir: canvas } });
  assert.equal(ev.artifactRefs.status, "missing");
  workspaceRoot.cleanup();
});

test("接线：guardAcceptance 回执带上 gateEvidence，且 T8 原有的契约事实不被冲掉", () => {
  workspaceRoot = workspace();
  const { doubao, canvas, works } = workspaceRoot;
  const workDir = fakeWork("接线剧", ["refs/角色-甲.png"]);
  mkdirSync(join(doubao, "bgm"), { recursive: true });
  writeFileSync(join(doubao, "bgm", "氛围.mp3"), "x", "utf8");
  const seat = {
    slug: "assets", stage: "assets",
    output_contract: { kind: "file", paths: ["refs/角色-甲.png"] },
  };

  const v = guardAcceptance({
    seat, workDir, outputs: ["refs/角色-甲.png"],
    config: { doubaoStateDir: doubao, canvasStateDir: canvas },
  });
  // 原有回执（T8 写权闸）不变
  assert.equal(v.verdict, "accept");
  assert.equal(v.contractKind, "file");
  assert.equal(v.skipReason, null);
  assert.deepEqual(v.found, ["refs/角色-甲.png"]);
  assert.deepEqual(v.missing, []);
  // 新挂的读盘证据：facts 是 spread 进回执的，所以直接在顶层可读
  const ev = v.gateEvidence;
  assert.equal(ev.work, "接线剧"); // 没传 work 时按 workDir 目录名定位豆包项目
  assert.equal(ev.artifactRefs.status, "present");
  assert.equal(ev.artifactRefs.found, 1);
  assert.equal(ev.bgmRefs.status, "present");
  assert.equal(ev.bgmRefs.files.length, 1);
  assert.equal(ev.preflight.status, "unknown"); // 这台机器上没有画布 craft 产物
  assert.equal(ev.scriptGate.status, "unknown");
  assert.match(ev.notes[3], /^B11 画布 3D-BOX 预演（读盘，只报存在性）：unknown/);
  assert.deepEqual(JSON.parse(JSON.stringify(v.gateEvidence)), ev);

  // 不传 config（index.js:797 现在的调用方式）也不炸，按 env/~/.dsh 取目录
  let plain;
  assert.doesNotThrow(() => {
    plain = guardAcceptance({ seat, workDir, outputs: ["refs/角色-甲.png"] });
  });
  assert.equal(plain.verdict, "accept");
  assert.equal(plain.gateEvidence.artifactRefs.status, "present");
  assert.ok(plain.gateEvidence.preflight.canvasDir.length > 0);
  workspaceRoot.cleanup();
});
