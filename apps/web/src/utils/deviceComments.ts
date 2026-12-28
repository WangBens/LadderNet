import type {
  HmiBitLampElement,
  HmiBitSwitchElement,
  HmiScreenConfig,
  HmiSelector3PosElement,
} from '@laddernet/core-plc';
import type { IoMappingReport } from '@laddernet/core-wiring';

/**
 * 依據外部接線拓樸（extractIoMapping）與可選之 HMI 畫面組態，
 * 自動建立軟元件註解對照表（供階梯圖「註解」開關與搜尋使用）。
 *
 * 支援：
 * - 實體 X / Y 位址：取自 ioMapping 之元件／接點名稱
 * - HMI 位元指示燈（BIT_LAMP）：Y / X / M
 * - HMI 位元按鈕（BIT_SWITCH）：M
 * - HMI 三段切換開關（SELECTOR_3POS）：
 *   - THREE_BIT_DIRECT：各段位 M 繼電器（例如 M101 自動 / M100 手動 / M102 緊急）
 *   - PULSE_COUNTER：單脈衝 M 繼電器（例如 M3 COS1切換）
 */
const SELECTOR_POS_LABELS: Record<string, string> = {
  '1': '自動',
  '0': '手動',
  '2': '緊急',
};

function shortenChainLabel(chainLabel: string): string {
  const cleaned = chainLabel
    .replace(/\s*\(位置1\/NC\)/g, '(缺水)')
    .replace(/\s*\(位置2\/NO\)/g, '(允抽)')
    .replace(/\s*常開輔點/g, '')
    .replace(/\s*輔助接點/g, '')
    .replace(/\s*\(NO\)/g, '')
    .replace(/\s*\(NC\)/g, '/b')
    .replace(/\s*->\s*/g, '→')
    .replace(/\s+/g, '');
  return cleaned.length > 10 ? cleaned.slice(0, 10) : cleaned;
}

function normalizeKey(raw: string): string {
  return raw.trim().toUpperCase();
}

export function buildDeviceCommentMap(
  ioMapping: IoMappingReport,
  hmiConfig?: HmiScreenConfig | null,
): Record<string, string> {
  const map: Record<string, string> = {};

  for (const inp of ioMapping.inputs) {
    if (!inp.wired || !inp.chainLabel) continue;
    map[normalizeKey(inp.address)] = shortenChainLabel(inp.chainLabel);
  }

  for (const out of ioMapping.outputs) {
    if (!out.wired || !out.chainLabel) continue;
    map[normalizeKey(out.address)] = shortenChainLabel(out.chainLabel);
  }

  if (hmiConfig) {
    for (const el of hmiConfig.elements) {
      if (el.kind === 'BIT_LAMP') {
        const lamp: HmiBitLampElement = el;
        const addr = normalizeKey(lamp.device);
        if (!addr) continue;
        // 實體 Y / X 若已有更具體的接線名稱則保留，否則補上 HMI 燈號名稱
        if (!map[addr]) {
          map[addr] = `HMI:${lamp.targetId}`;
        } else if (!map[addr]!.includes(lamp.targetId)) {
          const combined = `${map[addr]}·${lamp.targetId}`;
          if (combined.length <= 12) {
            map[addr] = combined;
          }
        }
      } else if (el.kind === 'BIT_SWITCH') {
        const sw: HmiBitSwitchElement = el;
        const addr = normalizeKey(sw.device);
        if (!addr) continue;
        const shortLabel =
          sw.label && sw.label.trim().length > 0 && sw.label.trim().length <= 6
            ? sw.label.trim()
            : sw.targetId;
        map[addr] =
          shortLabel === sw.targetId ? sw.targetId : `${sw.targetId}${shortLabel}`;
      } else if (el.kind === 'SELECTOR_3POS') {
        const sel: HmiSelector3PosElement = el;
        if (sel.binding.mode === 'THREE_BIT_DIRECT') {
          for (const pos of sel.positions) {
            const rawDev = sel.binding.devices[pos];
            if (!rawDev) continue;
            const addr = normalizeKey(rawDev);
            const posName = SELECTOR_POS_LABELS[pos] ?? pos;
            map[addr] = `${sel.targetId}:${posName}`;
          }
        } else {
          const addr = normalizeKey(sel.binding.pulseDevice);
          if (addr) {
            map[addr] = `${sel.targetId}切換`;
          }
        }
      }
    }
  }

  return map;
}
