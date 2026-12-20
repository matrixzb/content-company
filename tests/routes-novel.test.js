/**
 * routes-novel.test.js —— 工作台 21 条路由的 handler 级契约（TECHNICAL §2.1/§3/§5）。
 *
 * 用 tests/helpers/fake-ctx.js 起一个完整插件实例（真 index.js + 假 kv），
 * 逐条打路由，钉住：
 * ① 21 条新路由全部注册（加旧 15 条 = 36）；
 * ② 参数校验的错误形状（throw ⇒ 400 {ok:false,error:{message}}；业务拒绝 ⇒ 200 {ok:true,value:{ok:false,error}}）；
 * ③ 署名双键硬门（D17）：topics/confirm、board/*、flow/save、discussions/conclude(to=decision)
 *    缺 SIG ⇒ 400；带 SIG ⇒ 台账行落 on_behalf_of/session_key；
 * ④ topics/confirm 链：topics 行 confirmed + work_settings.topicConfirmed + stage_log event:topic_confirmed；
 * ⑤ board claim/assign/done：tasks 行 + stage_log event:claim/assign/done（work/unit 两维）；
 * ⑥ flow/save 校验（未知 stage/闸 ⇒ refused）+ 闸覆盖驱动派工（关闸 ⇒ company_next 不再报闸未过）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeFakeCtx } from './helpers/fake-ctx.js';

const SIG = { on_behalf_of: '鱼', session_key: 'sess-regression' };

const NOVEL_ROUTES = [
  '/api/content-company/works',
  '/api/content-company/works/create',
  '/api/content-company/pipeline',
  '/api/content-company/topics',
  '/api/content-company/topics/add',
  '/api/content-company/topics/confirm',
  '/api/content-company/discussions',
  '/api/content-company/discussions/create',
  '/api/content-company/discussions/reply',
  '/api/content-company/discussions/conclude',
  '/api/content-company/recruits',
  '/api/content-company/recruits/add',
  '/api/content-company/experts/intro',
  '/api/content-company/board',
  '/api/content-company/board/claim',
  '/api/content-company/board/assign',
  '/api/content-company/board/done',
  '/api/content-company/seats-detail',
  '/api/content-company/flow',
  '/api/content-company/flow/save',
  '/api/content-company/switches',
  '/api/content-company/switches/save',
  '/api/content-company/progress',
  '/api/content-company/novel/api', // P2 内收：novel 工作台单端点（body.a 分发）
];

// 全文件共用一个实例：store.js 的 sharedHandle 是模块级缓存，一个进程只开一份库。
const ctx = makeFakeCtx({
  seed: {
    works: [
      { id: 'demo', workId: 'demo', name: 'Demo', line: 'novel' },
      { id: 'gatework', workId: 'gatework', name: 'Gatework', line: 'novel', stage: 'brief' },
    ],
  },
});
await ctx.ready();

const val = (res) => res.body.value;

test('24 条工作台路由全部注册（POST + buffered），总数 44（含 seats 注册表＋expert intro）', () => {
  for (const p of NOVEL_ROUTES) {
    const route = ctx.routes.get(p);
    assert.ok(route, `路由未注册：${p}`);
    assert.deepEqual(route.methods, ['POST'], p);
    assert.equal(route.requestBody, 'buffered', p);
  }
  assert.equal(ctx.routes.size, 44, `路由总数应为 44（15 旧 + 22 工作台 + 1 novel P2 + 4 analytics + 1 seats 注册表 + 1 expert intro），实得 ${ctx.routes.size}`);
});

test('works 列表：带 stage/pendingCount/settings；works/create 校验 name/保留词/重名', async () => {
  const list = await ctx.post('/api/content-company/works', {});
  assert.equal(list.status, 200);
  assert.equal(val(list).ok, true);
  const demo = val(list).works.find((w) => w.id === 'demo');
  assert.ok(demo, 'demo 应在列表里');
  assert.equal(demo.stage, 'brief', '无台账时缺省阶段 = brief');
  assert.equal(demo.pendingCount, 0);
  assert.equal(demo.settings.work, 'demo');
  assert.equal(demo.settings.topicConfirmed, false);

  // name 必填 ⇒ 400
  const noName = await ctx.post('/api/content-company/works/create', {});
  assert.equal(noName.status, 400);
  assert.equal(val(noName), undefined);
  assert.match(noName.body.error.message, /name is required/);

  // 保留词 ⇒ 400
  const reserved = await ctx.post('/api/content-company/works/create', { name: '_production' });
  assert.equal(reserved.status, 400);
  assert.match(reserved.body.error.message, /reserved work name/);

  // 重名 ⇒ 200 业务拒绝
  const dup = await ctx.post('/api/content-company/works/create', { name: 'demo' });
  assert.equal(dup.status, 200);
  assert.equal(val(dup).ok, false);
  assert.match(val(dup).error, /already exists/);

  // 正常建作品 ⇒ 行 + 缺省 settings
  const made = await ctx.post('/api/content-company/works/create', { name: '新书一部', line: 'novel' });
  assert.equal(made.status, 200);
  assert.equal(val(made).ok, true);
  assert.equal(val(made).work.name, '新书一部');
  assert.equal(val(made).settings.work, '新书一部');
  assert.equal(val(made).settings.switches.fade.on, false);
});

test('pipeline：五段词表 + 锁链（topicConfirmed 前只有题材段不锁）', async () => {
  const res = await ctx.post('/api/content-company/pipeline', { work: 'demo' });
  assert.equal(res.status, 200);
  const v = val(res);
  assert.deepEqual(v.stages.map((s) => s.id), ['topic', 'outline', 'chapter', 'revise', 'publish']);
  assert.deepEqual(v.stages.map((s) => s.label), ['题材', '大纲', '章节', '修订', '发布']);
  assert.equal(v.topicConfirmed, false);
  assert.equal(v.stages[0].locked, false, '题材段永不锁');
  for (const s of v.stages.slice(1)) {
    assert.equal(s.locked, true, `${s.id} 在题材未确认前应锁定`);
    assert.equal(s.status, 'not_started');
  }
  assert.equal(v.focus.missing.length, 5, '五段全缺');
  assert.equal(v.focus.pendingCount, 0);
});

test('topics/add → topics/confirm：署名硬门 + confirmed 链 + 台账行 + 解锁 pipeline', async () => {
  // add 校验 title
  const noTitle = await ctx.post('/api/content-company/topics/add', { work: 'demo' });
  assert.equal(noTitle.status, 400);
  assert.match(noTitle.body.error.message, /title is required/);

  const added = await ctx.post('/api/content-company/topics/add', { work: 'demo', title: '悬疑推理', intro: '城市迷雾' });
  assert.equal(val(added).ok, true);
  const topicId = val(added).topic.id;
  assert.equal(val(added).topic.status, 'candidate');

  // confirm 缺署名双键 ⇒ 400（D17 硬门在最前）
  const noSig = await ctx.post('/api/content-company/topics/confirm', { work: 'demo', id: topicId });
  assert.equal(noSig.status, 400);
  assert.match(noSig.body.error.message, /attribution/i);

  // confirm 未知 id ⇒ 业务拒绝
  const unknown = await ctx.post('/api/content-company/topics/confirm', { work: 'demo', id: 'nope', ...SIG });
  assert.equal(unknown.status, 200);
  assert.equal(val(unknown).ok, false);
  assert.match(val(unknown).error, /unknown topic/);

  // confirm 成功 ⇒ topics 行 confirmed + settings 解锁 + stage_log 台账行（带署名）
  const ok = await ctx.post('/api/content-company/topics/confirm', { work: 'demo', id: topicId, reason: '就是它', ...SIG });
  assert.equal(ok.status, 200);
  assert.equal(val(ok).ok, true);
  assert.equal(val(ok).unlocked, true);
  assert.equal(val(ok).topic.status, 'confirmed');
  assert.ok(val(ok).topic.confirmedAt);
  assert.equal(val(ok).topic.confirmedBy, 'human');

  const snap = ctx.snapshot();
  const settings = snap.work_settings.find((s) => s.work === 'demo');
  assert.equal(settings.topicConfirmed, true, 'confirm 是唯一解锁点');
  assert.equal(settings.topicId, topicId);
  const ledger = snap.stage_log.find((l) => l.event === 'topic_confirmed' && l.work === 'demo');
  assert.ok(ledger, '应落 event:topic_confirmed 台账行');
  assert.equal(ledger.on_behalf_of, '鱼');
  assert.equal(ledger.session_key, 'sess-regression');
  assert.match(ledger.reason, /题材确定：悬疑推理/);

  // 解锁后 pipeline：全部段不再锁
  const pipe = await ctx.post('/api/content-company/pipeline', { work: 'demo' });
  assert.equal(val(pipe).topicConfirmed, true);
  for (const s of val(pipe).stages) assert.equal(s.locked, false, `${s.id} 解锁后不应锁`);
});

test('board：claim/assign/done 全链 + 台账行 work/unit 两维 + 署名落行', async () => {
  // claim 缺署名 ⇒ 400
  const noSig = await ctx.post('/api/content-company/board/claim', { work: 'demo', stage: 'script' });
  assert.equal(noSig.status, 400);
  assert.match(noSig.body.error.message, /attribution/i);

  // claim 未知 stage ⇒ 400
  const badStage = await ctx.post('/api/content-company/board/claim', { work: 'demo', stage: '不存在的阶段', ...SIG });
  assert.equal(badStage.status, 400);
  assert.match(badStage.body.error.message, /unknown stage/);

  // claim 成功 ⇒ 建卡 + claimed + 台账行
  const claim = await ctx.post('/api/content-company/board/claim', { work: 'demo', stage: 'script', unit: '1', seat: 'alpha', ...SIG });
  assert.equal(claim.status, 200);
  assert.equal(val(claim).ok, true);
  assert.equal(val(claim).task.status, 'claimed');
  assert.equal(val(claim).task.unit, '1');
  assert.equal(val(claim).task.seat, 'alpha');
  const snap1 = ctx.snapshot();
  const claimRow = snap1.stage_log.find((l) => l.event === 'claim' && l.work === 'demo' && l.stage === 'script');
  assert.ok(claimRow, 'claim 台账行');
  assert.equal(claimRow.unit, '1');
  assert.equal(claimRow.on_behalf_of, '鱼');

  // 换席位再 claim ⇒ 拒绝（已被认走）
  const conflict = await ctx.post('/api/content-company/board/claim', { work: 'demo', stage: 'script', unit: '1', seat: 'beta', ...SIG });
  assert.equal(val(conflict).ok, false);
  assert.match(val(conflict).error, /already claimed by alpha/);

  // assign 未知席位 ⇒ 业务拒绝
  const badSeat = await ctx.post('/api/content-company/board/assign', { work: 'demo', stage: 'bible', seat: 'no-such-seat', ...SIG });
  assert.equal(val(badSeat).ok, false);
  assert.match(val(badSeat).error, /unknown seat/);

  // assign 真席位 ⇒ claimed + assignedBy=director + 台账行
  const assign = await ctx.post('/api/content-company/board/assign', { work: 'demo', stage: 'bible', seat: 'bible-keeper', ...SIG });
  assert.equal(val(assign).ok, true);
  assert.equal(val(assign).task.seat, 'bible-keeper');
  assert.equal(val(assign).task.assignedBy, 'director');
  const snap2 = ctx.snapshot();
  const assignRow = snap2.stage_log.find((l) => l.event === 'assign' && l.work === 'demo' && l.stage === 'bible');
  assert.ok(assignRow);
  assert.equal(assignRow.seat, 'bible-keeper');
  assert.equal(assignRow.session_key, 'sess-regression');

  // done ⇒ status done + completedAt + 台账行；再 done ⇒ 拒绝
  const done = await ctx.post('/api/content-company/board/done', { work: 'demo', taskId: val(assign).task.id, ...SIG });
  assert.equal(val(done).ok, true);
  assert.equal(val(done).task.status, 'done');
  assert.ok(val(done).task.completedAt);
  const snap3 = ctx.snapshot();
  assert.ok(snap3.stage_log.some((l) => l.event === 'done' && l.work === 'demo' && l.stage === 'bible'));
  const again = await ctx.post('/api/content-company/board/done', { work: 'demo', taskId: val(assign).task.id, ...SIG });
  assert.equal(val(again).ok, false);
  assert.match(val(again).error, /already done/);

  // board 列表：columns 三桶
  const board = await ctx.post('/api/content-company/board', { work: 'demo' });
  assert.equal(val(board).ok, true);
  assert.deepEqual(Object.keys(val(board).columns), ['todo', 'claimed', 'done']);
  assert.ok(val(board).columns.done.some((t) => t.stage === 'bible'));
});

test('flow/save：校验 refused + 落 work_settings + flow 读回', async () => {
  // gateOverrides 非对象 ⇒ 400
  const bad = await ctx.post('/api/content-company/flow/save', { work: 'demo', gateOverrides: ['x'], ...SIG });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error.message, /gateOverrides must be an object/);

  // 未知 stage / 未知闸 ⇒ refused（不是 400，是业务拒绝带清单）
  const refused = await ctx.post('/api/content-company/flow/save', {
    work: 'demo', gateOverrides: { 不存在的阶段: [], brief: ['G-不存在'] }, ...SIG,
  });
  assert.equal(val(refused).ok, false);
  assert.equal(val(refused).error, 'flow/save refused');
  const reasons = val(refused).refused.map((r) => r.reason);
  assert.ok(reasons.includes('unknown stage'));
  assert.ok(reasons.includes('unknown gate id'));

  // 合法保存 ⇒ 台账行 flow-change + settings 落盘
  const ok = await ctx.post('/api/content-company/flow/save', { work: 'demo', gateOverrides: { brief: [] }, ...SIG });
  assert.equal(val(ok).ok, true);
  const settings = ctx.snapshot().work_settings.find((s) => s.work === 'demo');
  assert.deepEqual(settings.flow.gateOverrides, { brief: [] });
  assert.ok(ctx.snapshot().stage_log.some((l) => l.event === 'flow-change' && l.work === 'demo'));

  // flow 读回：12 闸 + 阶段序 + 覆盖表
  const flow = await ctx.post('/api/content-company/flow', { work: 'demo' });
  assert.equal(val(flow).ok, true);
  assert.equal(val(flow).gates.length, 12);
  assert.deepEqual(val(flow).flow.gateOverrides, { brief: [] });
  assert.ok(val(flow).stages.includes('script'));
});

test('闸覆盖驱动派工：关闸 ⇒ company_next 不再报「闸未过」（handler 级）', async () => {
  // gatework 停在 brief ⇒ nextStage=bible ⇒ 默认闸 G1-bible 未批 ⇒ gateBlocked
  const before = await ctx.call('company_next', { work: 'gatework' });
  assert.equal(before.ok, true);
  assert.equal(before.nextStage, 'bible');
  assert.ok(before.gates.includes('G1-bible'));
  assert.ok(before.missingGates.includes('G1-bible'));
  assert.equal(before.gateBlocked, true, '默认闸表下应报闸未过');

  // flow/save 关掉 bible 的闸 ⇒ 同一 handler 再读 ⇒ 闸清单为空、不再 blocked
  const save = await ctx.post('/api/content-company/flow/save', { work: 'gatework', gateOverrides: { bible: [] }, ...SIG });
  assert.equal(val(save).ok, true);
  const after = await ctx.call('company_next', { work: 'gatework' });
  assert.deepEqual(after.gates, [], '覆盖表关闸后闸清单应为空');
  assert.deepEqual(after.missingGates, []);
  assert.equal(after.gateBlocked, false, '关闸 ⇒ company_next 不再产生闸阻塞');
});

test('switches：空库 ⇒ 证据显「尚未触发」（null/0），save 校验 which/on', async () => {
  const res = await ctx.post('/api/content-company/switches', { work: 'demo' });
  assert.equal(res.status, 200);
  const v = val(res);
  assert.equal(v.switches.fade.on, false);
  assert.equal(v.switches.fade.evidence.lastEventCardAt, null, '无事件卡 ⇒ null（尚未触发），绝不假成功');
  assert.equal(v.switches.conductor.evidence.runCount, 0);

  // which 校验
  const badWhich = await ctx.post('/api/content-company/switches/save', { work: 'demo', which: '别的', on: true });
  assert.equal(badWhich.status, 400);
  assert.match(badWhich.body.error.message, /which must be/);
  // on 必须是布尔
  const badOn = await ctx.post('/api/content-company/switches/save', { work: 'demo', which: 'fade', on: 'yes' });
  assert.equal(badOn.status, 400);
  assert.match(badOn.body.error.message, /on must be a boolean/);

  const ok = await ctx.post('/api/content-company/switches/save', { work: 'demo', which: 'fade', on: true });
  assert.equal(val(ok).ok, true);
  const settings = ctx.snapshot().work_settings.find((s) => s.work === 'demo');
  assert.equal(settings.switches.fade.on, true);
  assert.equal(settings.switches.conductor.on, false);
  // 读回一致
  const back = await ctx.post('/api/content-company/switches', { work: 'demo' });
  assert.equal(val(back).switches.fade.on, true);
  assert.equal(val(back).switches.conductor.on, false);
});

test('discussions：create/reply/conclude（to=decision 落台账，缺署名 400）', async () => {
  const created = await ctx.post('/api/content-company/discussions/create', { work: 'demo', title: '开篇走向', seats: ['lead-writer'] });
  assert.equal(val(created).ok, true);
  const discId = val(created).discussion.id;

  const noTitle = await ctx.post('/api/content-company/discussions/create', { work: 'demo' });
  assert.equal(noTitle.status, 400);

  const replied = await ctx.post('/api/content-company/discussions/reply', { id: discId, text: '从误会开场', seat: 'lead-writer' });
  assert.equal(val(replied).ok, true);
  const noText = await ctx.post('/api/content-company/discussions/reply', { id: discId, text: '  ' });
  assert.equal(noText.status, 400);

  // conclude 不带 to ⇒ 不落台账
  const plain = await ctx.post('/api/content-company/discussions/conclude', { id: discId, conclusion: '照误会开场走' });
  assert.equal(val(plain).ok, true);
  assert.equal(val(plain).discussion.status, 'concluded');
  assert.equal(val(plain).ledgerRowId, null);

  // 新讨论 to=decision：缺署名 ⇒ 400；带署名 ⇒ 台账行 discussion_decision
  const d2 = await ctx.post('/api/content-company/discussions/create', { work: 'demo', title: '结局归属' });
  const noSig = await ctx.post('/api/content-company/discussions/conclude', { id: val(d2).discussion.id, to: 'decision' });
  assert.equal(noSig.status, 400);
  const withSig = await ctx.post('/api/content-company/discussions/conclude', {
    id: val(d2).discussion.id, to: 'decision', conclusion: '归读者', ...SIG,
  });
  assert.equal(val(withSig).ok, true);
  assert.ok(val(withSig).ledgerRowId);
  const row = ctx.snapshot().stage_log.find((l) => l.event === 'discussion_decision');
  assert.ok(row);
  assert.equal(row.on_behalf_of, '鱼');
  assert.match(row.reason, /讨论转决策：结局归属/);
});

test('recruits：add 校验 + 名册缺失不抛错；seats-detail 形状', async () => {
  const noId = await ctx.post('/api/content-company/recruits/add', { work: 'demo' });
  assert.equal(noId.status, 400);
  assert.match(noId.body.error.message, /expertId or name is required/);

  const added = await ctx.post('/api/content-company/recruits/add', { work: 'demo', name: '某编辑', note: '试招' });
  assert.equal(val(added).ok, true);
  assert.equal(val(added).recruit.status, 'recruited');

  const res = await ctx.post('/api/content-company/recruits', { work: 'demo' });
  assert.equal(val(res).ok, true);
  assert.ok(Array.isArray(val(res).experts.entries));
  assert.ok(Array.isArray(val(res).experts.occupations));
  assert.ok(Array.isArray(val(res).team));
  assert.ok(val(res).team.some((r) => r.name === '某编辑'));
  assert.ok(Number.isFinite(val(res).experts.total), 'experts.total 必须返回（面板显示库内专家数）');

  // 同项目重复招募被拒（用户反馈：专家可以被招募很多次）
  const dup = await ctx.post('/api/content-company/recruits/add', { work: 'demo', name: '某编辑', note: '再招' });
  assert.equal(val(dup).ok, false);
  assert.match(val(dup).error, /已在/);

  // 专家去向（跨项目聚合）：招募行要能在 placements 里看到去了哪个项目
  assert.ok(Array.isArray(val(res).placements));
  assert.ok(val(res).placements.some((p) => p.name === '某编辑' && p.works.some((w) => w.work === 'demo')));

  const seats = await ctx.post('/api/content-company/seats-detail', { work: 'demo' });
  assert.equal(val(seats).ok, true);
  assert.ok(Array.isArray(val(seats).seats));
  const bk = val(seats).seats.find((s) => s.slug === 'bible-keeper');
  assert.ok(bk, '真实席位目录里应有 bible-keeper');
  assert.ok(Array.isArray(bk.problems));
  assert.ok(Array.isArray(bk.authorizedPaths));
});
