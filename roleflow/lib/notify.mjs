/**
 * M4 决策队列：两级投递（TECHNICAL.md §2.4，AC-7/8/9）。
 *
 * queueDelivery 在「pending 提案产生后」由 index.js handler 层调用
 * （claimTask/advanceTask/transferTask 返回 ok 后）：
 *   ① 会话推送 best-effort —— transport.pushSummary(sessionKey, 摘要)，
 *      transport 由 index.js 从 ctx 组装（ctx.sessions.get + ctx.subagents.sendMessage）；
 *   ② inbox 必落 —— putInbox 落一行 {decisionId, askedFill, humanId, channel,
 *      result, reason, createdAt}，「有 pending 必有收件箱记录」（anti-goal 5 防投递静默）；
 *   ③ 异常全包 —— notify 任何异常不得让主回执失败（AC-8：投递失败不阻塞决策生成），
 *      失败/跳过原因如实记录（AC-8「如实记录」/ AC-11「明示原因」）。
 *
 * 通道解析：askedFill →(fills 表 getFill)→ humanId → identity.channelsForPerson(humanId)
 * → sessionKey 列表；未绑定 ⇒ 不推会话（AC-7「未验证绑定不投递」），inbox 记 skipped。
 * channelsForPerson 本身 fail-closed（identity.mjs：任何失败回 []），本层再兜一层。
 *
 * IM 口子：文件尾注释——预留 'im' 分支与 ctx.im.send 挂接点，本期不实现、不注册（AC-7）。
 */
import { askedOf } from './taskflow.mjs';
import { getFill, putInbox } from './store.mjs';
import { channelsForPerson as defaultChannelsForPerson } from './identity.mjs';

/** inbox 行 id 序号（同毫秒多行防撞；safeKey 会 base64url 编码，字符集无忧）。 */
let seq = 0;

function makeInboxId(decisionId) {
  seq = (seq + 1) % 100000;
  return `ibx-${decisionId || 'unknown'}-${Date.now()}-${seq}`;
}

/**
 * 推送摘要（TECHNICAL §2.4 步 2）：含 type/taskId/question 与处理指引
 * （指向 roleflow_decision_inbox 查询与 roleflow_decision_reject/close 处理）。
 */
function buildSummary(decision, askedFill, humanId) {
  const type = (decision && (decision.type || decision.kind)) || 'decision';
  const taskId = (decision && decision.taskId) || '-';
  const question = (decision && decision.question) || `确认 ${type}「${taskId}」？`;
  return [
    `[roleflow] 有一条待答决策等你处理`,
    `决策: ${decision && decision.id ? decision.id : '-'}`,
    `类型: ${type} | 任务: ${taskId}`,
    `问题: ${question}`,
    `被问人: ${askedFill || '-'}（humanId: ${humanId || '-'}）`,
    `如何处理: 用 roleflow_decision_inbox 查看；roleflow_commit 批准；` +
      `roleflow_decision_reject 带反馈打回；roleflow_decision_close 关闭`,
  ].join('\n');
}

/** 落 inbox 行；putInbox 自身抛错也不冒泡，返回合成行（保证调用方永远拿到一个行对象）。 */
async function writeRow(store, row) {
  const base = { ...row, createdAt: row.createdAt || new Date().toISOString() };
  if (!store || typeof store.putRecord !== 'function') return base;
  try {
    return await putInbox(store, base);
  } catch (error) {
    return { ...base, result: 'failed', reason: base.result === 'delivered'
      ? `inbox 落账失败：${error && error.message ? error.message : error}`
      : base.reason };
  }
}

/**
 * 两级投递入口（蓝图接口）：
 *   queueDelivery(deps:{transport:{pushSummary(sessionKey,text):Promise<{ok,reason}>},
 *                       channelsForPerson?:(personId)=>Promise<string[]>},
 *                 store, decision) → Promise<inboxRow>
 * deps.channelsForPerson 可注入（测试用）；缺省用 identity.mjs 的 fail-closed 实现
 * （需 index.js 先 loadIdentityHost(ctx)，未加载 ⇒ 回 [] ⇒ skipped，方向安全）。
 * @returns {Promise<object>} inbox 行（含 result/reason；任何路径都不抛错）
 */
export async function queueDelivery(deps = {}, store, decision) {
  const transport = deps && deps.transport && typeof deps.transport.pushSummary === 'function'
    ? deps.transport
    : null;
  const resolveChannels = deps && typeof deps.channelsForPerson === 'function'
    ? deps.channelsForPerson
    : defaultChannelsForPerson;

  let askedFill = null;
  let humanId = null;
  let channels = [];
  let channelError = null;
  const failures = [];
  let pushed = 0;

  try {
    /* 步 1：askedFill → humanId → sessionKey 列表 */
    askedFill = askedOf(decision) || null;
    if (!askedFill) {
      return await writeRow(store, {
        id: makeInboxId(decision && decision.id),
        decisionId: (decision && decision.id) || null,
        askedFill: null, humanId: null, channel: 'inbox',
        result: 'skipped', reason: 'askedFill 解析不到（孤儿组，无人可问）',
      });
    }
    if (store) {
      const fill = await getFill(store, askedFill);
      humanId = (fill && fill.humanId) || null;
    }
    if (!humanId) {
      return await writeRow(store, {
        id: makeInboxId(decision.id),
        decisionId: decision.id, askedFill, humanId: null, channel: 'inbox',
        result: 'skipped', reason: `askedFill「${askedFill}」查不到 fill 行或缺 humanId`,
      });
    }
    try {
      channels = (await resolveChannels(humanId)) || [];
    } catch (error) {
      channelError = error && error.message ? error.message : String(error);
      channels = [];
    }
    if (!channels.length) {
      return await writeRow(store, {
        id: makeInboxId(decision.id),
        decisionId: decision.id, askedFill, humanId, channel: 'inbox',
        result: 'skipped',
        reason: channelError
          ? `通道解析失败：${channelError}（AC-7：未验证绑定不投递）`
          : 'person 无已绑定会话通道（AC-7：未验证绑定不投递）',
      });
    }

    /* 步 2：会话推送 best-effort（逐通道；transport 缺失/抛错都如实记账） */
    if (!transport) {
      return await writeRow(store, {
        id: makeInboxId(decision.id),
        decisionId: decision.id, askedFill, humanId,
        channel: `session:${channels.join(',')}`,
        result: 'skipped', reason: 'transport 未注入（会话推送通道不可用，收件箱承载）',
      });
    }
    const summary = buildSummary(decision, askedFill, humanId);
    for (const sessionKey of channels) {
      try {
        const r = await transport.pushSummary(sessionKey, summary);
        if (r && r.ok) pushed += 1;
        else failures.push(`${sessionKey}: ${(r && r.reason) || 'transport 未回 ok'}`);
      } catch (error) {
        failures.push(`${sessionKey}: 投递抛错（${error && error.message ? error.message : error}）`);
      }
    }

    /* 步 3：无论推送成败，落 inbox 行（anti-goal 5） */
    const delivered = pushed > 0;
    const reason = delivered
      ? (failures.length ? `部分通道失败：${failures.join('；')}` : undefined)
      : (transport ? failures.join('；') : 'transport 未注入');
    return await writeRow(store, {
      id: makeInboxId(decision.id),
      decisionId: decision.id, askedFill, humanId,
      channel: `session:${channels.join(',')}`,
      result: delivered ? 'delivered' : 'failed',
      ...(reason ? { reason } : {}),
    });
  } catch (error) {
    /* 步 ③ 兜底：任何未预期异常都不冒泡（AC-8），inbox 侧尽力记一行 failed */
    const message = error && error.message ? error.message : String(error);
    return await writeRow(store, {
      id: makeInboxId(decision && decision.id),
      decisionId: (decision && decision.id) || null,
      askedFill, humanId,
      channel: channels && channels.length ? `session:${channels.join(',')}` : 'inbox',
      result: 'failed', reason: `notify 内部异常：${message}`,
    });
  }
}

/* ── IM 口子（AC-7「IM 留口子不实现」；PLAN :295「M4 先做会话内+收件箱、IM 等桥」）──
 * 宿主 API 已证实存在：ctx.im.send(chatKey, content, options?)。
 * 未来挂接点在 index.js 的 transport 组装处加 'im' 分支：
 *   deps.transport = { pushSummary, pushIM: (chatKey, text) => ctx.im.send(chatKey, text) }
 * inbox 行 channel 字段已预留 'im:<chatKey>' 形态（TECHNICAL §1.2）。
 * 本期不实现、不注册：本文件不调用 ctx.im，也不读 deps.transport.pushIM。
 */