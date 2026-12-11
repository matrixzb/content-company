/**
 * 回流数据路由（只做参数校验 + 调用 lib/analytics.js，不联网、不写盘）。
 *
 * 接线方式（由 index.js 侧决定，本文件不改 index.js）：
 *   import { analyticsRoutes } from './lib/routes-analytics.js';
 *   for (const [name, handler] of Object.entries(analyticsRoutes)) route(`/api/content-company/${name}`, (body) => handler(store, body));
 *
 * 返回口径照 index.js 现有 handler：正常返回数据对象；参数不合法返回
 * `{ ok:false, refused:'中文说明' }`（对齐 /api/content-company/gates/approve 的 refused 写法），
 * **绝不抛错**——index.js 的路由包装会把抛错变成 400，但看板要的是能读懂的中文原因。
 */

import { metricGapBoard, metricSeries, dailyDigest } from './analytics.js';

/** `YYYY-MM-DD` 才收；其它一律 refused（缺省 = 今天，由 analytics 内部决定）。 */
function dateRefused(asOfDate) {
  if (asOfDate === undefined || asOfDate === null || asOfDate === '') return null;
  if (typeof asOfDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
    return `asOfDate 要 YYYY-MM-DD 这样的日期字符串（实际收到 ${JSON.stringify(asOfDate)}）`;
  }
  return null;
}

/** 必填字符串校验：缺了就 refused，不去猜是哪个 (work,unit)。 */
function required(body, key) {
  const v = body && body[key];
  if (typeof v !== 'string' || !v.trim()) return `${key} 必填（要形如 ${key === 'work' ? 'demo' : key === 'unit' ? 'EP01' : '完播率'}，缺了就无法定位要看的那条数）`;
  return null;
}

export const analyticsRoutes = {
  /**
   * 今天该采哪些数：`{items, skipped}`，items 每项带 why（人话说明为什么要这个数）。
   * 可选过滤：`work` / `unit`（都可缺省 = 全清单；也可只给 work 看整部作品）。
   */
  'analytics/gaps': async (store, body = {}) => {
    const badDate = dateRefused(body.asOfDate);
    if (badDate) return { ok: false, refused: badDate };
    if (store == null) return { ok: false, refused: 'store 未就绪（存储没打开，拿不到台账）' };
    return metricGapBoard(store, {
      asOfDate: body.asOfDate,
      work: body.work,
      unit: body.unit,
      line: body.line,
    });
  },

  /**
   * 单条指标的历史序列：`[{day, value, source, ts}]`（同日取最新，按日升序）。
   * work / unit / metric 三者必填——少一个就不知道该看哪条数，宁缺不猜。
   */
  'analytics/series': async (store, body = {}) => {
    for (const key of ['work', 'unit', 'metric']) {
      const r = required(body, key);
      if (r) return { ok: false, refused: r };
    }
    if (store == null) return { ok: false, refused: 'store 未就绪（存储没打开，拿不到台账）' };
    const series = await metricSeries(store, { work: body.work, unit: body.unit, metric: body.metric });
    return { work: body.work, unit: body.unit, metric: body.metric, series };
  },

  /**
   * 当日体检：逐 (work,unit) 给最新值 / 窗口均值 / 环比方向 / 异常 + 下一步 hint。
   * 可选过滤：`work`（整部作品）、`unit`（给了 unit 就必须给 work）；
   * `windowDays` / `dropSecondsThreshold` / `declinePctThreshold` 可覆盖默认阈值。
   */
  'analytics/digest': async (store, body = {}) => {
    const badDate = dateRefused(body.asOfDate);
    if (badDate) return { ok: false, refused: badDate };
    if (body.work && !body.unit && body.unit !== '') return { ok: false, refused: 'unit 缺省时 work 单独过滤可以用，但如果同时给了 unit 才叫定位到一集；这里 unit 为空视为过滤整部作品' };
    if (store == null) return { ok: false, refused: 'store 未就绪（存储没打开，拿不到台账）' };
    return dailyDigest(store, {
      asOfDate: body.asOfDate,
      work: body.work,
      unit: body.unit,
      line: body.line,
      windowDays: body.windowDays,
      dropSecondsThreshold: body.dropSecondsThreshold,
      declinePctThreshold: body.declinePctThreshold,
    });
  },
};

/** 别名：lead 侧习惯叫 daily，同一份实现，避免两处口径漂移。 */
analyticsRoutes['analytics/daily'] = analyticsRoutes['analytics/digest'];

export default analyticsRoutes;
