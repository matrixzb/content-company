/**
 * lib/gate-evidence.js — 闸的「读盘证据」：G-script / B7 / B10 / B11。
 *
 * 为什么要这个文件（docs/P1-VIDEO-SCOPE.md:26 的 Q6/Q7 裁定）：
 *  - G-script：公司侧**不建 12 字段校验器**。豆包插件与画布两处各写一套必然漂移，
 *    所以公司侧只**引用**豆包自己落盘的通过记录（doubao_script_submit 写入 script.approvedAt、
 *    doubao_script_review 写入 scriptReviewedAt）。读到 → referenced；读不到 → unknown。
 *    **绝不代替豆包声称已校验，绝不把 12 字段清单复制进公司侧。**
 *  - B7 参考图 / B10 BGM 归档 / B11 画布 3D-BOX 预演：只判**存在性**。存在与否由读盘给出，
 *    不要求席位在 stage_log 里回抄路径——回抄是自我声明，不是证据。
 *
 * 硬约束（改这个文件前先读）：
 *  - 全程只读：不 mkdir、不写文件、不 spawn、不推阶段、不碰任何人工闸。
 *  - 缺数据只写 unknown + note，绝不造数、绝不 throw——闸不能因为读盘失败而炸。
 *  - 输出必须是纯 JSON：字段恒定存在，缺值用 null 不用 undefined，可直接给面板显示。
 *  - 目录取法沿用插件自己的约定（config 字段 → 环境变量 → 默认），不发明路径、
 *    不写死绝对路径。豆包侧对照：dsh-doubao-video/lib/store.mjs 的 defaultHome()/projectFile()；
 *    画布侧对照：lib/tools.js 的 readDotState()（config.canvasStateDir 优先）。
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, basename } from "node:path";
import { homedir } from "node:os";

const AUDIO_EXT = /\.(mp3|wav|m4a|ogg|oga|flac|aac)$/i;

/** dsh-doubao-video 的状态目录：config.doubaoStateDir → env DOUBAO_HOME → env DSH_HOME → ~/.dsh。 */
function dshHomeRoot(config = {}) {
  const dsh = String((config && config.dshHome) || process.env.DSH_HOME || "").trim();
  if (dsh) return dsh;
  return join(homedir() || ".", ".dsh");
}

/** 豆包项目状态目录（对照 store.mjs: defaultHome() = <DSH_HOME>/doubao-video）。 */
export function doubaoStateHome(config = {}) {
  const c = config || {};
  const direct = String(c.doubaoStateDir || "").trim();
  if (direct) return direct;
  const envHome = String(process.env.DOUBAO_HOME || "").trim();
  if (envHome) return envHome;
  return join(dshHomeRoot(c), "doubao-video");
}

/** 镜像 dsh-doubao-video/lib/store.mjs 的 safeSlug（只镜像一次；那边改了这边要跟着改）。 */
export function doubaoSlug(raw) {
  const s = String(raw == null ? "" : raw)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9一-龥_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (s || "default").slice(0, 48);
}

/** 豆包某作品的状态文件路径（对照 store.mjs 的 projectFile）。 */
export function doubaoProjectFile(project, config = {}) {
  const name = String(project == null ? "" : project).trim();
  if (!name) return "";
  return join(doubaoStateHome(config), "projects", `${doubaoSlug(name)}.json`);
}

function readJsonSafe(file) {
  if (!file) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null; // 读不到 / 不是合法 JSON / 不是对象：一律当没有，交给 unknown + note
  }
}

function countShots(segments) {
  if (!Array.isArray(segments)) return 0;
  let n = 0;
  for (const seg of segments) n += Array.isArray(seg && seg.shots) ? seg.shots.length : 0;
  return n;
}

/**
 * G-script：引用式判定（Q6）。只读豆包状态文件里已有的通过记录，不做任何字段校验。
 * @returns {{status:'referenced'|'unknown', source:string|null, home:string, project:string|null,
 *   at:string|null, reviewedAt:string|null, segments:number, shots:number, shotChecks:number,
 *   checks:{scriptSubmit:boolean,scriptReview:boolean,shotChecks:number}, note:string}}
 */
export function scriptGateEvidence({ project, home, config = {} } = {}) {
  const doubaoHome = String(home || doubaoStateHome(config));
  const name = String(project == null ? "" : project).trim();
  const file = name ? join(doubaoHome, "projects", `${doubaoSlug(name)}.json`) : "";
  const where = `豆包状态目录 ${join(doubaoHome, "projects")}`;
  const out = {
    status: "unknown",
    source: file || null,
    home: doubaoHome,
    project: name || null,
    at: null,
    reviewedAt: null,
    segments: 0,
    shots: 0,
    shotChecks: 0,
    checks: { scriptSubmit: false, scriptReview: false, shotChecks: 0 },
    note: "",
  };

  if (!name) {
    out.note = `未给作品名（/gates 的 work，或 worksRoot 下的作品目录名），无法定位豆包项目状态文件；记录应在 ${where}/<作品名>.json。`;
    return out;
  }
  const state = readJsonSafe(file);
  if (!state) {
    out.note = `读不到豆包脚本通过记录：${file || where}。G-script 由公司侧**引用**豆包的判定，不在公司侧重建 12 字段校验（Q6 裁定）；要让它变 referenced：用豆包第 1 节提示词出脚本 → doubao_script_submit 提交（机器校验通过才写 script.approvedAt）→ doubao_script_review 让人确认（写 scriptReviewedAt）。`;
    return out;
  }

  const script = state.script && typeof state.script === "object" ? state.script : null;
  const pending = state.pending && typeof state.pending === "object" ? state.pending : null;
  const shotChecks = pending ? Object.keys(pending).length : 0;
  out.checks.scriptSubmit = !!(script && script.approvedAt);
  out.checks.scriptReview = !!state.scriptReviewedAt;
  out.checks.shotChecks = shotChecks;
  out.reviewedAt = state.scriptReviewedAt ? String(state.scriptReviewedAt) : null;
  out.shotChecks = shotChecks;

  if (!out.checks.scriptSubmit) {
    out.note = `豆包项目状态文件存在（${file}）但没有脚本通过记录——script.approvedAt 缺失，说明 doubao_script_submit 还没通过。公司侧不代它判定，也不代跑校验。`;
    return out;
  }

  out.status = "referenced";
  out.at = String(script.approvedAt);
  out.segments = Array.isArray(script.segments) ? script.segments.length : 0;
  out.shots = countShots(script.segments);
  out.note = `引用豆包的通过记录（${file}），公司侧未复核 12 字段——校验器只有一份，在豆包插件里。` +
    (out.reviewedAt ? "" : " 脚本可见闸还没过（scriptReviewedAt 为空），豆包侧 doubao_shot_check 会被它挡住。");
  return out;
}

/**
 * B7 参考图存在性：**复用** T8 的 seatArtifactRow（lib/tools.js:1242），不写第二套对照。
 * 读盘函数由调用方注入（tools.js 传自己的 seatArtifactRow），避免与 tools.js 形成循环 import。
 * @returns {{status:'present'|'partial'|'missing'|'unknown', workDir:string|null, rows:object[],
 *   seatsChecked:number, expected:number, found:number, missing:number, skipped:number, note:string}}
 */
export function artifactEvidence({ seats = [], workDir, artifactRow } = {}) {
  const rows = [];
  const out = {
    status: "unknown",
    workDir: workDir ? String(workDir) : null,
    rows,
    seatsChecked: 0,
    expected: 0,
    found: 0,
    missing: 0,
    skipped: 0,
    note: "",
  };
  if (typeof artifactRow !== "function") {
    out.note = "未注入 seatArtifactRow（T8 的产物存在性读盘），B7 不判定——公司侧刻意不写第二套对照，两处实现必然漂移。";
    return out;
  }
  if (!workDir || !existsSync(String(workDir))) {
    out.note = `作品目录不存在：${workDir || "(未给)"}。没有目录就无从读盘，先派单产出素材再复核 B7。`;
    return out;
  }
  const skipReasons = [];
  for (const seat of Array.isArray(seats) ? seats : []) {
    let row;
    try {
      row = artifactRow(seat, String(workDir)); // 同一个读盘口径：声明的路径在不在，不看席位回抄
    } catch {
      continue; // 单个席位读不动不影响整闸
    }
    if (!row || typeof row !== "object") continue;
    rows.push(row);
    out.seatsChecked += 1;
    out.found += Array.isArray(row.found) ? row.found.length : 0;
    out.missing += Array.isArray(row.missing) ? row.missing.length : 0;
    out.expected += Array.isArray(row.expected) ? row.expected.length : 0;
    if (row.skipped) {
      out.skipped += 1;
      if (row.skipReason) skipReasons.push(`${row.seat || row.name || "seat"}：${row.skipReason}`);
    }
  }
  if (!rows.length) {
    out.note = "本闸没有可核对的产物契约（席位未声明 output_contract.paths，或这些席位不归本阶段）。B7 无从读盘——不代表没有素材。";
    return out;
  }
  if (out.skipped === rows.length) {
    out.status = "unknown";
    out.note = `声明的契约不是文件类，读盘无从核对。${skipReasons.slice(0, 3).join("；") || "见 rows"}`;
    return out;
  }
  if (out.found > 0 && out.missing === 0) out.status = "present";
  else if (out.found > 0) out.status = "partial";
  else out.status = "missing";
  out.note = out.status === "present"
    ? `声明的产物全部在盘上（${out.found} 个）。存在性由读盘给出，席位回抄不参与判定。`
    : `缺 ${out.missing} 个声明的产物（在盘 ${out.found} 个）。缺的是哪个席位声明的哪条路径见 rows，不由席位自报。`;
  return out;
}

/**
 * B10 BGM 归档存在性。目录对照 dsh-doubao-video/lib/bgm.mjs 的 bgmDir(home) = <home>/bgm。
 * 缺失只写 note（按 doubao_bgm 流程补），不报错——没有 BGM 是合法状态，硬要 BGM 才是越权。
 */
export function bgmEvidence({ home, config = {}, limit = 12 } = {}) {
  const dir = join(String(home || doubaoStateHome(config)), "bgm");
  const out = { status: "unknown", dir, count: 0, files: [], note: "" };
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    out.note = `读不到豆包 BGM 归档目录：${dir}（不创建它）。需要 BGM 时按 doubao_bgm 的流程收：action=add，file= 桥接落盘的本机路径 或 url= 音频直链；收进来后 doubao_dub 只写名字就能引用。插件不内置音乐，公司侧也不代下载——发布用的 BGM 版权由提供人负责。`;
    return out;
  }
  const audio = names.filter((n) => AUDIO_EXT.test(String(n)));
  out.count = audio.length;
  out.files = audio.slice(0, Math.max(1, limit));
  if (!audio.length) {
    out.status = "missing";
    out.note = `BGM 归档目录存在但为空：${dir}。按 doubao_bgm action=add 收一份进来（file= 本机路径 / url= 直链）；不需要 BGM 就保持为空，本闸不判好坏。`;
    return out;
  }
  out.status = "present";
  out.note = `已归档 ${out.count} 条 BGM，只报存在性；听感、循环点与授权不在公司侧判定范围（doubao_dub 按名字引用）。`;
  return out;
}

/** 画布状态目录（对照 lib/tools.js 的 readDotState：config.canvasStateDir 优先）。 */
export function canvasStateHome(config = {}) {
  const c = config || {};
  const direct = String(c.canvasStateDir || "").trim();
  if (direct) return direct;
  return join(dshHomeRoot(c), "infinite-canvas");
}

function listJsonIn(dir) {
  try {
    return readdirSync(dir).filter((n) => /\.json$/i.test(String(n))).map((n) => join(dir, n));
  } catch {
    return [];
  }
}

/**
 * B11 画布 3D-BOX 预演：**只报存在性**，预演质量归画布（Q7：「画布出预演，豆包出成片」）。
 * 找两处：画布根 craft 目录，与 projects 下每个项目的 craft 目录
 * （落盘位置见 docs/inventory-video-line.md:7；注释里不写星号斜杠那种通配写法，会提前关掉块注释）。
 */
export function preflightEvidence({ canvasDir, config = {}, limit = 10 } = {}) {
  const dir = String(canvasDir || canvasStateHome(config));
  const out = { status: "unknown", canvasDir: dir, specFiles: [], stageFiles: [], checked: [], note: "" };
  const craftRoots = [join(dir, "craft")];
  try {
    for (const name of readdirSync(join(dir, "projects"))) craftRoots.push(join(dir, "projects", name, "craft"));
  } catch {
    /* projects 目录不存在：只查根 craft */
  }
  for (const craft of craftRoots) {
    out.checked.push(craft);
    const box = join(craft, "3dbox");
    if (existsSync(box)) out.specFiles.push(...listJsonIn(box));
    const stage = join(craft, "director-stage.json");
    if (existsSync(stage)) out.stageFiles.push(stage);
  }
  out.specFiles = out.specFiles.slice(0, Math.max(1, limit));
  out.stageFiles = out.stageFiles.slice(0, Math.max(1, limit));
  out.checked = out.checked.slice(0, Math.max(1, limit));

  if (!out.specFiles.length && !out.stageFiles.length) {
    out.note = `读不到 3D-BOX / 导演台规格（找过 ${out.checked.length} 处：${out.checked.join("、")}）。公司侧不做预演质量判定（Q7：预演归画布），只报存在性；要留证据就在画布侧用 canvas_director_stage（action=apply 落规格，再导出白模预演片）。`;
    return out;
  }
  out.status = "present";
  out.note = `读到预演规格（3dbox ${out.specFiles.length} 份、导演台 ${out.stageFiles.length} 份）。公司侧不判预演质量——看得像不像由人在画布里看，导出成片走豆包。`;
  return out;
}

/**
 * 闸的读盘证据总入口（纯 JSON，可直接进 /gates 回执与面板）。
 * @param {{work?:string, workDir?:string|null, seats?:object[], stage?:string|null,
 *   config?:object, artifactRow?:(seat:object, workDir:string)=>object}} [options]
 *   artifactRow 请传 lib/tools.js 的 seatArtifactRow——B7 只此一套对照。
 * @returns {{work:string|null, stage:string|null, scriptGate:object, artifactRefs:object,
 *   bgmRefs:object, preflight:object, notes:string[]}}
 */
export function gateEvidence({ work, workDir, seats = [], stage = null, config = {}, artifactRow = null } = {}) {
  const project = String(work || (workDir ? basename(String(workDir)) : "")).trim();
  const scriptGate = scriptGateEvidence({ project, config });
  const artifactRefs = artifactEvidence({ seats, workDir, artifactRow });
  const bgmRefs = bgmEvidence({ config });
  const preflight = preflightEvidence({ config });

  const notes = [
    `G-script（引用式，Q6）：${scriptGate.status === "referenced"
      ? `已引用豆包通过记录 ${scriptGate.source}（通过于 ${scriptGate.at}，${scriptGate.segments} 段 / ${scriptGate.shots} 分镜）；公司侧不复核 12 字段。`
      : `未引用到通过记录——${scriptGate.note}`}`,
    `B7 参考图（读盘，复用 seatArtifactRow）：${artifactRefs.status} —— ${artifactRefs.note}`,
    `B10 BGM 归档（读盘）：${bgmRefs.status} —— ${bgmRefs.note}`,
    `B11 画布 3D-BOX 预演（读盘，只报存在性）：${preflight.status} —— ${preflight.note}`,
    "口径：以上四项的存在性一律由读盘给出，席位在 stage_log / handoffs 里回抄的路径不参与判定；缺数据只写 unknown，不造数也不挡住别的闸。",
  ];

  return { work: project || null, stage: stage || null, scriptGate, artifactRefs, bgmRefs, preflight, notes };
}
