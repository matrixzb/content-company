/**
 * 按需岗判定回归：锁住「结构优先，notes 回落」这条口径（lib/tools.js 的 isOnDemandSeat /
 * normalizeSeat / onDemandForStage，lead 裁决采 (b)：条件触发岗的条件写进 trigger 字段）。
 *
 * 为什么要有这组测试：
 * - ON_DEMAND_MARKER 是对 notes 里的「按需」二字做子串匹配（`/(?:编成\s*[：:]?\s*)?按需/`），
 *   常驻岗的说明里只要出现这两个字就会被误判成按需岗（sound-designer 实例）。所以判定必须先
 *   看结构字段 trigger，只有没写 trigger 时才回落到 notes。
 * - normalizeSeat 是**字段白名单构造**，早先不透传 trigger ⇒ 判定在 loadSeats() 结果上永远只看
 *   notes。:211 那条透传一旦回退，测试 1 就是红的那一条（这是本文件存在的核心理由）。
 * 断言只锁判定口径与字段透传，不锁席位数量（seats 还在被另一名成员补）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isOnDemandSeat, normalizeSeat, normalizeTrigger, onDemandForStage, loadSeats, ON_DEMAND_MARKER } from '../lib/tools.js';

/** 常驻岗的最小合法 raw（不含「按需」二字） */
function rawSeat(overrides) {
  return {
    slug: 'fixture-post-helper',
    name: '测试夹具·后期助手',
    kind: 'tool',
    stage: 'qc',
    tools_allow: ['read'],
    output_contract: { kind: 'work', paths: ['post/notes.md'], inputs: [] },
    gate: 'G4-review',
    notes: '归属说明：§10.3 把它标为条件触发岗（notes 里刻意不含那个二字标记）。',
    ...overrides,
  };
}

test('OD1 结构优先：notes 不含「按需」、但有 trigger ⇒ isOnDemandSeat 为 true，且 normalizeSeat 透传 trigger/onDemand', () => {
  const raw = rawSeat({ trigger: { stage: 'post', when: '成片需要额外音效时', requires: [], after: [] } });
  // 前置事实：这条 notes 靠 notes 回落是判不出来的（否则测试 1 就没在锁结构优先）
  assert.equal(ON_DEMAND_MARKER.test(raw.notes), false, '夹具的 notes 必须不含「按需」，否则测不到结构优先');
  assert.equal(isOnDemandSeat(raw), true, '声明了 trigger 就应是按需岗（结构优先）');

  const seat = normalizeSeat(raw, 'fixture-post-helper.json');
  assert.equal(seat.onDemand, true, 'normalizeSeat 应把 onDemand 算成 true（:211 那条透传）');
  assert.ok(seat.trigger, 'normalizeSeat 必须透传 trigger 字段，否则 loadSeats() 结果上判不出按需');
  assert.equal(seat.trigger.stage, 'post', 'trigger.stage 应原样保留');
  assert.equal(typeof seat.trigger.when, 'string', 'trigger.when 应是字符串');
  assert.deepEqual(seat.trigger.requires, [], 'trigger.requires 缺省应归一成数组');
  assert.deepEqual(seat.trigger.after, [], 'trigger.after 缺省应归一成数组');
});

test('OD2 回落不变：只有 notes 写「编成：按需」、没有 trigger ⇒ 仍判 true（旧席位不被改坏）', () => {
  const raw = rawSeat({ slug: 'fixture-legacy-ondemand', notes: '编成：按需。仅在需要时上岗。' });
  assert.equal(raw.trigger, undefined, '夹具不该带 trigger（这条测的就是回落路径）');
  assert.equal(isOnDemandSeat(raw), true, 'notes 命中 ON_DEMAND_MARKER 时应回落到 true');
  const seat = normalizeSeat(raw, 'fixture-legacy-ondemand.json');
  assert.equal(seat.onDemand, true, 'notes 回落路径下 onDemand 仍应是 true');
  assert.equal(seat.trigger, null, '没写 trigger 时 normalizeSeat 应归一成 null（不是 undefined）');
});

test('OD3 误命中防线：notes 含「条件触发岗」等常驻说明但无「按需」二字、且无 trigger ⇒ 必须 false', () => {
  const raw = rawSeat({ slug: 'fixture-resident', notes: '归属说明：§10.3 把它标为条件触发岗，常驻在 qc 阶段待命。' });
  assert.equal(ON_DEMAND_MARKER.test(raw.notes), false, '夹具本身不该命中 marker，否则这条测不到防线');
  assert.equal(isOnDemandSeat(raw), false, '没有结构 trigger、notes 也不含「按需」⇒ 常驻岗，判 false');
  assert.equal(normalizeSeat(raw, 'fixture-resident.json').onDemand, false, 'normalizeSeat 同口径判 false');

  // 同一条 notes 一旦补上 trigger 结构字段，判定必须翻成 true（证明优先级是结构在上）
  assert.equal(isOnDemandSeat({ ...raw, trigger: { stage: 'qc' } }), true, '补上 trigger 后应翻为 true');

  // 空/缺失 seat 走 fail closed（判 false 而不是 throw）
  assert.equal(isOnDemandSeat(null), false, 'seat 为 null 应判 false（fail closed）');
  assert.equal(isOnDemandSeat({}), false, '既无 notes 也无 trigger 应判 false');
});

test('OD4 查表口径：onDemandForStage(seats, stage) 只回该 stage 的按需岗（trigger.stage 优先于 stage）', () => {
  const postFixture = normalizeSeat(
    rawSeat({ slug: 'fixture-post-only', stage: 'qc', trigger: { stage: 'post', when: '需要补音效时' } }),
    'fixture-post-only.json',
  );
  const qcFixture = normalizeSeat(
    rawSeat({ slug: 'fixture-qc-only', stage: 'qc', trigger: { stage: 'qc', when: '需要外部视角时' } }),
    'fixture-qc-only.json',
  );
  const resident = normalizeSeat(rawSeat({ slug: 'fixture-resident-2', notes: '常驻岗，全程待命（刻意不含那两个字的子串）。' }), 'fixture-resident-2.json');
  assert.equal(resident.onDemand, false, '夹具应为常驻（用来验证不会被查表捞出来）');

  const seats = [postFixture, qcFixture, resident];
  const post = onDemandForStage(seats, 'post');
  assert.ok(Array.isArray(post), '查表结果必须是数组');
  assert.deepEqual(post.map((s) => s.slug), ['fixture-post-only'], '只应命中 trigger.stage 为 post 的按需岗');
  for (const s of post) {
    assert.equal(s.trigger?.stage || s.stage, 'post', '查表结果都必须落在请求的 stage 上');
    assert.equal(s.onDemand, true, '查表结果必须都是按需岗');
  }
  assert.deepEqual(onDemandForStage(seats, 'qc').map((s) => s.slug), ['fixture-qc-only'], 'qc 只回 qc 的按需岗');
  assert.deepEqual(onDemandForStage(seats, 'brief'), [], '没有该 stage 的按需岗应回空数组（不是 undefined）');
  assert.deepEqual(onDemandForStage(null, 'post'), [], 'seats 为空应回空数组（不 throw）');

  // 真席位侧口径：trigger.stage 与 stage 不一致时以 trigger 为准（postFixture stage 是 qc 却查表进 post）
  assert.equal(postFixture.stage, 'qc', '夹具的常驻 stage 是 qc');
  assert.equal(postFixture.trigger.stage, 'post', '但 trigger.stage 指向 post ⇒ 查表按 post 出现');
});

test('OD5 真席位自查：loadSeats() 里所有按需岗都能被查表解释（trigger 或 notes 回落），且 trigger 形状合法', () => {
  const { seats, errors } = loadSeats(new URL('../seats/', import.meta.url).pathname.replace(/\/$/, ''));
  assert.deepEqual(errors, [], `seats 应全部解析通过：${errors.join('; ')}`);
  const onDemand = seats.filter(isOnDemandSeat);
  assert.ok(onDemand.length > 0, '当前 seats 里应已有按需岗（否则这组回归测不到真数据）');
  for (const seat of onDemand) {
    const stageKey = seat.trigger?.stage || seat.stage;
    assert.ok(stageKey, `${seat.slug} 的按需岗要能定位到某个 stage`);
    assert.ok(
      onDemandForStage(seats, stageKey).some((s) => s.slug === seat.slug),
      `${seat.slug} 判定为按需岗后必须能在 onDemandForStage 里查到（判定与查表口径一致）`,
    );
    if (seat.trigger) {
      assert.equal(typeof seat.trigger.stage, 'string', `${seat.slug} 的 trigger.stage 应是字符串`);
      assert.ok(Array.isArray(seat.trigger.requires), `${seat.slug} 的 trigger.requires 应是数组`);
      assert.ok(Array.isArray(seat.trigger.after), `${seat.slug} 的 trigger.after 应是数组`);
    }
  }
  // 结构优先的可观测性：带 trigger 的岗即使 notes 里没有「按需」二字也必须被判按需（sound-designer 类）
  const structDriven = onDemand.filter((s) => s.trigger && !ON_DEMAND_MARKER.test(String(s.notes || '')));
  assert.ok(structDriven.length > 0, '应至少有一个「靠 trigger 而非 notes 字样」判定的按需岗（锁住结构优先的实际效果）');
  assert.equal(typeof normalizeTrigger({ trigger: null }, 'x.json'), 'object', 'trigger 缺省归一为 null（object typeof 检查）');
  assert.throws(() => normalizeTrigger({ trigger: ['post'] }, 'x.json'), /trigger must be an object/, 'trigger 非对象应报错');
  assert.throws(() => normalizeTrigger({ trigger: { stage: 'nope' } }, 'x.json'), /not in/, 'trigger.stage 越界应报错');
});
