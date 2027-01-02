import {
  parseDeviceAddress,
  toInt16,
  type HmiScreenConfig,
  type PlcMemory,
} from '@laddernet/core-plc';
import type {
  CommWiringStatus,
  IoMappingReport,
  ServoWiringStatus,
} from '@laddernet/core-wiring';

export type HmiBindingCategory =
  | 'SWITCH'
  | 'SELECTOR'
  | 'LAMP'
  | 'NUMERIC_IN'
  | 'NUMERIC_DISP'
  | 'BLINK'
  | 'ALARM';

export interface HmiBindingReferenceRow {
  key: string;
  address: string;
  category: HmiBindingCategory;
  label: string;
  detail: string;
  is32Bit?: boolean;
  decimals?: number;
  unit?: string;
  displayMap?: Record<number, string>;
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
  // Phase 5.2：第 3 題實體輸入短名
  DOG: 'DOG原點',
  LSL: 'LSL左限',
  LSR: 'LSR右限',
  MPG: 'MPG手搖',
  MPG_A: 'MPG-A',
  MPG_B: 'MPG-B',
  RDY: 'RDY備妥',
  SERVO_RDY: 'RDY備妥',
  COS1_1: 'COS1連',
  COS1_2: 'COS1定',
  COS2_1: 'COS2×1',
  COS2_2: 'COS2×100',
  // Phase 6.1：第 4 題實體輸入短名
  LT1: 'LT1高料',
  LT2: 'LT2中料',
  LT3: 'LT3低料',
  COS4_1: 'COS4手',
  COS4_2: 'COS4自',
  COS5: 'LS-G閘門',
  PB3: 'PB3出料',
  PB4: 'PB4急停',
  TH: 'TH過載',
  // Phase 7.2：第 5 題實體輸入預設短名
  LS1: 'LS1全開',
  LS2: 'LS2全閉',
  PH: 'PH活體',
};

const Q5_INPUT_SHORT_NAMES: Record<string, string> = {
  COS: 'COS手/自',
  PB1: 'PB1開門',
  PB2: 'PB2關門',
  PB3: 'PB3復歸',
  LS1: 'LS1全開',
  LS2: 'LS2全閉',
  PH: 'PH活體',
  TH: 'TH過載',
  MC1: 'MC1a回授',
  MC2: 'MC2a回授',
};

const Q5_OUTPUT_SHORT_NAMES: Record<string, string> = {
  BZ: 'BZ警報',
  PL1: 'PL1開門',
  PL2: 'PL2關門',
  PL3: 'PL3自動',
  PL4: 'PL4故障',
  MC1: 'MC1開門',
  MC2: 'MC2關門',
};

const Q5_INTERNAL_COMMENTS: Record<string, string> = {
  M0: '運轉過載',
  M1: '按PB3消音',
  M2: '開機過載',
  M3: '光電防夾',
  M50: '輸出鎖定',
  T23: '停2秒',
  T30: '預告10秒',
  T34: '停2秒',
  T50: '輸出確認',
};

const Q6_INPUT_SHORT_NAMES: Record<string, string> = {
  COS_1: 'COS手動',
  COS_2: 'COS自動',
  PB1: 'PB1開始',
  PB2: 'PB2手動SV',
  PB3: 'PB3手動M1',
  PB4: 'PB4手動M2',
  PB5: 'PB5復歸',
  PB6: 'PB6急停',
  SMC_BYPASS: 'SMC旁路',
  PXS1: 'S1水位',
  PXS2: 'S2水位',
  PXS3: 'S3水位',
  PXS4: 'S4水位',
  PXS5: 'S5高水位',
  PXS6: 'S6滿水位',
  SMC_OL: 'SMC過載',
  INV_OL: '變頻過載',
};

const Q6_OUTPUT_SHORT_NAMES: Record<string, string> = {
  BZ: 'BZ警報',
  PL1: 'PL1(M1)',
  PL2: 'PL2(M2)',
  PL3: 'PL3(SV)',
  PL4: 'PL4碼4',
  PL5: 'PL5碼2',
  PL6: 'PL6碼1',
  MC1: 'MC1(SMC)',
  MC2: 'MC2(INV)',
  SMC_START: 'R緩啟動',
  INV_FWD: 'INV正轉',
  INV_SPS: 'INV40%',
};

const Q6_INTERNAL_COMMENTS: Record<string, string> = {
  M2: '手SV交替',
  M3: '手M1交替',
  M4: '手M2交替',
  M10: 'COS切換↑',
  M11: 'COS停機↓',
  M8034: '停機禁出',
  S0: '初始待機',
  S1: '自動待機',
  S2: '手動待機',
  S20: '投入MC',
  S30: '自M1等S2',
  S31: '自M1運轉',
  S40: '自M2等S3',
  S41: '自M2-40%',
  S42: '自M2-100%',
  S50: '等S5警報',
  S51: 'S5響警報',
  S52: 'S5已消音',
  S60: '自SV進水',
  S61: 'S6關SV',
  S70: '手SV交替',
  S71: '手SV封鎖',
  S80: '手M1封鎖',
  S81: '手M1允許',
  S90: '手M2封鎖',
  S91: '手M2允許',
  S100: '異常保護',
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
  SON: 'SON激磁',
  SERVO_SON: 'SON激磁',
  PP: 'PP脈波',
  NP: 'NP方向',
};

const HMI_LAMP_SHORT_NAMES: Record<string, string> = {
  PL1: 'PL1#1運',
  PL2: 'PL2#2運',
  PL3: 'PL3#1載',
  PL4: 'PL4#2載',
  PL5: 'PL5蓄水',
  PL6: 'PL6水塔',
  EMS: 'EMS燈',
  LT1: 'LT1高料',
  LT2: 'LT2中料',
  LT3: 'LT3低料',
};

const HMI_SWITCH_SHORT_NAMES: Record<string, string> = {
  PB1: 'PB1警關',
  PB2: 'PB2手動',
  MOVE_STEP: '移動量',
  START: 'START啟',
  STOP: 'STOP停',
  HOME: 'HOME原點',
  SAVE: 'SAVE存點',
  'JOG+': 'JOG+右',
  'JOG-': 'JOG-左',
};

const HMI_NUMERIC_SHORT_NAMES: Record<string, string> = {
  D100: '寸動速',
  D102: '連續速',
  DD104: '寸動Hz',
  DD106: '連續Hz',
  D108: '連續TC',
  MODE: '模式顯示',
  D110: '移動量',
  D124: '目前位置',
  D120: 'A原點',
  D121: 'B點位置',
  D122: 'C點位置',
  D123: 'D點位置',
  D135: 'T0停留',
  D136: 'T1停留',
  D137: 'T2停留',
  D138: 'T3停留',
  D141: 'SP1速度',
  D142: 'SP2速度',
  D143: 'SP3速度',
  // Phase 6.1：第 4 題 HMI 數值短名
  D0: '設定值',
  D1: '切斷值',
  D2: '計量值',
  D3: '計時器',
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
 * 依據關卡 1 實體接線拓樸（extractIoMapping + 伺服 CN1 通道）與 HMI 組態（自繪或內建），
 * 動態建立全站統一的「軟元件實體註解對照表」（供階梯圖接點／線圈下方顯示中文實體名稱）。
 */
export function buildDeviceCommentMap(
  ioMapping: IoMappingReport,
  hmiConfig?: HmiScreenConfig | null,
  servoChannel?: ServoWiringStatus | null,
  commChannel?: CommWiringStatus | null,
  questionId?: string,
): Record<string, string> {
  const map: Record<string, string> = {};
  const isQ5 = questionId === 'q5';
  const isQ6 = questionId === 'q6';
  const inputDict = isQ6
    ? { ...INPUT_SHORT_NAMES, ...Q6_INPUT_SHORT_NAMES }
    : isQ5
      ? { ...INPUT_SHORT_NAMES, ...Q5_INPUT_SHORT_NAMES }
      : INPUT_SHORT_NAMES;
  const outputDict = isQ6
    ? { ...OUTPUT_SHORT_NAMES, ...Q6_OUTPUT_SHORT_NAMES }
    : isQ5
      ? { ...OUTPUT_SHORT_NAMES, ...Q5_OUTPUT_SHORT_NAMES }
      : OUTPUT_SHORT_NAMES;

  for (const inp of ioMapping.inputs) {
    if (!inp.wired) continue;
    const first = inp.contacts[0];
    if (first !== undefined) {
      const hasSmcOl = inp.contacts.some((c) => c.componentId === 'SMC_OL');
      const hasInvOl = inp.contacts.some((c) => c.componentId === 'INV_OL');
      if (isQ6 && hasSmcOl && hasInvOl) {
        map[inp.address] = '雙過載1b';
      } else {
        const base = inputDict[first.componentId] ?? first.componentId;
        map[inp.address] = base;
      }
    } else if (inp.chainLabel.trim() !== '') {
      const trimmed = inp.chainLabel.trim();
      const matched = Object.keys(inputDict).find((k) =>
        trimmed.toUpperCase().includes(k),
      );
      map[inp.address] = matched ? inputDict[matched]! : trimmed.slice(0, 7);
    }
  }

  for (const out of ioMapping.outputs) {
    if (!out.wired) continue;
    const firstLoad = out.loadIds[0];
    if (firstLoad !== undefined) {
      map[out.address] = outputDict[firstLoad] ?? firstLoad;
    } else if (out.chainLabel.trim() !== '') {
      const trimmed = out.chainLabel.trim();
      const matched = Object.keys(outputDict).find((k) =>
        trimmed.toUpperCase().includes(k),
      );
      map[out.address] = matched ? outputDict[matched]! : trimmed.slice(0, 7);
    }
  }

  if (isQ5) {
    for (const [dev, text] of Object.entries(Q5_INTERNAL_COMMENTS)) {
      if (map[dev] === undefined) {
        map[dev] = text;
      }
    }
  }
  if (isQ6) {
    for (const [dev, text] of Object.entries(Q6_INTERNAL_COMMENTS)) {
      if (map[dev] === undefined) {
        map[dev] = text;
      }
    }
  }

  // 第 3 題伺服驅動器 CN1 動態偵測標註（同時支援軸一 Y0/Y4 與軸二 Y1/Y5）
  if (servoChannel !== null && servoChannel !== undefined) {
    if (servoChannel.rdyInputAddress) {
      map[servoChannel.rdyInputAddress] = 'RDY備妥';
    }
    if (servoChannel.pulseAxis === 1) {
      map.Y0 = 'PP軸1脈';
      map.Y4 = 'NP軸1向';
    } else if (servoChannel.pulseAxis === 2) {
      map.Y1 = 'PP軸2脈';
      map.Y5 = 'NP軸2向';
    }
  }

  // 第 4 題 4 位 BCD 指撥 DSW 動態標註（資料線 4 個連續 X ＋ 選位線 4 個連續 Y）
  if (commChannel !== null && commChannel !== undefined) {
    const bitNames = ['DSW-1', 'DSW-2', 'DSW-4', 'DSW-8'];
    const digNames = ['DSW位0', 'DSW位1', 'DSW位2', 'DSW位3'];
    if (commChannel.dswDataStartX !== null) {
      const start = parseDeviceAddress(commChannel.dswDataStartX);
      if (start !== null && start.family === 'X') {
        for (let i = 0; i < 4; i += 1) {
          const addr = `X${(start.value + i).toString(8)}`;
          map[addr] = bitNames[i]!;
        }
      }
    }
    if (commChannel.dswStrobeStartY !== null) {
      const start = parseDeviceAddress(commChannel.dswStrobeStartY);
      if (start !== null && start.family === 'Y') {
        for (let i = 0; i < 4; i += 1) {
          const addr = `Y${(start.value + i).toString(8)}`;
          map[addr] = digNames[i]!;
        }
      }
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
      } else if (el.kind === 'NUMERIC_INPUT' || el.kind === 'NUMERIC_DISPLAY') {
        const regKey = normalizeDeviceKey(el.register);
        if (regKey !== null) {
          map[regKey] = HMI_NUMERIC_SHORT_NAMES[el.targetId] ?? el.label.slice(0, 6);
        }
        if (el.blinkBit !== undefined) {
          const blinkKey = normalizeDeviceKey(el.blinkBit);
          if (blinkKey !== null) {
            map[blinkKey] = `${el.label.slice(0, 3)}閃`;
          }
        }
      }
    }

    if (hmiConfig.alarms !== undefined) {
      const ALARM_SHORT_NAMES: Record<string, string> = {
        ALM_LSL: '左極限警',
        ALM_LSR: '右極限警',
        ALM_EMS: '緊急停機',
      };
      for (const alm of hmiConfig.alarms) {
        const key = normalizeDeviceKey(alm.bit);
        if (key !== null) {
          map[key] = ALARM_SHORT_NAMES[alm.id] ?? alm.message.slice(0, 7);
        }
      }
    }
  }

  return map;
}

/**
 * 萃取 HMI 畫面所有控制元件、指示燈、數值暫存器、閃爍位元與警報位元之綁定清單，
 * 供關卡 2/3/4 右側「HMI 對照表」即時顯示。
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
        label:
          el.targetId === 'PB1'
            ? 'PB1 (警報OFF)'
            : el.targetId === 'PB2'
              ? 'PB2 (手動操作)'
              : el.label,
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
    } else if (el.kind === 'NUMERIC_INPUT' || el.kind === 'NUMERIC_DISPLAY') {
      const addr = normalizeDeviceKey(el.register) ?? el.register.toUpperCase();
      const displayAddr = el.is32Bit ? `D${addr}` : addr;
      rows.push({
        key: `num-${el.id}`,
        address: displayAddr,
        category: el.kind === 'NUMERIC_INPUT' ? 'NUMERIC_IN' : 'NUMERIC_DISP',
        label: el.label,
        detail: `${el.is32Bit ? '32-bit ' : '16-bit '}${el.unit ?? ''}${el.decimals ? ` (小數 ${el.decimals} 位)` : ''}`.trim(),
        is32Bit: el.is32Bit,
        decimals: el.decimals,
        unit: el.unit,
        displayMap: el.kind === 'NUMERIC_DISPLAY' ? el.displayMap : undefined,
      });
      if (el.blinkBit !== undefined) {
        const bAddr = normalizeDeviceKey(el.blinkBit) ?? el.blinkBit.toUpperCase();
        rows.push({
          key: `blink-${el.id}`,
          address: bAddr,
          category: 'BLINK',
          label: `${el.label} 閃爍`,
          detail: '1Hz 閃爍控制位元',
        });
      }
    }
  }

  if (hmiConfig.alarms !== undefined) {
    for (const alm of hmiConfig.alarms) {
      const addr = normalizeDeviceKey(alm.bit) ?? alm.bit.toUpperCase();
      rows.push({
        key: `alm-${alm.id}`,
        address: addr,
        category: 'ALARM',
        label: alm.message,
        detail: '跨頁即時警報彈窗位元',
      });
    }
  }

  return rows;
}

/** 依 PLC 記憶體讀取數值暫存器（支援 16/32 位元二補數、小數位數與 displayMap） */
export function readPlcRegisterFormatted(
  plcMemory: PlcMemory | null,
  row: HmiBindingReferenceRow,
): string {
  if (plcMemory === null) return '---';
  const rawAddr = row.address.startsWith('DD') ? row.address.slice(1) : row.address;
  const parsed = parseDeviceAddress(rawAddr.trim().toUpperCase());
  if (parsed === null || parsed.family !== 'D') return '---';
  const rawValue = row.is32Bit
    ? (((plcMemory.D[parsed.value] ?? 0) & 0xffff) |
        (((plcMemory.D[parsed.value + 1] ?? 0) & 0xffff) << 16)) |
      0
    : toInt16(plcMemory.D[parsed.value] ?? 0);
  if (row.displayMap !== undefined && row.displayMap[rawValue] !== undefined) {
    return row.displayMap[rawValue]!;
  }
  const dec = row.decimals ?? 0;
  const numStr = dec > 0 ? (rawValue / 10 ** dec).toFixed(dec) : String(rawValue);
  return row.unit ? `${numStr} ${row.unit}` : numStr;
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
