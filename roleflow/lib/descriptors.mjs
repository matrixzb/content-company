/**
 * roleflow — 存储单元、角色种子与工具定义（描述符只此一处）。
 *
 * 单元名不许带连字符（实测报错原文：invalid unit name 'roleflow-person'），
 * 故用 `roleflow_role`，与 roleflow-identity 的 `roleflow_person`（lib/descriptors.mjs:18）同形。
 * 八张表（M4 起）：roles / holds / soa_violations + positions / fills / tasks / decisions + inbox。
 * 后五张的表名常量在 `store.mjs`（状态机与编排层用），这里只重复前三张。
 *
 * ★ version 只加字段不 bump（PLAN §11：`version` 一改旧记录整批作废）。
 */

export const NS = 'roleflow';
export const STORE_UNIT = 'roleflow_role';
export const TABLE_ROLES = 'roles';
export const TABLE_HOLDS = 'holds';
export const TABLE_VIOLATIONS = 'soa_violations';

/** 角色 id 与 roleflow-identity 的五个角色一致（decisions/D4.md），两层用同一套词汇才接得上。 */
export const ROLE_IDS = ['dev', 'qa', 'review', 'accept', 'qa-gate'];

/**
 * 角色种子：首次打开存储时写入，之后以表里的行为准（面板/工具可改）。
 * soa 互斥对默认只有 dev↔accept（PLAN `:170`），对称写在两侧便于单看一个角色就知道互斥谁。
 * grants 用 PLAN `:168` 的**结构化**形状（mayTransition / mayCommit / mayClaim），不摊平成动词字符串：
 * M3 的状态机要按 (from→to) 查授权，摊平后那条信息就没了。状态名对齐 teamflow 卡片状态序
 * （待办→开发中→待测试→测试中→待验收→已验收|打回，PLAN §4.4）。
 */
export const DEFAULT_ROLES = [
  { id: 'dev', label: '开发', soa: [['dev', 'accept']], quota: { maxConcurrent: 3 },
    grants: { mayTransition: ['待办→开发中', '开发中→待测试'], mayCommit: [], mayClaim: ['task'] } },
  { id: 'qa', label: '测试', soa: [], quota: { maxConcurrent: 3 },
    grants: { mayTransition: ['待测试→测试中', '测试中→待验收'], mayCommit: [], mayClaim: ['task'] } },
  { id: 'review', label: '审查', soa: [], quota: { maxConcurrent: 3 },
    grants: { mayTransition: [], mayCommit: ['review'], mayClaim: ['task'] } },
  { id: 'accept', label: '验收', soa: [['accept', 'dev']], quota: { maxConcurrent: 1 },
    grants: { mayTransition: ['待验收→已验收', '待验收→打回'], mayCommit: ['acceptance'], mayClaim: ['task'] } },
  { id: 'qa-gate', label: '质量闸', soa: [], quota: { maxConcurrent: 1 },
    grants: { mayTransition: [], mayCommit: ['qa-gate'], mayClaim: [] } },
];

function jsonOutput(label, schema) {
  return {
    // schema 缺省给宽松的 object；能确定返回键的工具都传具体 schema，
    // 面板与调用方才敢按字段取值，而不是把 JSON 当文本读。
    schema: schema || { type: 'object' },
    render(_args, value) {
      return [{ type: 'text', text: `${label}\n${JSON.stringify(value, null, 2)}` }];
    },
  };
}

/** 写工具共用的回执骨架：ok + error（打回时）+ 各工具自己的键。 */
const baseWrite = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    error: { type: 'string', description: '打回原因（带下一步该调哪个工具名）' },
  },
  required: ['ok'],
};

const SCOPE_DESC = '授权范围：`global` / `space:<空间id>` / `task:<任务id>`（缺省 = global，覆盖该人所有事项）';

/**
 * 身份闸三参数（M4）：whoami 解析会话 → person，再与决策被问人（askedFill.humanId）比对；
 * 缺参 / 解析不到 → 一律拒绝（`identity_unavailable` / `not_bound`，fail-closed）。
 * 与 fill/human/position 并存：后者供 authorize/SOA 用，这组供身份闸用（TECHNICAL §2.1）。
 */
const IDENTITY_PARAMS = {
  sessionKey: { type: 'string', description: '可选：DSH 会话标识（与 type+externalId 二选一），供 whoami 身份闸' },
  type: { type: 'string', description: '可选：渠道类型（qq/wechat/wechat_work/web/cli/subagent），与 externalId 配合' },
  externalId: { type: 'string', description: '可选：该渠道里的身份标识（QQ 号 / 企微 userId / 会话账号名），与 type 配合' },
};

export const TOOL_DEFINITIONS = [
  {
    name: 'roleflow_role_list',
    description: '读角色定义（五个角色的动作授权 grants、配额 quota、SOA 互斥对）与当前活授权条数。只读。',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
    output: jsonOutput('角色定义：', {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        roles: {
          type: 'array',
          description: '每行：{id, label, grants{mayTransition,mayCommit,mayClaim}, soa[]（成对声明原值）, mutuallyExclusiveWith[]（摊平后的互斥对象）, quota, activeHolders[], conflicts[]}',
        },
        activeHolds: { type: 'integer', description: '当前活持有总条数' },
      },
      required: ['ok', 'roles'],
    }),
  },
  {
    name: 'roleflow_role_grant',
    description: '给某人授予一个角色（写一条 RoleHolding）。同一角色跨事项受 quota.maxConcurrent 配额约束（PLAN :169）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        human: { type: 'string', description: '被授权人（Person id 或名字；本包不校验它是否存在于 roleflow_person，见 README 的已知限制）' },
        role: { type: 'string', description: `角色 id：${ROLE_IDS.join(' / ')}` },
        scope: { type: 'string', description: SCOPE_DESC },
        expiresAt: { type: 'string', description: '可选：ISO 到期时间（到期后判定自动失效）' },
        reason: { type: 'string', description: '可选：授权理由（进审计行）' },
        // grantedBy 早被 store.grantRole 读去写审计的 grantedBy 字段，但 parameters 是
        // additionalProperties:false —— 不声明它，这个审计字段永远是空的。
        grantedBy: { type: 'string', description: '可选：谁给的这条持有（写审计，可省）' },
      },
      required: ['human', 'role'],
    },
    output: jsonOutput('授权结果：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        hold: { type: 'object', description: '新落（或重复时原有）的 RoleHolding 行' },
        quota: {
          type: 'object',
          description: '配额现值：{max, held}（打回时也带，调用方才知道自己撞了哪条线）',
        },
      },
    }),
  },
  {
    name: 'roleflow_role_revoke',
    description: '撤销某人的角色持有（落 revokedAt，不物理删，审计链保留）。可按 scope 缩窄，不给就撤该人该角色全部活持有。撤销会级联带走经他委托出去的同角色同范围子持有（PLAN :198）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        human: { type: 'string', description: '被撤销人' },
        role: { type: 'string', description: `角色 id（不给 = 撤该人全部角色）` },
        scope: { type: 'string', description: SCOPE_DESC },
        reason: { type: 'string', description: '可选：撤销理由（写进行）' },
      },
      required: ['human'],
    },
    output: jsonOutput('撤销结果：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        revoked: { type: 'array', description: '本次撤掉的持有 id 列表' },
        count: { type: 'integer', description: '本人被撤的条数' },
        cascaded: {
          type: 'array',
          description: '被级联带走的受托持有 [{id, humanId, roleId}]（委托链上的行，不是本人的）',
        },
        cascadeCount: { type: 'integer', description: '级联条数（与 count 分开计，面板才知道几条是本人的）' },
      },
    }),
  },
  {
    name: 'roleflow_role_delegate',
    description: '在时限内把某事项上的角色委托给另一人（PLAN :198，审计链保留 delegatedBy）。委托人必须自己对该事项持有该角色。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        from: { type: 'string', description: '委托人（必须已持有该角色）' },
        to: { type: 'string', description: '受托人' },
        role: { type: 'string', description: `角色 id：${ROLE_IDS.join(' / ')}` },
        scope: { type: 'string', description: `委托必须落到具体事项：${SCOPE_DESC}` },
        expiresAt: { type: 'string', description: '可选：委托到期时间（ISO）' },
        reason: { type: 'string', description: '可选：委托理由' },
      },
      // scope 在 store.delegateRole 里是硬要求（不许 global），这里却曾只 required 三项：
      // 调用方漏传就会白吃一次「scope 取值：global / space:<id> / task:<id>」的往返。
      required: ['from', 'to', 'role', 'scope'],
    },
    output: jsonOutput('委托结果：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        hold: { type: 'object', description: '受托方的 RoleHolding 行（带 delegatedBy / grantedBy）' },
        chain: { type: 'string', description: '审计链可读形式，如「小陈 → 小周」' },
        quota: { type: 'object', description: '受托方配额现值 {max, held}（撞额度时带）' },
      },
    }),
  },
  {
    name: 'roleflow_role_holds',
    description: '读 RoleHolding：某人（或全部人）当前的角色持有，含直接授予与受托，附过期/撤销标记。只读。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        human: { type: 'string', description: '可选：只看某人' },
        includeInactive: { type: 'boolean', description: '可选：true = 连过期/已撤销的历史行一起给（默认只给活行）' },
      },
      required: [],
    },
    output: jsonOutput('角色持有：', {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        holds: {
          type: 'array',
          description: '每行 RoleHolding：{id, humanId, roleId, scope{kind,id}, grantedBy, delegatedBy, grantedAt, expiresAt, revokedAt, reason, active, expired}',
        },
      },
      required: ['ok', 'holds'],
    }),
  },
  {
    name: 'roleflow_soa_check',
    description: '判定「某人能否以某角色对某事项动作」（PLAN :197）。拒绝时写一条 soa_violation 留痕。targetActors 由调用方提供（该事项上已动作的人），本包不自造事件流。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        human: { type: 'string', description: '要动作的人' },
        role: { type: 'string', description: `以哪个角色：${ROLE_IDS.join(' / ')}` },
        target: { type: 'string', description: '事项：`task:<id>` / `space:<id>`（也可只写 id，按 task 处理）' },
        targetActors: {
          type: 'array',
          description: '该事项上已动作的人（调用方从自己的事件流取，如 content-company 的 stage_log）：`[{ human, role }]`',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              human: { type: 'string', description: '已动作的人（Person id 或名字）' },
              role: { type: 'string', description: '他当时用的角色 id' },
            },
            required: ['human'],
          },
        },
        at: { type: 'string', description: '可选：按哪个时刻判定（ISO，缺省 = 现在）' },
        viaSession: { type: 'string', description: '可选：发起这次判定的会话标识（写进违规行，便于追溯）' },
      },
      required: ['human', 'role', 'target'],
    },
    output: jsonOutput('SOA 判定：', {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        allowed: { type: 'boolean', description: '判定结论：true = 放行' },
        rule: { type: 'string', description: '命中的规则：unknown-role / no-holding / soa-holding-conflict / soa-self-approval' },
        detail: { type: 'string', description: '打回理由（带下一步该调哪个工具名）' },
        via: { type: 'string', description: '生效路径：direct（本人持有）/ delegated（受托）' },
        viaFrom: { type: 'string', description: 'delegated 时：委托人' },
        held: { type: 'object', description: '参与判定的 RoleHolding 行' },
        violationId: { type: 'string', description: '拒绝时落下的 soa_violations 行 id（审计链不断）' },
        violationCount: { type: 'integer', description: '本库累计违规条数' },
      },
    }),
  },
  {
    name: 'roleflow_soa_violations',
    description: '读 SOA 违规账（soa_violations）：每次判定被拒都自动落一行，带触发人、当时用的角色、事项、命中规则、生效路径（direct / delegated）、参与判定的持有、以及调用方传入的「当时在该事项上动作的人」。只读，不改任何东西。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        human: { type: 'string', description: '可选：只看某人（触发这次判定的人）' },
        rule: { type: 'string', description: '可选：只看某条规则：no-holding / soa-holding-conflict / soa-self-approval / unknown-role' },
        limit: { type: 'integer', description: '最多几条（默认 50，最新在前）' },
      },
      required: [],
    },
    output: jsonOutput('SOA 违规账：', {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        violations: {
          type: 'array',
          description: '每行：{id, at, humanId, roleId, target, rule, detail, via, viaFrom, actorsSeen[{human,role}], viaSession, createdAt}。target 是事项（space 级时不带 space 键）。',
        },
      },
      required: ['ok', 'violations'],
    }),
  },

  // ── M3 岗位层（权限挂岗位，人挂在岗位上：`Position` + `PositionFill`）──────────
  {
    name: 'roleflow_position_grant',
    description: '建一个岗位（Position：roleId + scope + grants 边名）并把人挂上去（PositionFill）。★ 状态机只认 fill，不认裸人名 —— 没有 fill 的人 claim/迁移一律 `no_fill`。岗位 id 是 `roleId.scope`，重复调用等于更新该岗位的 grants。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        roleId: { type: 'string', description: `岗位对应的角色 id：${ROLE_IDS.join(' / ')}` },
        scope: { type: 'string', description: '岗位范围，缺省 `*`（不限事项）。与 holds 的 scope 词汇同源（`global`/`space:x`/`task:x`/`*`）。' },
        grants: {
          type: 'object',
          description: '岗位授权（对象，不是数组）：`{mayClaim:[边名...], mayTransition:[边名...]}`，边名写 `待办→开发中` 这种 from→to，`*` = 放开该机器的全部合法边（不能造边）。',
          additionalProperties: true,
        },
        title: { type: 'string', description: '可选：岗位名（面板显示）' },
        human: { type: 'string', description: '可选：同时把这个人挂上岗位（不给就只建岗位，之后可再挂多人）' },
        fillId: { type: 'string', description: '可选：指定 fill id（缺省 `fill-<human>-<positionId>`）' },
      },
      required: ['roleId'],
    },
    output: jsonOutput('岗位授予结果：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        position: { type: 'object', description: '岗位行（含 grants 现值）' },
        fill: { type: 'object', description: '新挂的 PositionFill；没给 human 时此字段为 null（DSH schema 不收 type 数组，故标 object、以描述注明可空）' },
      },
    }),
  },
  {
    name: 'roleflow_position_list',
    description: '读岗位层：所有 Position（含 grants）+ 在位 PositionFill。只读，面板与工具同一口径。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        human: { type: 'string', description: '可选：只看这个人名下的 fill' },
      },
      required: [],
    },
    output: jsonOutput('岗位层现状：', {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        positions: { type: 'array', description: 'Position 行：{id, roleId, scope, title, grants{mayClaim,mayTransition}}' },
        fills: { type: 'array', description: '在位 PositionFill：{id, positionId, humanId, roleId, scope, actorRef}' },
      },
      required: ['ok', 'positions', 'fills'],
    }),
  },
  {
    name: 'roleflow_position_revoke',
    description: '让某人退位（fill 标 removed，留审计行）。★ 岗位行不动 —— 权限挂在岗位上，人退了岗位还在，可直接再挂别人。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        fill: { type: 'string', description: 'PositionFill id（最精确）' },
        human: { type: 'string', description: '按人退位：名下多条 fill 时会回 `actor_ambiguous`，要求改给 fill' },
        position: { type: 'string', description: '可选：按岗位缩窄（`roleId.scope`）' },
        reason: { type: 'string', description: '可选：退位理由（写进 fill 行）' },
      },
      required: [],
    },
    output: jsonOutput('退位结果：', {
      ...baseWrite,
      properties: { ...baseWrite.properties, fillId: { type: 'string' }, positionId: { type: 'string' } },
    }),
  },

  // ── M3 任务卡（两段式：第一段产 proposal/Decision，第二段 roleflow_commit 才落库）──
  {
    name: 'roleflow_task_create',
    description: '建一张任务卡（task/bug/req 三条线，初始态分别是 待办/待认领/待办）。id 由工具自造（ascii 标题转 slug，中文走时间戳36，重名追加 -2/-3）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        kind: { type: 'string', enum: ['task', 'bug', 'req'], description: '任务线（缺省 task）' },
        title: { type: 'string', description: '标题' },
        space: { type: 'string', description: '可选：所属 space id' },
        reason: { type: 'string', description: '可选：建卡理由' },
      },
      required: ['title'],
    },
    output: jsonOutput('建卡结果：', {
      ...baseWrite,
      properties: { ...baseWrite.properties, task: { type: 'object', description: '任务行（含 status/assigneeFill）' } },
    }),
  },
  {
    name: 'roleflow_task_claim',
    description: '认领待认领态的任务（task 待办→开发中 / bug 待认领→处理中 / req 待办→进行中）。★ 这是第一段：成功只写 pending 决策，任务状态**不变**，要 `roleflow_commit` 带 decisionId 才生效。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskId: { type: 'string' },
        fill: { type: 'string', description: 'PositionFill id（不给则按 human 查其名下唯一 fill）' },
        human: { type: 'string', description: '按人认领（多 fill 时回 `actor_ambiguous`）' },
        position: { type: 'string', description: '可选：按岗位缩窄定位 fill' },
        reason: { type: 'string', description: '可选：认领理由' },
        subagent_ref: { type: 'string', description: '可选：打回续问的目标会话（SessionId）——之后打回时向该 ref 原会话续问、不新建子代理；缺失则打回降级收件箱并明示原因' },
      },
      required: ['taskId'],
    },
    output: jsonOutput('认领（待确认）：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        pending: { type: 'boolean', description: 'true = 已写 pending 决策，还没改任务' },
        decisionId: { type: 'string', description: '把它交给 `roleflow_commit`' },
        from: { type: 'string' },
        to: { type: 'string' },
      },
    }),
  },
  {
    name: 'roleflow_task_advance',
    description: '推进任务状态（第一段）。边不合法 → `illegal_edge`；岗位没这条边的授权 → `transition_not_granted`；同人既开发又验收 → 拒绝并落 soa_violations。生效同样要 `roleflow_commit`。任意态→`需人工` 免授权（PLAN :208）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskId: { type: 'string' },
        to: { type: 'string', description: '目标状态（必须是该线当前态的合法出边；状态序见 lib/taskflow.mjs MACHINES）' },
        fill: { type: 'string' },
        human: { type: 'string' },
        position: { type: 'string' },
        reason: { type: 'string' },
        subagent_ref: { type: 'string', description: '可选：打回续问的目标会话（SessionId）；缺失则打回降级收件箱并明示原因' },
      },
      required: ['taskId', 'to'],
    },
    output: jsonOutput('推进（待确认）：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        pending: { type: 'boolean' },
        decisionId: { type: 'string' },
        from: { type: 'string' },
        to: { type: 'string' },
      },
    }),
  },
  {
    name: 'roleflow_task_transfer',
    description: '把任务移交给另一个 fill。★ 不走通用 approval：产一条 Decision，只有**接收方本人**调 `roleflow_commit` 认下才换持有人（taskflow:255 `only_target_accepts`）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskId: { type: 'string' },
        toFill: { type: 'string', description: '接收方 PositionFill id' },
        fromFill: { type: 'string', description: '发起人 fill（当前持有人；不给则按 human 定位）' },
        human: { type: 'string' },
        position: { type: 'string' },
        reason: { type: 'string' },
        subagent_ref: { type: 'string', description: '可选：打回续问的目标会话（SessionId）；缺失则打回降级收件箱并明示原因' },
      },
      required: ['taskId', 'toFill'],
    },
    output: jsonOutput('移交（等接收方认）：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        pending: { type: 'boolean' },
        decisionId: { type: 'string' },
        question: { type: 'string', description: '要问接收方的那句话' },
      },
    }),
  },
  {
    name: 'roleflow_commit',
    description: '第二段：确认第一段产出的 pending 提案。decisionId 是 transfer 类（type=transfer）→ 走接收方认移交；否则按 claim/advance 落状态。★ 批准须过会话身份闸（M4）：带 sessionKey（或 type+externalId）→ whoami 解析 person → 与决策被问人（askedFill.humanId）比对，不一致 → `not_asked` 并落审计；解析不到 → 一律拒绝（`identity_unavailable` / `not_bound`）。proposal 针对的状态已经变了 → `stale_proposal`（不覆盖别人的改动）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        decisionId: { type: 'string', description: '第一段返回的 decisionId' },
        fill: { type: 'string' },
        human: { type: 'string' },
        position: { type: 'string' },
        ...IDENTITY_PARAMS,
      },
      required: ['decisionId'],
    },
    output: jsonOutput('提交结果：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        task: { type: 'object', description: '落库后的任务行（status 已改、assigneeFill 已挂）' },
        decisionId: { type: 'string' },
      },
    }),
  },
  {
    name: 'roleflow_task_board',
    description: '读任务看板 + 待确认决策（面板、巡检、stage_log 对账读同一个口径）。另返回按被问人分组的 pending 决策队列（queue，M4：按人排队、防僵尸）。只读。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        kind: { type: 'string', enum: ['task', 'bug', 'req'] },
        status: { type: 'string', description: '可选：按状态过滤' },
        space: { type: 'string', description: '可选：按 space 过滤' },
        askedFill: { type: 'string', description: '可选：按被问 fill 过滤决策队列（按人查询）' },
      },
      required: [],
    },
    output: jsonOutput('看板：', {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        tasks: { type: 'array', description: '任务行' },
        pending: { type: 'array', description: 'status=pending 的决策/提案（两段式的中间态）' },
        queue: { type: 'array', description: 'M4 决策队列：按被问人分组的 pending 提案，每行 { decisionId, type, taskId, question, askedFill, askedHuman, waitingSec, reworkRound, awaiting }；awaiting = asked（待认领）| proposer（打回后待再提交）；askedOf() 解析不出的记录归入 askedFill:null 孤儿组并在输出注明（显式可见、不静默丢失）；空队列回 []', items: { type: 'object' } },
      },
      required: ['ok', 'tasks', 'pending'],
    }),
  },

  // ── 只读权限校验（M3：grants 校验的 dry-run 入口，PLAN :203「每次迁移必须带 actor 且校验 grants」）──
  {
    name: 'roleflow_permission_check',
    description: '只读校验「这个 PositionFill 能不能把 <kind> 线的任务从 from 认领 / 迁到 to」（claim 查 mayClaim、transition 查 mayTransition，任意态→需人工 免授权 PLAN :208）。★ 纯 dry-run：不产 pending、不写违规行、不改任务——真要动作走 roleflow_task_claim/advance，那里才落库。与只读 roleflow_soa_check 相对：soa_check 拒绝会留违规行，这个问了无痕。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        fill: { type: 'string', description: 'PositionFill id（与 human 二选一；fill 最精确，一人多 fill 时唯一可靠）' },
        human: { type: 'string', description: '按人查名下 fill：0 条→no_fill，>1 条→actor_ambiguous（要显式 fill）' },
        position: { type: 'string', description: '可选：配合 human 限定岗位 id（roleId.scope），消除多 fill 歧义' },
        kind: { type: 'string', enum: ['task', 'bug', 'req'], description: '任务线' },
        from: { type: 'string', description: '当前状态（如 待办 / 开发中 / 待验收）' },
        to: { type: 'string', description: '目标态（action=transition 必填；claim 的目标态由状态机定，可省）' },
        action: { type: 'string', enum: ['claim', 'transition'], description: '缺省 transition' },
      },
      required: ['kind', 'from'],
    },
    output: jsonOutput('权限校验：', {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        allowed: { type: 'boolean', description: '判定结论：true = 该岗位被允许做这次认领/迁移' },
        rule: { type: 'string', description: '命中规则：claim_ok/claim_not_granted/transition_ok/transition_not_granted/illegal_edge/nothing_to_claim/escalate_ok/no_fill/actor_ambiguous/fill_not_found/fill_without_position/unknown_kind' },
        why: { type: 'string', description: '判定理由' },
        kind: { type: 'string' },
        from: { type: 'string' },
        to: { type: 'string' },
        action: { type: 'string' },
        position: { type: 'string', description: '解析出的岗位 id（解析失败时无）' },
        fill: { type: 'string', description: '解析出的 fill id（解析失败时无）' },
      },
      required: ['ok', 'allowed'],
    }),
  },

  // ── M4 决策队列：打回 / 再提交 / 关闭 / 收件箱（17→21；闸均为 whoami 身份闸，AC-4/10/11）──
  {
    name: 'roleflow_decision_reject',
    description: '带反馈打回 pending 提案：reworks 追加 {round,feedback,at,byFill}、reworkRound+1，状态保持 pending、awaiting=`proposer`；随后向 decision.subagent_ref **原会话** send_message 续问（同一会话续问、不新建子代理——PLAN :78 keepSession，PLAN :210「打回可带反馈续问」）。★ 闸：asked 人本人（sessionKey 或 type+externalId → whoami → 比对 askedFill.humanId；不一致 → `not_asked` 并落审计）。subagent_ref 缺失/会话失效 → 不推会话、降级收件箱明示原因（打回不断线，AC-10/11）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        decisionId: { type: 'string', description: '要被打回的 pending 决策 id' },
        feedback: { type: 'string', description: '打回反馈（必填：入 reworks 账并随续问传给原会话）' },
        ...IDENTITY_PARAMS,
      },
      required: ['decisionId', 'feedback'],
    },
    output: jsonOutput('打回结果：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        decisionId: { type: 'string' },
        reworkRound: { type: 'number', description: '本次打回后的轮次' },
        awaiting: { type: 'string', description: "固定 'proposer' = 待原提案人再提交（走 roleflow_decision_revise）" },
      },
    }),
  },
  {
    name: 'roleflow_decision_revise',
    description: '打回后再提交：原地更新同一条 pending 决策的 `to`/`reason`（同记录、轮次可追溯——AC-10「再提交更新同一记录」，不新建提案）。★ 闸：原提案人本人（whoami 身份，比对 decision.byFill 的 humanId；不一致 → `not_asked`）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        decisionId: { type: 'string' },
        to: { type: 'string', description: '可选：更新后的目标状态（须是该线当前态的合法出边）' },
        reason: { type: 'string', description: '可选：再提交理由' },
        ...IDENTITY_PARAMS,
      },
      required: ['decisionId'],
    },
    output: jsonOutput('再提交结果：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        decisionId: { type: 'string' },
      },
    }),
  },
  {
    name: 'roleflow_decision_close',
    description: '关闭 pending 提案（出口：status=`closed` 终态、出流不再阻塞，reason 入账）。★ 闸：asked 人本人（与 reject 同一 whoami 身份闸）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        decisionId: { type: 'string' },
        reason: { type: 'string', description: '可选：关闭理由（入账）' },
        ...IDENTITY_PARAMS,
      },
      required: ['decisionId'],
    },
    output: jsonOutput('关闭结果：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        decisionId: { type: 'string' },
      },
    }),
  },
  {
    name: 'roleflow_decision_inbox',
    description: '收件箱按人查询（M4：有 pending 必有收件箱记录——会话推送失败/跳过也有 inbox 行；AC-9 区分未投递/全部）。只读。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        human: { type: 'string', description: '可选：按人查询（inbox 行的 humanId）' },
        askedFill: { type: 'string', description: '可选：按被问 fill 过滤' },
        undeliveredOnly: { type: 'boolean', description: 'true = 只回未投递行（result≠delivered）；缺省全部' },
      },
      required: [],
    },
    output: jsonOutput('收件箱：', {
      ...baseWrite,
      properties: {
        ...baseWrite.properties,
        items: { type: 'array', description: 'inbox 行：{ id, decisionId, askedFill, humanId, channel, result(delivered|failed|skipped), reason, createdAt }' },
      },
    }),
  },

];

export const TOOL_NAMES = TOOL_DEFINITIONS.map((d) => d.name);

/** `global` / `space:x` / `task:x` → `{kind,id}`；不认的返回 null 让上层报错。 */
export function parseScope(raw) {
  const s = String(raw ?? '').trim();
  if (!s || s === 'global') return { kind: 'global', id: null };
  const m = /^(space|task):(.+)$/i.exec(s);
  if (m) {
    const id = m[2].trim();
    return id ? { kind: m[1].toLowerCase(), id } : null;
  }
  // 裸 id（`task-1` / `T1`）按 task 处理，与 soa.js 的 parseTarget 同口径。
  // 不这样会出现没法理解的现象：同一个事项 soaCheck 认得、grantRole 却说 scope 非法。
  return { kind: 'task', id: s };
}
