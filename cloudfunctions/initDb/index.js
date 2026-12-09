/**
 * 云函数：initDb —— 一键创建三个集合
 *
 * 作用：省掉手动在控制台建集合的动作，避免集合名打错（打错就会报
 *       「collection not exists」）。
 *
 * 部署方法：
 *   开发者工具 → 右键 cloudfunctions 目录 → 「上传并部署：云端安装依赖」
 *
 * 调用方法（在开发者工具的云开发控制台「云函数 → 测试」里执行，
 * 或小程序里 wx.cloud.callFunction）：
 *   { "env": { "name": "initDb", "data": {} } }
 *
 * wx-server-sdk 是微信官方云函数 SDK，真实存在，不是自造的。
 * 官方文档：https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/guide/functions/
 */
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const COLLECTIONS = ['dishes', 'tastes', 'records'];

exports.main = async () => {
  const db = cloud.database();
  const done = [];
  const exists = [];

  for (const name of COLLECTIONS) {
    try {
      // createCollection 是幂等的：已存在会报错，捕获即可
      await db.createCollection(name);
      done.push(name);
    } catch (err) {
      const msg = (err && (err.errMsg || err.message)) || String(err);
      // 已存在的情况（-501001 / ALREADY_EXISTS / ResourceUnavailable）
      if (/already exist|已存在|-501001/i.test(msg)) {
        exists.push(name);
      } else {
        throw new Error(`创建 ${name} 失败：${msg}`);
      }
    }
  }

  return {
    ok: true,
    created: done,
    skipped: exists,
    message: `新建 ${done.length} 个，已存在 ${exists.length} 个`,
  };
};
