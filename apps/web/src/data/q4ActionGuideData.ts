import type { PhysicalActionType, Q4PlantSnapshot } from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';
import type {
  FactoryWhyCard,
  OfficialRubricRow,
  TutorialPresetAction,
} from './q1ActionGuideData.js';

export type Q4GuideControlTarget =
  | 'NFB'
  | 'DSW'
  | 'VR'
  | 'LT1'
  | 'LT2'
  | 'LT3'
  | 'COS4'
  | 'COS5'
  | 'PB1'
  | 'PB2'
  | 'PB3'
  | 'PB4'
  | 'TH_TEST'
  | 'TH_RESET'
  | 'OUTAGE_3S'
  | 'OUTAGE_10S';

export interface Q4OfficialRubricItem {
  caseId: string;
  title: string;
  primaryChecksCount: number;
  secondaryWeight: number;
  otherDefectClause?: string;
  rows: OfficialRubricRow[];
}

export interface Q4TutorialStepSpec {
  id: string;
  title: string;
  rubricCaseId: string;
  rubricStepLabel: string;
  rubricRowIndices: number[];
  getActiveRubricRowIndex?: (
    snap: Q4PlantSnapshot,
    mem: PlcMemory | null,
  ) => number | null;
  otherDefectWarning?: string;
  targetControl: Q4GuideControlTarget | null;
  highlightHint?: string;
  actionPrompt: string;
  observePrompt: string;
  autoPauseBeforeAction: boolean;
  autoDemoActions: TutorialPresetAction[];
  fastForwardMs?: number;
  isActionTriggered?: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ) => boolean;
  isCompleted: (snap: Q4PlantSnapshot, mem: PlcMemory | null) => boolean;
  factoryWhy: FactoryWhyCard;
}

export interface Q4TutorialUnitSpec {
  id: string;
  unitNumber: number;
  shortTitle: string;
  title: string;
  subtitle: string;
  rubricIds: string[];
  setupActions?: TutorialPresetAction[];
  steps: Q4TutorialStepSpec[];
}

export const Q4_OTHER_DEFECT_RULES: ReadonlyArray<{
  code: string;
  severity: '重大缺點（直接不合格）' | '主要缺點（0 容錯）';
  clause: string;
}> = [
  {
    code: '§2.1 RS-485 與混壓 COM',
    severity: '重大缺點（直接不合格）',
    clause: 'CH2 RS-485（D+/D-/SG）不可反接或短路；COM1–COM2 AC 220V 黃線與 COM3 DC 指撥選位藍線須嚴格分組隔離。',
  },
  {
    code: '§2.2 PB4 / TH 1b NC 斷線保護',
    severity: '重大缺點（直接不合格）',
    clause: '緊急停止 PB4 (EMS) 與積熱電驛 TH (15A) 皆須採常閉 1b 接點，斷線即等同動作觸發停機與警報。',
  },
  {
    code: '§2.3 出料中斷電 ≤5s / >5s',
    severity: '主要缺點（0 容錯）',
    clause: '出料中斷電 ≤5 秒復電須自動續排；斷電 >5 秒復電須鎖定禁止自動排料，待操作者按 PB3 手動清料＋歸零後 5 秒關門。',
  },
  {
    code: '§2.4 LS-G 閘門限位連鎖',
    severity: '主要缺點（0 容錯）',
    clause: '閘門未關妥（LS-G 未動作）時，無論手動 PB2 或自動 PB1／批次間皆禁止啟動下料馬達 M1。',
  },
];

/**
 * 108 第四題官方評分表 5 大項（次要功能權重合計 3 + 14 + 19 + 11 + 8 = 55，容許錯誤 ≤ 11）
 */
export const Q4_OFFICIAL_RUBRIC_ITEMS: ReadonlyArray<Q4OfficialRubricItem> = [
  {
    caseId: '壹',
    title: '項次 壹：檢視計量值與切斷值（四段補償）',
    primaryChecksCount: 3,
    secondaryWeight: 3,
    otherDefectClause: '須依 LT1(20%) / LT2(12%) / LT3(6%) / 低於LT3(0%) 動態切換 D1',
    rows: [
      {
        order: '1',
        operation: '指撥設 100.0 kg、切 LT1=空/LT2=空/LT3=滿',
        steadyOn: 'D0=100.0、D1=94.0（6% 補償）',
        flashing: '—',
        timing: '即時',
        primaryMotors: '全停',
      },
      {
        order: '2',
        operation: '切 LT2=滿（中位準）再切 LT1=滿（高位準）',
        steadyOn: 'D1 依序變 88.0（12%）→ 80.0（20%）',
        flashing: '—',
        timing: '即時',
        primaryMotors: '全停',
      },
      {
        order: '3',
        operation: '旋轉 VR 荷重元模擬器由 0 → 增大',
        steadyOn: 'HMI 計量值 D2 隨 FBs-1HLC5 讀值同步上升',
        flashing: '—',
        timing: '即時',
        primaryMotors: '全停',
      },
    ],
  },
  {
    caseId: '貳',
    title: '項次 貳：手動操作（COS4=1，PB3/LS-G/PB2）',
    primaryChecksCount: 14,
    secondaryWeight: 14,
    otherDefectClause: 'LS-G 未關妥或低於 LT3 時按 PB2 必須禁止啟動 M1',
    rows: [
      {
        order: '1',
        operation: 'COS4=1 按 PB3 開閘排料至 0 kg',
        steadyOn: 'MC2 / PL2 ON，D3 倒數 5→0 後關閘',
        flashing: '—',
        timing: '歸零後 5s 倒數',
        primaryMotors: 'MC2 開閘',
      },
      {
        order: '2',
        operation: '強制 LS-G 未關妥，按住 PB2 測試連鎖',
        steadyOn: 'MC1 / PL1 維持 OFF（封鎖下料）',
        flashing: '—',
        timing: '即時',
        primaryMotors: '全停',
      },
      {
        order: '3',
        operation: '恢復 LS-G 關妥，按住 PB2 手動下料至切斷值',
        steadyOn: 'MC1 / PL1 ON，達 D1（80.0 kg）自動停止',
        flashing: '—',
        timing: '達 D1 即停',
        primaryMotors: 'M1 下料',
      },
    ],
  },
  {
    caseId: '參',
    title: '項次 參：自動操作（COS4=2，殘料 15s 與 3 次計量）',
    primaryChecksCount: 19,
    secondaryWeight: 19,
    otherDefectClause: '殘料 15s 與第 3 次後 10s 冷卻倒數期間按 PB1 皆無作用',
    rows: [
      {
        order: '1',
        operation: '計量桶有殘料（20 kg）切入 COS4=2 自動模式',
        steadyOn: 'D3 倒數 15→0，時間到 MC2/PL2 排空歸零關門',
        flashing: '—',
        timing: '15s 倒數 → 開閘',
        primaryMotors: '15s 後 MC2',
      },
      {
        order: '2',
        operation: '桶空且 LS-G 關妥按 PB1 啟動單週期 3 次計量',
        steadyOn: '下料→達 D1 停 5s→開閘歸零→隔 3s 重複共 3 次',
        flashing: '—',
        timing: '停 5s / 間隔 3s',
        primaryMotors: 'M1 ↔ MC2 ×3',
      },
      {
        order: '3',
        operation: '第 3 次排空關門後進入 10 秒冷卻倒數',
        steadyOn: 'D3 倒數 10→0，期間按 PB1 無作用，結束復歸',
        flashing: '—',
        timing: '10s 冷卻封鎖',
        primaryMotors: '全停',
      },
    ],
  },
  {
    caseId: '肆',
    title: '項次 肆：EMS 緊急停止與 TH 15A 過載保護',
    primaryChecksCount: 11,
    secondaryWeight: 11,
    otherDefectClause: 'PB4 與 TH 皆為 1b NC；EMS 時 BZ 0.5s 斷續響，TH 時 BZ 恆響',
    rows: [
      {
        order: '1',
        operation: '運轉中壓下 PB4 (EMS) 緊急停止',
        steadyOn: 'MC1/MC2/PL1/PL2 全停',
        flashing: 'BZ 1Hz（0.5s）斷續響',
        timing: '即時',
        primaryMotors: '急停全停',
      },
      {
        order: '2',
        operation: '將 COS4 切至 0（BZ 停）位置',
        steadyOn: 'BZ 停響，警報燈 PL3 亮',
        flashing: '—',
        timing: '即時',
        primaryMotors: '全停',
      },
      {
        order: '3',
        operation: '解除 PB4 並測試 TH 過載跳脫與復歸',
        steadyOn: 'TH 跳脫全停且 BZ 恆響，按 RST 復歸停響',
        flashing: '—',
        timing: '即時',
        primaryMotors: '過載全停',
      },
    ],
  },
  {
    caseId: '伍',
    title: '項次 伍：出料中斷電保持（≤5s 自動續排 vs >5s 鎖定清料）',
    primaryChecksCount: 8,
    secondaryWeight: 8,
    otherDefectClause: '須運用 FX3U 停電保持區（M500/D210）與 32-bit RTC 秒差計算',
    rows: [
      {
        order: '1',
        operation: '出料中（MC2 ON，計量 20 kg）斷電 3 秒後復電',
        steadyOn: '復電自動維持 MC2/PL2 續排至 0 kg 立即關門',
        flashing: '—',
        timing: '≤ 5 秒復電',
        primaryMotors: 'MC2 續排',
      },
      {
        order: '2',
        operation: '出料中（MC2 ON，計量 20 kg）斷電 10 秒後復電',
        steadyOn: '鎖定禁止自動出料與 15s 清料，等待 PB3',
        flashing: '—',
        timing: '> 5 秒復電',
        primaryMotors: '鎖定全停',
      },
      {
        order: '3',
        operation: '在 COS4=2 直接按 PB3 清料至 0 kg',
        steadyOn: 'MC2/PL2 排空至 0 kg 後續開 5 秒（D3 倒數）再關閘',
        flashing: '—',
        timing: '歸零後 5s 倒數',
        primaryMotors: 'MC2 清料 5s',
      },
    ],
  },
];

export const Q4_RUBRIC_BY_ID: Readonly<Record<string, Q4OfficialRubricItem>> =
  Object.fromEntries(Q4_OFFICIAL_RUBRIC_ITEMS.map((item) => [item.caseId, item]));

/**
 * 01300 第四題獨立黃金沙盒「6 單元互動動作導覽」
 */
export const Q4_TUTORIAL_UNITS: ReadonlyArray<Q4TutorialUnitSpec> = [
  // === 單元 1：四段料位動態補償與 RS-485 讀值 ===
  {
    id: 'q4-u1-comp',
    unitNumber: 1,
    shortTitle: '1 補償讀值',
    title: '單元 1：DSW 指撥、RS-485 讀值與四段料位補償',
    subtitle: '對齊官方評分表 項次 壹（0% / 6% / 12% / 20% 補償）',
    rubricIds: ['壹'],
    setupActions: [
      { action: 'SET_DSW', target: 'DSW', value: 1000, advanceMs: 120 },
      { action: 'SET_SWITCH', target: 'LT1', value: false, advanceMs: 60 },
      { action: 'SET_SWITCH', target: 'LT2', value: false, advanceMs: 60 },
      { action: 'SET_SWITCH', target: 'LT3', value: true, advanceMs: 120 },
    ],
    steps: [
      {
        id: 'q4-u1-s1-lt1',
        title: '切換 LT1 滿位觀察切斷值由 94.0 變 80.0 kg',
        rubricCaseId: '壹',
        rubricStepLabel: '項次 壹 · 1–2',
        rubricRowIndices: [0, 1],
        targetControl: 'LT1',
        highlightHint: '點切 LT1 滿位',
        actionPrompt:
          '目前設定值 D0 = 100.0 kg，僅 LT3 滿位（補償 6%，D1 = 94.0 kg）。請點擊下方料位群組的「LT1」切為「1滿」，觀察切斷值 D1 立即降為 80.0 kg（20% 補償）。',
        observePrompt:
          '觀察圖 4-7 內建 HMI：儲料桶「高位準」轉為綠燈，且切斷值顯示 D1 已即時變為 80.0 kg（100.0 − 20%）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'LT1', value: true, advanceMs: 160 }],
        isActionTriggered: (a, t, v) => a === 'SET_SWITCH' && t === 'LT1' && v === true,
        isCompleted: (snap, mem) =>
          snap.controls.lt1Full && mem !== null && Math.abs((mem.D[1] ?? 0) - 800) <= 1,
        factoryWhy: {
          headline: '為什麼儲料桶料位越高，提早切斷的補償百分比要越大？',
          reason:
            '儲料桶滿料時底部粉料承受的靜壓最高，加上 M1 下料馬達停止瞬間空中仍有一段「落差粉料」正在掉落。高位準（LT1）靜壓大、流速快，需提早 20% 切斷才能剛好落準 100 kg；料位越低流速越緩，因此依序改採 12%、6% 與 0% 補償。',
        },
      },
      {
        id: 'q4-u1-s2-vr',
        title: '旋轉荷重元 VR 模擬器確認 RS-485 讀值同步',
        rubricCaseId: '壹',
        rubricStepLabel: '項次 壹 · 3',
        rubricRowIndices: [2],
        targetControl: 'VR',
        highlightHint: '調高荷重元 VR',
        actionPrompt:
          '請拖曳旋轉或滾輪微調右側「荷重元 VR」多圈輪盤至 15 kg 以上（或點「自動演示」），驗證 FBs-1HLC5 透過 CH2 RS-485 ADPRW 寫入 HMI 計量值 D2。',
        observePrompt:
          '計量桶粉料同步上升，FBs-1HLC5 暫存器 42307 經 ADPRW 讀回並換算至 HMI 計量值 D2（單位 0.1 kg）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_WEIGHT', target: 'WEIGHT_KG', value: 25, advanceMs: 220 }],
        isActionTriggered: (a, t) => a === 'SET_WEIGHT' && (t === 'WEIGHT_KG' || t === 'VR_TURNS'),
        isCompleted: (snap, mem) =>
          snap.weightKg >= 15 && mem !== null && (mem.D[2] ?? 0) >= 150,
        factoryWhy: {
          headline: '為什麼秤重模組用 RS-485 Modbus（ADPRW）而不用類比電壓 0–10V？',
          reason:
            '粉料工廠現場馬達與變頻器電磁雜訊強，類比訊號容易飄移；採用差動訊號 RS-485（D+/D-/SG）以數位封包讀取 FBs-1HLC5 32-bit 42307 顯示值，抗干擾能力高且能直接偵測通訊斷線或極性反接。',
        },
      },
    ],
  },

  // === 單元 2：手動操作（COS4=1，PB3 5s 關門、LS-G 連鎖與 PB2 下料） ===
  {
    id: 'q4-u2-manual',
    unitNumber: 2,
    shortTitle: '2 手動連鎖',
    title: '單元 2：手動模式（PB3 5s 關門、LS-G 閘門連鎖與 PB2 下料）',
    subtitle: '對齊官方評分表 項次 貳（14 次要功能）',
    rubricIds: ['貳'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'COS4', value: '1', advanceMs: 80 },
      { action: 'SET_DSW', target: 'DSW', value: 1000, advanceMs: 80 },
      { action: 'SET_SWITCH', target: 'LT1', value: true, advanceMs: 60 },
      { action: 'SET_WEIGHT', target: 'WEIGHT_KG', value: 20, advanceMs: 120 },
    ],
    steps: [
      {
        id: 'q4-u2-s1-pb3',
        title: '按 PB3 手動出料，歸零後觀察 5 秒倒數關閘',
        rubricCaseId: '貳',
        rubricStepLabel: '項次 貳 · 1',
        rubricRowIndices: [0],
        targetControl: 'PB3',
        highlightHint: '點按 PB3 出料',
        actionPrompt:
          '在手動模式（COS4=1）下，請先點按「PB3（手出料）」開啟出料閘門 MC2/PL2，觀察計量值由 20 kg 歸零後再經 5 秒倒數（D3）關閉閘門。',
        observePrompt:
          'MC2/PL2 開閘排料至 0.0 kg，歸零後 HMI 計時器 D3 倒數 5→0 秒再關閘進入手動待料（可點「快轉完成」）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB3', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB3', advanceMs: 80 },
        ],
        fastForwardMs: 7500,
        isActionTriggered: (a, t) => a === 'PRESS' && t === 'PB3',
        isCompleted: (snap, mem) =>
          snap.weightKg <= 0.1 &&
          !snap.loads.MC2 &&
          snap.gateClosed &&
          mem !== null &&
          mem.S[22] === true &&
          (mem.D[3] ?? 0) === 0,
        factoryWhy: {
          headline: '手動出料歸零後為什麼還要多等 5 秒才關門？',
          reason:
            '秤重顯示 0.0 kg 時，桶壁與閘門邊緣常仍黏附少量餘粉；多保持開閘 5 秒能讓殘餘粉料徹底落盡，避免關門後殘粉夾住氣壓閘門密封條造成漏料。',
        },
      },
      {
        id: 'q4-u2-s2-lsg',
        title: '測試 LS-G 閘門未關妥連鎖，確認恢復關妥後始可下料',
        rubricCaseId: '貳',
        rubricStepLabel: '項次 貳 · 2',
        rubricRowIndices: [1],
        targetControl: 'COS5',
        highlightHint: '點切換 LS-G 測試',
        actionPrompt:
          '點一下「限位 LS-G」模擬閘門卡料未關妥（此時按 PB2 無法啟動 M1），再切回連動關妥以解除連鎖。',
        observePrompt: '已確認 LS-G 未關妥時封鎖 M1 下料，且閘門已恢復關妥。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'FORCE_LS_G', value: false, advanceMs: 120 },
          { action: 'SET_SWITCH', target: 'FORCE_LS_G', value: 'AUTO', advanceMs: 120 },
        ],
        isActionTriggered: (a, t) => a === 'SET_SWITCH' && t === 'FORCE_LS_G',
        isCompleted: (snap) => snap.gateClosed,
        factoryWhy: {
          headline: '為什麼下料前一定要檢查出料閘門限位 LS-G？',
          reason:
            '若出料氣壓缸卡料未關緊，一旦啟動 M1 下料，粉料會直接穿過計量桶傾瀉到輸送帶或地面，且荷重元永遠秤不到切斷值導致馬達狂轉。透過 LS-G 實體限位開關連鎖即可從源頭防呆。',
        },
      },
      {
        id: 'q4-u2-s3-pb2-fill',
        title: '按住 PB2 手動下料至切斷值 80.0 kg 自動停止',
        rubricCaseId: '貳',
        rubricStepLabel: '項次 貳 · 3',
        rubricRowIndices: [2],
        targetControl: 'PB2',
        highlightHint: '按住 PB2 下料',
        actionPrompt:
          '閘門已關妥且高於 LT3！請點「自動演示」（或長按 PB2）啟動下料馬達 M1（MC1/PL1 ON），計量桶達切斷值 80.0 kg 將自動停機。',
        observePrompt:
          'M1 (MC1/PL1) 正在以 20 kg/s 下料，重量達 80.0 kg 後將立即切斷停機（可點「快轉完成」跳至達切斷值）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'PRESS', target: 'PB2', advanceMs: 120 }],
        fastForwardMs: 5500,
        isActionTriggered: (a, t) => a === 'PRESS' && t === 'PB2',
        isCompleted: (snap, mem) =>
          mem !== null && (mem.D[2] ?? 0) >= 800 && !snap.loads.MC1,
        factoryWhy: {
          headline: '手動點動模式為什麼達切斷值仍要自動強制停止？',
          reason:
            '手動試機時操作員可能忘記放開 PB2 按鈕，程式在手動下料條件中仍須串聯「D2 < D1」比較保護，避免過度裝填造成計量桶溢出或壓壞荷重元。',
        },
      },
    ],
  },

  // === 單元 3：自動操作（殘料 15s 與單週期 3 次計量 5s/3s/10s） ===
  {
    id: 'q4-u3-auto',
    unitNumber: 3,
    shortTitle: '3 自動3次',
    title: '單元 3：自動模式（殘料 15 秒排清 ＋ 連續 3 次計量）',
    subtitle: '對齊官方評分表 項次 參（19 次要功能）',
    rubricIds: ['參'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'COS4', value: '1', advanceMs: 60 },
      { action: 'SET_DSW', target: 'DSW', value: 1000, advanceMs: 60 },
      { action: 'SET_SWITCH', target: 'LT1', value: true, advanceMs: 60 },
      { action: 'SET_WEIGHT', target: 'WEIGHT_KG', value: 20, advanceMs: 140 },
    ],
    steps: [
      {
        id: 'q4-u3-s1-residual',
        title: '帶殘料切入自動（COS4=2），觀察 15 秒自動排清',
        rubricCaseId: '參',
        rubricStepLabel: '項次 參 · 1',
        rubricRowIndices: [0],
        targetControl: 'COS4',
        highlightHint: '切 COS4 到 2 自動',
        actionPrompt:
          '計量桶目前有 20 kg 殘料。請將「模式 COS4」切至「2（自動）」，觀察 HMI D3 倒數 15 秒（期間 PB1 封鎖），時間到自動開閘排清。',
        observePrompt:
          'D3 正在倒數 15 秒，倒數結束後 MC2/PL2 將自動開啟並排空至 0.0 kg 後關門（可點「快轉完成」加速）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'COS4', value: '2', advanceMs: 120 }],
        fastForwardMs: 17500,
        isActionTriggered: (a, t, v) => a === 'SET_SWITCH' && t === 'COS4' && v === '2',
        isCompleted: (snap, mem) =>
          snap.controls.cos4Position === '2' &&
          snap.weightKg <= 0.1 &&
          !snap.loads.MC2 &&
          mem !== null &&
          mem.S[33] === true &&
          (mem.D[3] ?? 0) === 0,
        factoryWhy: {
          headline: '自動模式一開始為什麼不直接清料，要先等 15 秒？',
          reason:
            '切入自動模式前下方可能仍有作業員或容器尚未就位，15 秒倒數提供人員撤離與備料袋對位的安全緩衝時間，並在此期間封鎖 PB1 防止新舊粉料混重。',
        },
      },
      {
        id: 'q4-u3-s2-3batches',
        title: '按 PB1 啟動單週期 3 次連續計量（5s / 3s 循環）',
        rubricCaseId: '參',
        rubricStepLabel: '項次 參 · 2',
        rubricRowIndices: [1],
        targetControl: 'PB1',
        highlightHint: '點按 PB1 自動計量',
        actionPrompt:
          '殘料已排清且閘門關妥！請點按「PB1（自動）」啟動連續 3 次計量循環（每次下料達 80 kg → 停 5s → 開閘出料 → 關門隔 3s）。',
        observePrompt:
          '系統正在自動執行第 1～3 次計量循環（C0 計次 0→3），3 次排空後將進入 10 秒冷卻（可點「快轉完成」跳至 3 次完成）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB1', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB1', advanceMs: 80 },
        ],
        fastForwardMs: 48000,
        isActionTriggered: (a, t) => a === 'PRESS' && t === 'PB1',
        isCompleted: (_snap, mem) => mem !== null && mem.S[39] === true,
        factoryWhy: {
          headline: '批次間停 5 秒、隔 3 秒的實務用意？',
          reason:
            '下料完停 5 秒讓秤台震動平息以確認重量穩定；排料關門後隔 3 秒讓氣壓缸確實回位並確認 LS-G 關妥，確保連續 3 包計量精準無誤。',
        },
      },
      {
        id: 'q4-u3-s3-cooldown',
        title: '觀察第 3 次完成後 10 秒冷卻倒數（D3 10→0）復歸',
        rubricCaseId: '參',
        rubricStepLabel: '項次 參 · 3',
        rubricRowIndices: [2],
        targetControl: null,
        actionPrompt:
          '已完成 3 次計量並進入 10 秒冷卻（S39），期間 HMI 計時器 D3 倒數 10→0 秒且封鎖 PB1，請觀察倒數結束後復歸待機。',
        observePrompt:
          'D3 正在倒數 10 秒冷卻，歸零後 C0 清零並復歸自動待機（可點「快轉完成」直接完成冷卻）。',
        autoPauseBeforeAction: false,
        autoDemoActions: [],
        fastForwardMs: 12500,
        isCompleted: (snap, mem) =>
          mem !== null &&
          mem.S[33] === true &&
          (mem.C[0]?.acc ?? 0) === 0 &&
          (mem.D[3] ?? 0) === 0 &&
          !snap.loads.MC1 &&
          !snap.loads.MC2,
        factoryWhy: {
          headline: '為什麼 3 次計量完成後要強制冷卻 10 秒並封鎖 PB1？',
          reason:
            '每批 3 包完成後下游包裝線需要進行封口、移載與換棧板，強制 10 秒冷卻倒數可防止操作員過快重複觸發 PB1 造成堆疊碰撞。',
        },
      },
    ],
  },

  // === 單元 4：EMS 緊急停止與 TH 過載保護 ===
  {
    id: 'q4-u4-safety',
    unitNumber: 4,
    shortTitle: '4 急停過載',
    title: '單元 4：PB4 (EMS) 0.5s 斷續響、COS4=0 消音亮 PL3 與 TH 過載',
    subtitle: '對齊官方評分表 項次 肆（11 次要功能）＋ §2 其它規定',
    rubricIds: ['肆'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'COS4', value: '2', advanceMs: 80 },
      { action: 'SET_WEIGHT', target: 'WEIGHT_KG', value: 0, advanceMs: 120 },
      { action: 'PRESS', target: 'PB1', advanceMs: 200 },
      { action: 'RELEASE', target: 'PB1', advanceMs: 400 },
    ],
    steps: [
      {
        id: 'q4-u4-s1-ems',
        title: '下料中壓下 PB4 (EMS) 急停，確認 BZ 0.5s 斷續響',
        rubricCaseId: '肆',
        rubricStepLabel: '項次 肆 · 1',
        rubricRowIndices: [0],
        otherDefectWarning: 'PB4 必須接 1b (NC)，壓下或斷線皆須即刻停機',
        targetControl: 'PB4',
        highlightHint: '壓下 PB4 急停',
        actionPrompt:
          'M1 (MC1/PL1) 正在自動下料中！請點擊右下角紅色蘑菇頭「PB4（緊急停止）」，觀察 MC1/PL1 即刻切斷且 BZ 以 0.5 秒斷續鳴響。',
        observePrompt: '已急停全停，BZ 以 1Hz（0.5s ON/OFF）斷續警報。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'PRESS', target: 'PB4', advanceMs: 300 }],
        isActionTriggered: (a, t) =>
          (a === 'PRESS' || a === 'TRIP' || a === 'SET_SWITCH') &&
          (t === 'PB4' || t === 'EMS'),
        isCompleted: (snap) => snap.controls.pb4EmsLatched && !snap.loads.MC1 && !snap.loads.PL1,
        factoryWhy: {
          headline: '為什麼 EMS 警報用 0.5s 斷續響，而 TH 過載用連續恆響？',
          reason:
            '現場操作員聽聲辨位就能立刻區分異常類別：斷續急促音表示人為按下急停（需檢查現場並確認 COS4 切 0 消音），連續長鳴表示馬達過載跳脫（需開盤檢查電流與熱繼電器）。',
        },
      },
      {
        id: 'q4-u4-s2-cos0',
        title: '切 COS4 到 0（BZ 停）消音並點亮 PL3 警報燈',
        rubricCaseId: '肆',
        rubricStepLabel: '項次 肆 · 2',
        rubricRowIndices: [1],
        targetControl: 'COS4',
        highlightHint: '切 COS4 到 0',
        actionPrompt:
          '請將「模式 COS4」切至中間「0（BZ停）」，觀察 BZ 立即停止鳴響，並改由紅色警報燈 PL3 亮起提醒急停尚未解除。',
        observePrompt: 'BZ 已消音，PL3 亮起指示急停栓鎖中。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'COS4', value: '0', advanceMs: 200 }],
        isActionTriggered: (a, t, v) => a === 'SET_SWITCH' && t === 'COS4' && v === '0',
        isCompleted: (snap) =>
          snap.controls.cos4Position === '0' && !snap.loads.BZ && snap.loads.PL3,
        factoryWhy: {
          headline: '消音後為什麼還要亮起 PL3 警報燈？',
          reason:
            '切至 COS4=0 僅暫時解除刺耳的蜂鳴聲以方便人員排查故障，PL3 視覺紅燈可防止值班人員忘記急停仍處於鎖定狀態。',
        },
      },
      {
        id: 'q4-u4-s3-th',
        title: '解除急停並按下右側 TH「TRIP」測試過載保護',
        rubricCaseId: '肆',
        rubricStepLabel: '項次 肆 · 3',
        rubricRowIndices: [2],
        otherDefectWarning: 'TH 必須接 1b (NC)，跳脫後 BZ 連續恆響至復歸',
        targetControl: 'TH_TEST',
        highlightHint: '按 TH 紅色 TRIP',
        actionPrompt:
          '點擊「自動演示」（或先旋開 PB4 後按右側盤內 TH 紅色「TRIP」鈕），觀察積熱電驛過載跳脫時全機停止且 BZ 連續恆響。',
        observePrompt: 'TH 已跳脫，全負載停止且 BZ 連續恆響，按藍色 RST 可復歸。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'RELEASE', target: 'PB4', advanceMs: 120 },
          { action: 'TRIP', target: 'TH', advanceMs: 240 },
        ],
        isActionTriggered: (a, t) => a === 'TRIP' && t === 'TH',
        isCompleted: (snap) => snap.controls.thTripped && snap.loads.BZ && !snap.loads.MC1,
        factoryWhy: {
          headline: '為什麼 TH (15A) 跳脫保護也必須採用 1b NC 接點？',
          reason:
            '若控制線因粉塵腐蝕或震動鬆脫斷線，常閉 b 接點會立刻轉 OFF 讓 PLC 視為過載停機（Fail-Safe）；若誤用 a 接點，斷線後馬達燒毀 PLC 卻渾然不覺。',
        },
      },
    ],
  },

  // === 單元 5：出料中斷電 ≤ 5 秒復電自動續排 ===
  {
    id: 'q4-u5-outage-short',
    unitNumber: 5,
    shortTitle: '5 斷電≤5s',
    title: '單元 5：出料中斷電 ≤ 5 秒復電自動續排（停電保持 ＋ RTC）',
    subtitle: '對齊官方評分表 項次 伍（≤ 5 秒復電續排）',
    rubricIds: ['伍'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'COS4', value: '1', advanceMs: 80 },
      { action: 'SET_WEIGHT', target: 'WEIGHT_KG', value: 25, advanceMs: 120 },
      { action: 'PRESS', target: 'PB3', advanceMs: 180 },
      { action: 'RELEASE', target: 'PB3', advanceMs: 60 },
      { action: 'SET_WEIGHT', target: 'WEIGHT_KG', value: 20, advanceMs: 100 },
    ],
    steps: [
      {
        id: 'q4-u5-s1-3s',
        title: '出料中點擊「斷電 3s 復電」，驗證自動維持開閘續排',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍 · 1',
        rubricRowIndices: [0],
        targetControl: 'OUTAGE_3S',
        highlightHint: '點「斷電 3s 復電」',
        actionPrompt:
          '目前正處於 MC2/PL2 開閘出料中（計量約 20 kg），PLC 已將出料旗標 M500 與 RTC 秒數寫入停電保持區。請點右側「斷電 3s 復電」測試短暫瞬斷。',
        observePrompt:
          '復電後計算停電時間 3 秒 ≤ 5 秒，PLC 立即自動恢復 MC2/PL2 續排至 0.0 kg，並銜接 5 秒延遲倒數（D3）後自動關閘（可點「快轉完成」）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'POWER_CYCLE_OUTAGE', target: 'NFB', value: 3000, advanceMs: 160 }],
        fastForwardMs: 7500,
        isActionTriggered: (a) => a === 'POWER_CYCLE_OUTAGE',
        isCompleted: (snap) => snap.weightKg <= 0.1 && !snap.loads.MC2 && snap.gateClosed,
        factoryWhy: {
          headline: '為什麼 FX3U 計算停電秒數必須用停電保持區＋32-bit RTC 運算？',
          reason:
            '一般輔助繼電器（M0–M499）與 D0–D199 斷電即歸零，唯有停電保持區（M500–M1023 / D200–D511）能記住斷電前是否正在出料以及斷電時刻；另因 10 點過後 時×3600 超過 16-bit 上限 32767，必須採 32-bit DADD/DSUB 避免溢位誤判。',
        },
      },
    ],
  },

  // === 單元 6：出料中斷電 > 5 秒復電鎖定與 PB3 手動清料 5s ===
  {
    id: 'q4-u6-outage-long',
    unitNumber: 6,
    shortTitle: '6 斷電>5s',
    title: '單元 6：出料中斷電 > 5 秒復電鎖定，於 COS4=2 按 PB3 清料 5s',
    subtitle: '對齊官方評分表 項次 伍（> 5 秒復電鎖定與 PB3 清料）',
    rubricIds: ['伍'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'COS4', value: '2', advanceMs: 80 },
      { action: 'SET_WEIGHT', target: 'WEIGHT_KG', value: 25, advanceMs: 15300 },
      { action: 'SET_WEIGHT', target: 'WEIGHT_KG', value: 25, advanceMs: 80 },
    ],
    steps: [
      {
        id: 'q4-u6-s1-10s',
        title: '出料中點擊「斷電 10s 復電」，驗證復電鎖定禁止自動出料',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍 · 2',
        rubricRowIndices: [1],
        targetControl: 'OUTAGE_10S',
        highlightHint: '點「斷電 10s 復電」',
        actionPrompt:
          '請點擊右側「斷電 10s 復電」，模擬長時間停電（10 秒 > 5 秒）。復電後觀察 MC2 保持關閉且不啟動 15s 自動殘料排清。',
        observePrompt: '停電 10 秒 > 5 秒，系統已進入停電保持鎖定（M501 ON），靜待操作員確認安全後按 PB3。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'POWER_CYCLE_OUTAGE', target: 'NFB', value: 10000, advanceMs: 160 }],
        isActionTriggered: (a) => a === 'POWER_CYCLE_OUTAGE',
        isCompleted: (snap, mem) =>
          !snap.loads.MC2 && !snap.loads.PL2 && (mem?.M[501] === true || mem?.S[45] === true),
        factoryWhy: {
          headline: '為什麼停電超過 5 秒復電後絕對不可自動開閘續排？',
          reason:
            '停電超過 5 秒時，下游輸送帶早已停機或人員可能已走入機台下方清理；若復電自動開閘會造成粉料掩埋或人員砸傷，因此必須強制鎖定由操作員目視確認後手動按 PB3 清料。',
        },
      },
      {
        id: 'q4-u6-s2-pb3-clear',
        title: '在 COS4=2 直接按 PB3 手動清料，歸零後續開 5 秒關閘',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍 · 3',
        rubricRowIndices: [2],
        targetControl: 'PB3',
        highlightHint: '點按 PB3 清料',
        actionPrompt:
          '無須切換 COS4，直接在 COS4=2 下點按「PB3（手出料）」開閘排清殘料，歸零後續開 5 秒（D3 倒數）關閘並解除鎖定復歸正常。',
        observePrompt:
          'MC2/PL2 開閘排空至 0.0 kg 後，D3 倒數 5→0 秒關門並清除 M501 鎖定（可點「快轉完成」）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB3', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB3', advanceMs: 80 },
        ],
        fastForwardMs: 7500,
        isActionTriggered: (a, t) => a === 'PRESS' && t === 'PB3',
        isCompleted: (snap, mem) =>
          snap.weightKg <= 0.1 &&
          !snap.loads.MC2 &&
          snap.gateClosed &&
          mem !== null &&
          !mem.M[501] &&
          (mem.D[3] ?? 0) === 0,
        factoryWhy: {
          headline: '為什麼復電清料須等首次 ADPRW 讀值就緒（M21）再判斷歸零？',
          reason:
            '冷重啟最初 1～2 個掃描週期內，非停電保持區 D2 尚未收到 FBs-1HLC5 的 Modbus 回傳值而暫為 0；程式串聯 M21 首次讀值就緒旗標，可徹底杜絕復電當下誤判桶空而提前關閘。',
        },
      },
    ],
  },
];
