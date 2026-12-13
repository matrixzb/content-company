/**
 * roleflow-identity — 词表 + 工具描述符（M0 只做身份层）。
 *
 * 口径来源（docs/PLAN-ROLEFLOW-PLUGIN.md）：
 *   :281  M0 = Person CRUD + 渠道绑定 + `roleflow_whoami` + 只读面板
 *   :316  Person 存 `ctx.storage('roleflow-person')`，三工具 person_add / person_bind / whoami
 *   D4（content-company-ledger-memory/decisions/D4.md）：角色五个＝开发/测试/审查/验收/质量闸
 * 纪律：这里只声明，不落盘、不判断该不该干（判断归 M1 之后的空间层与闸）。
 */

export const NS = 'roleflow-identity';

/**
 * 单表 `persons`，渠道内嵌成数组。
 * 单元名从 PLAN :316 的 `roleflow-person` 改成下划线形：kv 单元名不许有连字符，
 * 实测报错原文 `invalid unit name 'roleflow-person'`（对照既有用量：`content_company`、`dsh_company`）。
 */
export const STORE_UNIT = 'roleflow_person';
export const PERSON_TABLE = 'persons';

/** 角色 id 固定五个（D4）。M0 不做角色权限推导，只登记与回显。 */
export const ROLE_IDS = ['dev', 'qa', 'review', 'accept', 'qa-gate'];
export const ROLE_LABELS = {
  dev: '开发', qa: '测试', review: '审查', accept: '验收', 'qa-gate': '质量闸',
};

/** 渠道类型＝人在现实里的入口（PLAN §身份层：QQ / 微信 / 企业微信 / 网页 / CLI；子代理另算一类）。 */
export const CHANNEL_TYPES = ['qq', 'wechat', 'wechat_work', 'web', 'cli', 'subagent'];

const jsonOutput = (label) => ({
  schema: { type: 'object' },
  render(_args, value) {
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 1);
    return [{ type: 'text', text: `${label}\n${text}` }];
  },
});

export const TOOL_NAMES = [
  'roleflow_person_add', 'roleflow_person_bind', 'roleflow_whoami',
  'roleflow_person_update', 'roleflow_person_unbind', 'roleflow_person_delete',
];

export const TOOL_DEFINITIONS = [
  {
    name: 'roleflow_person_add',
    description:
      '登记一个自然人（Person）：名字 + 他持有的角色（五个之一或多）。一个人一条记录，跨渠道共用；'
      + '同名不合并、不覆盖（要改走 roleflow_person_bind 或后续更新工具）。只写身份，不建任务、不改阶段。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        name: { type: 'string', description: '人的名字（面板显示用，如「小陈」）' },
        roles: {
          type: 'array', items: { type: 'string', enum: ROLE_IDS },
          description: '他持有的角色（dev/qa/review/accept/qa-gate），可多个',
        },
        note: { type: 'string', description: '可选：备注（岗位、习惯、代号说明）' },
      },
      required: ['name', 'roles'],
    },
    output: jsonOutput('登记回执（person 行）'),
  },
  {
    name: 'roleflow_person_bind',
    description:
      '把一条渠道身份绑到 Person 上（QQ/微信/企业微信/网页/CLI/子代理）。'
      + '同一 (type, externalId) 只能属于一个人：已被别人绑定会被打回，绝不静默改绑（D10：身份没底就不认人）。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        person: { type: 'string', description: 'Person id 或名字（id 优先；名字重名时报错要求用 id）' },
        type: { type: 'string', enum: CHANNEL_TYPES, description: '渠道类型' },
        externalId: { type: 'string', description: '该渠道里的身份标识（QQ 号 / 企微 userId / 会话账号名）' },
        sessionKey: { type: 'string', description: '可选：对应的 DSH 会话标识（IM bridge 的 sessionKey，用于消息↔人对上号）' },
        note: { type: 'string', description: '可选：备注（如「小号，只在群里出现」）' },
      },
      required: ['person', 'type', 'externalId'],
    },
    output: jsonOutput('绑定回执（person 行 + 绑定结果）'),
  },
  {
    name: 'roleflow_whoami',
    description:
      '只读：给定渠道身份（或会话标识），回答「这条消息是谁发的、他持有哪些角色」。'
      + '命中不了就返回 needsBinding:true + 候选清单，绝不猜人（M0 验收项）。不写任何东西。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        type: { type: 'string', enum: CHANNEL_TYPES, description: '可选：渠道类型（与 externalId 一起给最准）' },
        externalId: { type: 'string', description: '可选：渠道身份标识' },
        sessionKey: { type: 'string', description: '可选：DSH 会话标识（bridge 落盘后由调用方带过来）' },
      },
      required: [],
    },
    output: jsonOutput('身份判定（只读）'),
  },
  {
    name: 'roleflow_person_update',
    description:
      '改一个人的 roles 和/或 note（只改身份，不建任务、不改阶段）。按 id 定位，名字也行但重名会打回要求用 id。'
      + 'roles 是整表替换（要加/减一个就先读现值再传全量）；含非法取值直接打回，不收下合法的丢掉非法的。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        person: { type: 'string', description: 'Person id 或名字（id 优先；名字重名时报错要求用 id）' },
        roles: {
          type: 'array', items: { type: 'string', enum: ROLE_IDS },
          description: '新的完整角色表（dev/qa/review/accept/qa-gate，至少一个）；不传 = 不改 roles',
        },
        note: { type: 'string', description: '新的备注；传空串清空；不传 = 不改 note' },
      },
      required: ['person'],
    },
    output: jsonOutput('更新回执（ok/changed/before/after）'),
  },
  {
    name: 'roleflow_person_unbind',
    description:
      '摘掉某个人的**一条**渠道绑定（按 person + type + externalId）。同一人其它渠道不受影响。'
      + '目标不存在时返回 ok:false 并点名缺什么，绝不静默成功（改绑 = 先解绑再绑定，这里不代做改绑）。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        person: { type: 'string', description: 'Person id 或名字（id 优先；名字重名时报错要求用 id）' },
        type: { type: 'string', enum: CHANNEL_TYPES, description: '渠道类型' },
        externalId: { type: 'string', description: '要摘掉的渠道身份标识（须与该人现有绑定完全一致）' },
      },
      required: ['person', 'type', 'externalId'],
    },
    output: jsonOutput('解绑回执（ok/changed/removed/before/after）'),
  },
  {
    name: 'roleflow_person_delete',
    description:
      '删掉一个人及其全部渠道绑定（只删身份记录，不碰任务与阶段）。破坏性操作：必须显式传 confirm 且内容包含该人的 id，否则拒绝。'
      + '删完 roleflow_whoami 不再命中这个人（其渠道身份回到 needsBinding）。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        person: { type: 'string', description: 'Person id 或名字（id 优先；名字重名时报错要求用 id）' },
        confirm: { type: 'string', description: '确认文本，必须包含该人的 person id（如「确定删除 xiaochen」）；不含 id 会被拒绝' },
      },
      required: ['person', 'confirm'],
    },
    output: jsonOutput('删除回执（ok/changed/deleted/removedChannels/before/after）'),
  },
];
