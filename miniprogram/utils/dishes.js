/**
 * 菜品库读取层 —— 云开发优先，本地兜底
 *
 * 为什么要兜底：和 store.js 一样的理由 —— envId 没配好时，
 * 推荐页不能变成一个只能看不能用的页面。兜底数据放在 utils/demo-dishes.js，
 * 内容与 data/菜单模板.csv 同构（同一套字段、同一套词表），
 * 所以你改 CSV 之后不用再管这份 demo，它只用于"还没导入云端"的阶段。
 */

const demo = require('./demo-dishes');

const CACHE_KEY = 'dishes_cache_v1';
const CACHE_TTL = 30 * 60 * 1000;   // 30 分钟：菜单不会分钟级变化，但也不能永远不刷新

let memoryCache = null;             // 会话内缓存，避免每点一次都查云端
let memoryAt = 0;

function cloudCtx() {
  const app = getApp();
  const g = (app && app.globalData) || {};
  if (!g.cloudReady || !g.db) return null;
  return { db: g.db, col: g.collections.dishes };
}

/** 兜底来源必须是「与 CSV 同构」的数据，字段名不能改，否则推荐逻辑读不到 */
function normalizeDish(d) {
  return {
    id: d.id,
    name: d.name,
    stall: d.stall,
    location: d.location,
    meal: d.meal,
    price: d.price,
    spicy: d.spicy,
    meat: d.meat,
    staple: d.staple,
    tags: d.tags,
    allergens: d.allergens,
    calories: d.calories,
    available: d.available,
    weight: d.weight || 1.0,
    note: d.note || '',
  };
}

/**
 * 读取菜品库（按 available 过滤掉停售的；停售历史仍留在库里）
 * @returns {Promise<{dishes, source: 'cloud'|'cache'|'demo', count}>}
 */
async function loadDishes(forceRefresh) {
  const now = Date.now();
  if (!forceRefresh && memoryCache && now - memoryAt < CACHE_TTL) {
    return { dishes: memoryCache, source: 'memory', count: memoryCache.length };
  }

  const ctx = cloudCtx();
  if (ctx) {
    try {
      // 云开发单次最多取 20 条（小程序端默认限制），必须分页取全
      const all = [];
      const PAGE = 20;
      for (let skip = 0; skip < 200; skip += PAGE) {
        const res = await ctx.db.collection(ctx.col)
          .where({ available: '是' })
          .skip(skip)
          .limit(PAGE)
          .get();
        const batch = res.data || [];
        all.push(...batch);
        if (batch.length < PAGE) break;
      }

      if (all.length) {
        const dishes = all.map(normalizeDish);
        memoryCache = dishes;
        memoryAt = now;
        try { wx.setStorageSync(CACHE_KEY, { at: now, dishes }); } catch (e) { /* 忽略 */ }
        return { dishes, source: 'cloud', count: dishes.length };
      }
    } catch (err) {
      console.warn('[dishes] 读云端失败，回退:', err);
    }
  }

  // 本地缓存（上一次从云端读到的）—— 和内存缓存一样受 CACHE_TTL 约束。
  //
  // 这里踩过一个真坑：原实现只看「缓存里有没有菜」，不看缓存多久了。
  // 于是云端一旦读不到（没配云开发 / 断网 / 权限被改），这台机器就永远显示
  // 上次那份旧菜单 —— 你改完 CSV、换了新菜单，小程序怎么看都是旧的。
  // 现在过期缓存直接丢弃，回落到随代码发布的内置数据（那份跟 CSV 同步）。
  try {
    const c = wx.getStorageSync(CACHE_KEY);
    const at = (c && c.at) || 0;
    if (c && Array.isArray(c.dishes) && c.dishes.length) {
      if (now - at < CACHE_TTL) {
        memoryCache = c.dishes;
        memoryAt = at;
        return { dishes: c.dishes, source: 'cache', count: c.dishes.length };
      }
      try { wx.removeStorageSync(CACHE_KEY); } catch (e) { /* 忽略 */ }
      console.warn('[dishes] 本地缓存已过期（超过 30 分钟），改用内置数据');
    }
  } catch (e) {
    console.warn('[dishes] 读缓存失败', e);
  }

  // 最后兜底：内置 demo，保证推荐页一定能出结果
  const dishes = demo.map(normalizeDish);
  memoryCache = dishes;
  memoryAt = now;
  return { dishes, source: 'demo', count: dishes.length };
}

/** 清缓存（改了菜单后想立刻生效时用） */
function clearCache() {
  memoryCache = null;
  memoryAt = 0;
  try { wx.removeStorageSync(CACHE_KEY); } catch (e) { /* 忽略 */ }
}

module.exports = {
  CACHE_KEY,
  loadDishes,
  clearCache,
  normalizeDish,
};
