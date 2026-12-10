import { describe, expect, it } from 'vitest'

// v1.3.86 新家族（OpenCode Zen / OpenRouter）的展示纯逻辑：家族映射、
// 第三窗口选取、余额 headline/明细（含 remaining=0 存在性）、strip 摘要口径。
// 夹具经 wailsjs createFrom 构造，与真实绑定返回的类实例同构。
import { config } from '../../../../wailsjs/go/models'
import {
  QUOTA_FAMILY_GOOGLE_AI_ULTRA,
  QUOTA_FAMILY_OPENCODE_ZEN,
  QUOTA_FAMILY_OPENROUTER,
  SUPPORTED_QUOTA_FAMILIES,
  familyDisplayName,
  familyShortName,
  familySubLabel,
  formatBalanceDetail,
  formatBalanceHeadline,
  formatCompactTokens,
  formatTokenUsageDetail,
  formatTokenUsageHeadline,
  grayCardText,
  quotaStripSummary,
  sourceLabel,
  tertiaryWindowOf,
  windowLabel,
  windowShortLabel,
} from '../../../components/usage/quotaModel'

type Entry = config.ProviderQuotaEntry;

function entry(overrides: Record<string, unknown> = {}): Entry {
  return config.ProviderQuotaEntry.createFrom({
    provider: 'p',
    family: QUOTA_FAMILY_OPENCODE_ZEN,
    status: 'ok',
    source: 'opencode-zen-api',
    probed_at: new Date().toISOString(),
    ...overrides,
  });
}

function balance(overrides: Record<string, unknown> = {}): config.QuotaBalance {
  return config.QuotaBalance.createFrom({ currency: 'USD', ...overrides });
}

describe('新家族映射', () => {
  it('SUPPORTED 集合 / 显示名 / 短名 / 来源文案', () => {
    expect(SUPPORTED_QUOTA_FAMILIES.has(QUOTA_FAMILY_OPENCODE_ZEN)).toBe(true);
    expect(SUPPORTED_QUOTA_FAMILIES.has(QUOTA_FAMILY_OPENROUTER)).toBe(true);
    expect(familyDisplayName(QUOTA_FAMILY_OPENCODE_ZEN)).toBe('OpenCode Zen');
    expect(familyDisplayName(QUOTA_FAMILY_OPENROUTER)).toBe('OpenRouter');
    expect(familyShortName(QUOTA_FAMILY_OPENCODE_ZEN)).toBe('Zen');
    expect(familyShortName(QUOTA_FAMILY_OPENROUTER)).toBe('OpenRouter');
    expect(sourceLabel('opencode-zen-api')).toBe('API');
    expect(sourceLabel('openrouter-api')).toBe('API');
  });
});

describe('Zen 三窗口', () => {
  const windows = [
    config.QuotaWindow.createFrom({ kind: 'primary', label: '滚动', used_percent: 42 }),
    config.QuotaWindow.createFrom({ kind: 'secondary', label: '周', used_percent: 7 }),
    config.QuotaWindow.createFrom({ kind: 'tertiary', label: '月', used_percent: 100 }),
  ];

  it('tertiaryWindowOf 取第三窗口，Label 优先显示', () => {
    const e = entry({ windows });
    const tertiary = tertiaryWindowOf(e);
    expect(tertiary?.label).toBe('月');
    expect(windowLabel(tertiary)).toBe('月 窗口');
    expect(windowShortLabel(tertiary)).toBe('月');
  });

  it('strip 摘要走主窗口口径（剩余% + 滚动短标签）', () => {
    const summary = quotaStripSummary(entry({ windows }));
    expect(summary.text).toBe('Zen · 58% 滚动');
    expect(summary.tone).toBe('data');
  });
});

describe('OpenRouter 余额排版', () => {
  it('headline=剩余 + 明细「已用 · 共」', () => {
    const b = balance({ total: 100.5, used: 25.75, remaining: 74.75 });
    expect(formatBalanceHeadline(b)).toBe('USD 74.75');
    expect(formatBalanceDetail(b)).toBe('已用 USD 25.75 · 共 USD 100.50');
  });

  it('remaining=0 仍显示剩余（指针存在性，不回落 total）', () => {
    const b = balance({ total: 25.75, used: 25.75, remaining: 0 });
    expect(formatBalanceHeadline(b)).toBe('USD 0.00');
    expect(formatBalanceDetail(b)).toBe('已用 USD 25.75 · 共 USD 25.75');
  });

  it('DeepSeek 旧口径不受影响（total 大数字、无明细）', () => {
    const b = config.QuotaBalance.createFrom({ currency: 'CNY', total: 128.5 });
    expect(formatBalanceHeadline(b)).toBe('¥128.50');
    expect(formatBalanceDetail(b)).toBe('');
  });

  it('降级口径（仅 used 无上限）：headline 留空由明细承接，不硬造总额', () => {
    const b = balance({ used: 30 });
    expect(formatBalanceHeadline(b)).toBe('—');
    expect(formatBalanceDetail(b)).toBe('已用 USD 30.00');
  });

  it('strip 降级口径改拼「已用 X」（diting F-2 回归）', () => {
    const e = entry({
      family: QUOTA_FAMILY_OPENROUTER,
      source: 'openrouter-api',
      balance: balance({ used: 30 }),
    });
    expect(quotaStripSummary(e).text).toBe('OpenRouter · 已用 USD 30.00');
  });

  it('strip 摘要走余额口径（headline=剩余）', () => {
    const e = entry({
      family: QUOTA_FAMILY_OPENROUTER,
      source: 'openrouter-api',
      balance: balance({ total: 100.5, used: 25.75, remaining: 74.75 }),
    });
    const summary = quotaStripSummary(e);
    expect(summary.text).toBe('OpenRouter · USD 74.75');
    expect(summary.tone).toBe('data');
  });
});

describe('Google AI Ultra（Pi 订阅）映射与周期 Token 用量排版', () => {
  it('SUPPORTED 集合 / 显示名 / 副标 / 短名 / 来源文案', () => {
    expect(SUPPORTED_QUOTA_FAMILIES.has(QUOTA_FAMILY_GOOGLE_AI_ULTRA)).toBe(true);
    expect(familyDisplayName(QUOTA_FAMILY_GOOGLE_AI_ULTRA)).toBe('Google AI Ultra');
    expect(familySubLabel(QUOTA_FAMILY_GOOGLE_AI_ULTRA)).toBe('Pi 订阅');
    expect(familyShortName(QUOTA_FAMILY_GOOGLE_AI_ULTRA)).toBe('AI Ultra');
    expect(sourceLabel('pi-session-file')).toBe('Pi 本地会话');
  });

  it('formatCompactTokens：负数/NaN/整数/K/M/B 分档格式化', () => {
    expect(formatCompactTokens(-10)).toBe('0');
    expect(formatCompactTokens(Number.NaN)).toBe('0');
    expect(formatCompactTokens(0)).toBe('0');
    expect(formatCompactTokens(999)).toBe('999');
    expect(formatCompactTokens(1_000)).toBe('1K');
    expect(formatCompactTokens(831_900)).toBe('831.9K');
    expect(formatCompactTokens(1_000_000)).toBe('1M');
    expect(formatCompactTokens(1_250_000)).toBe('1.25M');
    expect(formatCompactTokens(2_500_000_000)).toBe('2.5B');
  });

  it('formatTokenUsageHeadline 与 formatTokenUsageDetail', () => {
    const u = config.QuotaTokenUsage.createFrom({
      period_label: '本月',
      total_tokens: 831_900,
      input_tokens: 500_000,
      output_tokens: 131_900,
      cache_read_tokens: 200_000,
      requests: 18,
    });
    expect(formatTokenUsageHeadline(u)).toBe('831.9K tokens');
    expect(formatTokenUsageDetail(u)).toBe('本月已用 · 18 次调用 · 缓存读 200K');

    const noCache = config.QuotaTokenUsage.createFrom({
      period_label: '本月',
      total_tokens: 450,
      requests: 2,
    });
    expect(formatTokenUsageDetail(noCache)).toBe('本月已用 · 2 次调用');

    const zero = config.QuotaTokenUsage.createFrom({
      period_label: '本月',
      total_tokens: 0,
      requests: 0,
    });
    expect(formatTokenUsageHeadline(zero)).toBe('0 tokens');
    expect(formatTokenUsageDetail(zero)).toBe('本月尚无调用记录');
    expect(formatTokenUsageDetail(null)).toBe('本月尚无调用记录');
  });

  it('strip 摘要：正常态走 token_usage，429 耗尽态走主窗口 0% 月 + 重置短时刻', () => {
    const usage = config.QuotaTokenUsage.createFrom({
      period_label: '本月',
      total_tokens: 831_900,
      requests: 12,
    });
    const normal = entry({
      provider: 'google-ai-ultra',
      family: QUOTA_FAMILY_GOOGLE_AI_ULTRA,
      source: 'pi-session-file',
      level: 'Ultra',
      message: '四模型共享月度池 · 官方未开放余量百分比',
      token_usage: usage,
    });
    const normalSummary = quotaStripSummary(normal);
    expect(normalSummary.text).toBe('AI Ultra · 本月已用 831.9K tokens');
    expect(normalSummary.tone).toBe('data');
    expect(normalSummary.disabled).toBe(false);
    expect(normalSummary.title).toBe('四模型共享月度池 · 官方未开放余量百分比');

    const resetsAt = Math.floor(new Date(2026, 11, 22, 14, 0, 0, 0).getTime() / 1000);
    const exhausted = entry({
      provider: 'google-ai-ultra',
      family: QUOTA_FAMILY_GOOGLE_AI_ULTRA,
      source: 'pi-session-file',
      level: 'Ultra',
      message: '月度共享额度已用尽',
      windows: [config.QuotaWindow.createFrom({ kind: 'primary', label: '月', used_percent: 100, resets_at: resetsAt })],
      token_usage: usage,
    });
    const exSummary = quotaStripSummary(exhausted);
    expect(exSummary.text).toMatch(/^AI Ultra · 0% 月/);
    expect(exSummary.tone).toBe('data');
    expect(exSummary.disabled).toBe(false);
  });

  it('grayCardText：google-ai-ultra 的 no_key / no_plan 优先返回后端提示，其他家族不变', () => {
    const noKey = entry({
      provider: 'google-ai-ultra',
      family: QUOTA_FAMILY_GOOGLE_AI_ULTRA,
      status: 'no_key',
      message: '未在 Pi 中登录 Google AI Ultra（运行 pi 执行 /login google-ai-ultra）',
    });
    expect(grayCardText(noKey)).toBe('未在 Pi 中登录 Google AI Ultra（运行 pi 执行 /login google-ai-ultra）');

    const noPlan = entry({
      provider: 'google-ai-ultra',
      family: QUOTA_FAMILY_GOOGLE_AI_ULTRA,
      status: 'no_plan',
      message: '当前 Google 账号未开通合资格的 Google AI Ultra 套餐',
    });
    expect(grayCardText(noPlan)).toBe('当前 Google 账号未开通合资格的 Google AI Ultra 套餐');

    // 其他家族维持既有默认文案
    expect(grayCardText(entry({ family: QUOTA_FAMILY_OPENCODE_ZEN, status: 'no_key', message: 'custom' }))).toBe('未配置 API Key');
    expect(grayCardText(entry({ family: QUOTA_FAMILY_OPENCODE_ZEN, status: 'no_plan', message: 'custom' }))).toBe('该 Key 未开通对应套餐');
  });
});
