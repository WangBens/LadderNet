import {
  parseDeviceAddress,
  type HmiScreenConfig,
  type PlcMemory,
} from '@laddernet/core-plc';
import type { IoMappingReport } from '@laddernet/core-wiring';

export interface HmiBindingReferenceRow {
  key: string;
  address: string;
  category: 'SWITCH' | 'SELECTOR' | 'LAMP';
  label: string;
  detail: string;
}

const INPUT_SHORT_NAMES: Record<string, string> = {
  PB1: 'PB1停',
  PB2: 'PB2啟',
  COS: 'COS切',
  COS2: 'COS2池',
  SR: 'SR急停',
  EMS: 'EMS急停',
  LS1D: '下浮球',
  LS1U: '上浮球',
  MC1: 'MC1輔',
  MC2: 'MC2輔',
  MC3: 'MC3輔',
  TH1: 'TH1載',
  TH2: 'TH2載',
  TH3: 'TH3載',
};

const OUTPUT_SHORT_NAMES: Record<string, string> = {
  MC1: 'MC1',
  MC2: 'MC2',
  MC3: 'MC3',
  PL1: 'PL1',
  PL2: 'PL2',
  PL3: 'PL3',
  PL4: 'PL4',
  PL5: 'PL5',
  BZ: 'BZ警報',
};

const HMI_LAMP_SHORT_NAMES: Record<string, string> = {
  PL1: 'PL1#1運',
  PL2: 'PL2#2運',
  PL3: 'PL3#1載',
  PL4: 'PL4#2載',
  PL5: 'PL5蓄水',
  PL6: 'PL6水塔',
  EMS: 'EMS燈',
};

const HMI_SWITCH_SHORT_NAMES: Record<string, string> = {
  PB1: 'PB1警關',
  PB2: 'PB2手動',
};

const COS1_POS_SHORT_NAMES: Record<string, string> = {
  '1': 'COS1自',
  '0': 'COS1手',
  '2': 'COS1緊',
};

function normalizeDeviceKey(raw: string): string | null {
  const parsed = parseDeviceAddress(raw.trim().toUpperCase());
  return parsed !== null ? parsed.normalized : null;
}

/**
 * 依據關卡 1 實體接線拓樸（extractIoMapping）與關卡 2 HMI 組態，
 * 動態建立全站統一的「軟元件實體註解對照表」（供階梯圖接點／線圈下方顯示中文實體名稱）。
 */
export function buildDeviceCommentMap(
  ioMapping: IoMappingReport,
  hmiConfig?: HmiScreenConfig | null,
): Record<string, string> {
  const map: Record<string, string> = {};

  for (const inp of ioMapping.inputs) {
    if (!inp.wired) continue;
    const first = inp.contacts[0];
    if (first !== undefined) {
      const base = INPUT_SHORT_NAMES[first.componentId] ?? first.componentId;
      map[inp.address] = base;
    } else if (inp.chainLabel.trim() !== '') {
      map[inp.address] = inp.chainLabel.slice(0, 7);
    }
  }

  for (const out of ioMapping.outputs) {
    if (!out.wired) continue;
    const firstLoad = out.loadIds[0];
    if (firstLoad !== undefined) {
      map[out.address] = OUTPUT_SHORT_NAMES[firstLoad] ?? firstLoad;
    } else if (out.chainLabel.trim() !== '') {
      map[out.address] = out.chainLabel.slice(0, 7);
    }
  }

  if (hmiConfig !== null && hmiConfig !== undefined) {
    for (const el of hmiConfig.elements) {
      if (el.kind === 'BIT_LAMP') {
        const key = normalizeDeviceKey(el.device);
        if (key === null) continue;
        const hmiLabel = HMI_LAMP_SHORT_NAMES[el.targetId] ?? el.targetId;
        const prev = map[key];
        if (prev === undefined) {
          map[key] = hmiLabel;
        } else if (!prev.includes(el.targetId)) {
          map[key] = `${prev}/${el.targetId}`;
        }
      } else if (el.kind === 'BIT_SWITCH') {
        const key = normalizeDeviceKey(el.device);
        if (key === null) continue;
        map[key] = HMI_SWITCH_SHORT_NAMES[el.targetId] ?? el.targetId;
      } else if (el.kind === 'SELECTOR_3POS') {
        if (el.binding.mode === 'PULSE_COUNTER') {
          const key = normalizeDeviceKey(el.binding.pulseDevice);
          if (key !== null) {
            map[key] = `${el.targetId}脈衝`;
          }
        } else {
          for (const [pos, rawDev] of Object.entries(el.binding.devices)) {
            const key = normalizeDeviceKey(rawDev);
            if (key !== null) {
              map[key] = COS1_POS_SHORT_NAMES[pos] ?? `${el.targetId}-${pos}`;
            }
          }
        }
      }
    }
  }

  return map;
}

/**
 * 萃取 HMI 畫面所有控制元件與指示燈之軟元件綁定清單，供關卡 3 / 關卡 4 右側「HMI 對照表」即時顯示。
 */
export function extractHmiDeviceBindings(
  hmiConfig: HmiScreenConfig | null | undefined,
): HmiBindingReferenceRow[] {
  if (!hmiConfig) return [];
  const rows: HmiBindingReferenceRow[] = [];

  for (const el of hmiConfig.elements) {
    if (el.kind === 'BIT_SWITCH') {
      const addr = normalizeDeviceKey(el.device) ?? el.device.toUpperCase();
      rows.push({
        key: `sw-${el.id}`,
        address: addr,
        category: 'SWITCH',
        label: el.targetId === 'PB1' ? 'PB1 (警報OFF)' : el.targetId === 'PB2' ? 'PB2 (手動操作)' : el.label,
        detail: el.mode === 'MOMENTARY' ? '觸發型按鈕' : '交替型按鈕',
      });
    } else if (el.kind === 'SELECTOR_3POS') {
      if (el.binding.mode === 'PULSE_COUNTER') {
        const addr =
          normalizeDeviceKey(el.binding.pulseDevice) ?? el.binding.pulseDevice.toUpperCase();
        rows.push({
          key: `sel-${el.id}`,
          address: addr,
          category: 'SELECTOR',
          label: `${el.targetId} (三段脈衝)`,
          detail: '1自動→0手動→2緊急 (C0+CMP)',
        });
      } else {
        for (const pos of ['1', '0', '2'] as const) {
          const raw = el.binding.devices[pos] ?? '';
          const addr = normalizeDeviceKey(raw) ?? raw.toUpperCase();
          rows.push({
            key: `sel-${el.id}-${pos}`,
            address: addr,
            category: 'SELECTOR',
            label: `${el.targetId}-${pos}`,
            detail: pos === '1' ? '自動交替' : pos === '0' ? '手動交替' : '緊急抽水',
          });
        }
      }
    } else if (el.kind === 'BIT_LAMP') {
      const addr = normalizeDeviceKey(el.device) ?? el.device.toUpperCase();
      rows.push({
        key: `lamp-${el.id}`,
        address: addr,
        category: 'LAMP',
        label: `${el.targetId}${el.invert ? ' (反相)' : ''}`,
        detail: `${el.offText ?? '綠'} / ${el.onText ?? '紅'}`,
      });
    }
  }

  return rows;
}

/** 依 PLC 記憶體讀取單一軟元件（X/Y/M/S/T/C）即時 ON/OFF 狀態 */
export function readPlcDeviceBit(
  plcMemory: PlcMemory | null,
  plcInputs: Record<string, boolean>,
  rawAddr: string,
): boolean {
  const parsed = parseDeviceAddress(rawAddr.trim().toUpperCase());
  if (parsed === null) return false;
  if (parsed.family === 'X') {
    return Boolean(plcMemory?.X[parsed.normalized] ?? plcInputs[parsed.normalized]);
  }
  if (plcMemory === null) return false;
  switch (parsed.family) {
    case 'Y':
      return Boolean(plcMemory.Y[parsed.normalized]);
    case 'M':
      return Boolean(plcMemory.M[parsed.value]);
    case 'S':
      return Boolean(plcMemory.S[parsed.value]);
    case 'T':
      return Boolean(plcMemory.T[parsed.value]?.done);
    case 'C':
      return Boolean(plcMemory.C[parsed.value]?.done);
    case 'D':
    case 'Z':
      return false;
  }
}
