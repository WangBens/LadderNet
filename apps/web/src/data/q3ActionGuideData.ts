import type { PhysicalActionType, Q3PlantSnapshot } from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';
import type {
  FactoryWhyCard,
  OfficialRubricRow,
  TutorialPresetAction,
} from './q1ActionGuideData.js';

export type Q3GuideControlTarget =
  | 'NFB'
  | 'VS'
  | 'COS1'
  | 'COS2'
  | 'EMS'
  | 'MPG'
  | 'HMI_JOG_PARAMS'
  | 'HMI_MOVE_STEP'
  | 'HMI_JOG_PLUS'
  | 'HMI_JOG_MINUS'
  | 'HMI_HOME'
  | 'HMI_SAVE'
  | 'HMI_START'
  | 'HMI_STOP';

export interface Q3OfficialRubricItem {
  caseId: string;
  title: string;
  primaryChecksCount: number;
  secondaryWeight: number;
  otherDefectClause?: string;
  rows: OfficialRubricRow[];
}

export interface Q3TutorialStepSpec {
  id: string;
  title: string;
  rubricCaseId: string;
  rubricStepLabel: string;
  rubricRowIndices: number[];
  getActiveRubricRowIndex?: (
    snap: Q3PlantSnapshot,
    mem: PlcMemory | null,
  ) => number | null;
  otherDefectWarning?: string;
  targetControl: Q3GuideControlTarget | null;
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
  isCompleted: (snap: Q3PlantSnapshot, mem: PlcMemory | null) => boolean;
  factoryWhy: FactoryWhyCard;
}

export interface Q3TutorialUnitSpec {
  id: string;
  unitNumber: number;
  shortTitle: string;
  title: string;
  subtitle: string;
  rubricIds: string[];
  setupActions?: TutorialPresetAction[];
  steps: Q3TutorialStepSpec[];
}

function readSigned32(mem: PlcMemory | null, base: number): number {
  if (!mem) return 0;
  const lo = (mem.D[base] ?? 0) & 0xffff;
  const hi = (mem.D[base + 1] ?? 0) & 0xffff;
  return (hi << 16) | lo;
}

export const Q3_OTHER_DEFECT_RULES: ReadonlyArray<{
  code: string;
  severity: '重大缺點（直接不合格）' | '主要缺點（0 容錯）';
  clause: string;
}> = [
  {
    code: '§9.1 伺服 CN1 迴路',
    severity: '重大缺點（直接不合格）',
    clause: 'SDE-010A2 之 CN1-7 (OPC→24V+) 與 CN1-24 (SG→0V) 須接線完整；OPC 斷線會導致滑台不移動，SG 斷線導致 SON/RDY 失效。',
  },
  {
    code: '§9.2 極限 Light-ON NC',
    severity: '重大缺點（直接不合格）',
    clause: '左極限 LSL 與右極限 LSR 槽型光電須將 L 跨接 V+（Light-ON NC 斷線保護）；原點 DOG 維持 L 懸空（Dark-ON NO）。',
  },
  {
    code: '§9.3 EMS 1b NC 與 5 秒保護',
    severity: '主要缺點（0 容錯）',
    clause: 'EMS 須採常閉 1b 接點（斷線即急停），壓下立即切斷 MC1/SON 並彈 M354，解除後須滿 5 秒才可重新激磁。',
  },
  {
    code: '§9.4 手搖輪 C253 保留端子',
    severity: '主要缺點（0 容錯）',
    clause: 'MPG A/B 相固定接 X3/X4 對應 C253 兩相高速計數器，X5 必須保持空置不可佔用。',
  },
];

/**
 * 108 第三題官方評分表 9 大項（次要權重合計 4+10+12+10+19+18+16+10+8 = 107 項，容錯 ≤ 22 項）
 */
export const Q3_OFFICIAL_RUBRIC_ITEMS: ReadonlyArray<Q3OfficialRubricItem> = [
  {
    caseId: '壹',
    title: '項次 壹：送電初始與 5 秒延遲激磁',
    primaryChecksCount: 2,
    secondaryWeight: 4,
    otherDefectClause: '§9.3 送電未滿 5 秒不可提前吸合 MC1/SON',
    rows: [
      {
        order: '1',
        operation: 'NFB ON 送電 0～5 秒內',
        steadyOn: 'D109=2（定點設定）、無警報',
        flashing: '無',
        timing: '< 5.0s 延遲',
        primaryMotors: 'MC1 / SON / RDY 維持 OFF',
      },
      {
        order: '2',
        operation: '送電滿 5.0 秒後',
        steadyOn: 'D109=2、D110=5 mm',
        flashing: '無',
        timing: '≥ 5.0s 就緒',
        primaryMotors: 'MC1 吸合、SON 激磁、RDY ON',
      },
    ],
  },
  {
    caseId: '貳',
    title: '項次 貳：寸動設定畫面參數輸入與頻率換算',
    primaryChecksCount: 0,
    secondaryWeight: 10,
    rows: [
      {
        order: '1',
        operation: '輸入 D100=75 rpm、D102=120 rpm、TC(D108)=4.0 s',
        steadyOn: 'DD104=2.500 kHz、DD106=4.000 kHz',
        flashing: '無',
        timing: '即時運算',
        primaryMotors: 'f(Hz) = rpm × 2000 ÷ 60',
      },
      {
        order: '2',
        operation: '連按「移動量」鍵（M100）',
        steadyOn: 'D110 依序 5 → 10 → 20 → 5 mm 循環',
        flashing: '無',
        timing: '單次觸發',
        primaryMotors: '每 1 mm = 200 pulse',
      },
    ],
  },
  {
    caseId: '參',
    title: '項次 參：寸動單步進給與按住 TC 轉連續進給（JOG+ / JOG-）',
    primaryChecksCount: 4,
    secondaryWeight: 12,
    rows: [
      {
        order: '1',
        operation: '短按 JOG+ 放開',
        steadyOn: 'D124 同步遞增 +5.0 mm',
        flashing: '無',
        timing: '單次定距',
        primaryMotors: '75 rpm 右行 +5.0 mm 後停止',
      },
      {
        order: '2',
        operation: '長按 JOG+ / JOG- 超過 TC (4.0s) 後放開',
        steadyOn: 'D124 持續追蹤目前位置',
        flashing: '無',
        timing: '滿 TC 提速',
        primaryMotors: '120 rpm 連續進給，放開即停',
      },
    ],
  },
  {
    caseId: '肆',
    title: '項次 肆：原點復歸（HOME）二段減速與 A 點閃爍',
    primaryChecksCount: 3,
    secondaryWeight: 10,
    rows: [
      {
        order: '1',
        operation: '滑台在原點右側，按 HOME (M103)',
        steadyOn: 'MC1 / RDY 維持 ON',
        flashing: 'A 位置數值 (M190) 1Hz 閃爍',
        timing: '高速 150 rpm',
        primaryMotors: '向左 150 rpm（5000 Hz）尋找 DOG',
      },
      {
        order: '2',
        operation: '觸及 DOG 上緣 → 離開 DOG 下緣',
        steadyOn: '停於 0.0 mm、D124=0.0',
        flashing: '爬行時 A 續閃；完成即停閃',
        timing: '爬行 10 rpm',
        primaryMotors: '10 rpm (333 Hz) 精停原點並清零',
      },
    ],
  },
  {
    caseId: '伍',
    title: '項次 伍：手搖輪 MPG（×1/×10/×100）、SAVE 存點與極限保護',
    primaryChecksCount: 5,
    secondaryWeight: 19,
    otherDefectClause: '§9.2 LSL/LSR Light-ON NC 與 §9.4 X5 保留給 C253',
    rows: [
      {
        order: '1',
        operation: '切換 COS2（×1 / ×10 / ×100）轉動手搖輪 MPG',
        steadyOn: '×1=0.005、×10=0.05、×100=0.5 mm/格',
        flashing: '無',
        timing: '即時追隨',
        primaryMotors: '滑台依 C253 格數 × D500 倍率精準位移',
      },
      {
        order: '2',
        operation: '依序移至 B(140)、C(80)、D(220) 按 SAVE (M104)',
        steadyOn: '依序存入 D121 / D122 / D123',
        flashing: '對應點 (M191–M193) 1Hz 閃 3 秒',
        timing: '3.0s 確認閃爍',
        primaryMotors: '完成 B/C/D 教導記憶',
      },
      {
        order: '3',
        operation: '向右觸 LSR (≥320mm) / 向左觸 LSL (≤-20mm)',
        steadyOn: '彈出 M351 右極限 / M350 左極限（D124 負值）',
        flashing: '警報條跨頁提示',
        timing: '即時保護',
        primaryMotors: '立即禁止同向移動，僅許反向脫離',
      },
    ],
  },
  {
    caseId: '陸',
    title: '項次 陸：單步運轉（B→C 反向→D→A）與陸 12–14 切換 COS1=1',
    primaryChecksCount: 7,
    secondaryWeight: 18,
    rows: [
      {
        order: '1',
        operation: 'COS1=0（單步），第 1 次按 START',
        steadyOn: 'D109=0（單步運轉）；到 B 停 140.0 mm',
        flashing: '移動中 B (M191) 1Hz 閃爍',
        timing: 'SP1 = 60 rpm',
        primaryMotors: 'A(0) → B(140mm) 絕對定位後停待',
      },
      {
        order: '2',
        operation: '第 2～4 次按 START（B→C→D→A）',
        steadyOn: 'C=80.0、D=220.0、A=0.0 mm',
        flashing: '依序閃 C(M192)→D(M193)→A(M190)',
        timing: '100 / 120 / 150→10',
        primaryMotors: 'B→C 反向左行、C→D 右行、D→A 復歸',
      },
      {
        order: '3',
        operation: '陸 12–14：往 B 途中切 COS1=1，到 B 後按 START',
        steadyOn: '抵達 B 後 D109 改為 1（連續）；非原點 START 無效',
        flashing: '途中不切換模式',
        timing: '到點鎖定切換',
        primaryMotors: '非原點不可啟動連續，須先按 HOME',
      },
    ],
  },
  {
    caseId: '柒',
    title: '項次 柒：連續運轉自動循環（T1/T2/T3/T0）與 STOP 完循環停機',
    primaryChecksCount: 4,
    secondaryWeight: 16,
    rows: [
      {
        order: '1',
        operation: 'COS1=1（連續）在原點按 START',
        steadyOn: 'D109=1（連續運轉），依 T1/T2/T3/T0 停留',
        flashing: '移動途中對應點位 1Hz 閃爍',
        timing: '自動無限循環',
        primaryMotors: 'A→B(T1)→C(T2)→D(T3)→A(T0)→下一輪',
      },
      {
        order: '2',
        operation: '循環途中按 STOP (M102)',
        steadyOn: '無急停警報，續跑完本輪',
        flashing: '回原點中 A (M190) 閃爍',
        timing: '完循環回原點停',
        primaryMotors: '不中途急停，回 0.0mm 後停機',
      },
    ],
  },
  {
    caseId: '捌',
    title: '項次 捌：連續運轉途中切換 COS1 至 0（完循環轉單步）',
    primaryChecksCount: 2,
    secondaryWeight: 10,
    rows: [
      {
        order: '1',
        operation: '連續運轉 C→D 途中切 COS1=0',
        steadyOn: '途中模式維持 1；回 0.0mm 後轉 0（單步）',
        flashing: '回原點中 A 閃爍，到點停閃',
        timing: '完循環轉模式',
        primaryMotors: '走完 D→A 回原點停機並切換單步模式',
      },
    ],
  },
  {
    caseId: '玖',
    title: '項次 玖：緊急停止（EMS）切斷與解除後 5 秒延遲復歸',
    primaryChecksCount: 4,
    secondaryWeight: 8,
    otherDefectClause: '§9.3 EMS 壓下立即切斷 MC1/SON，解除後重算 5 秒',
    rows: [
      {
        order: '1',
        operation: '運轉中壓下 EMS 蘑菇頭',
        steadyOn: '彈出 M354「緊急停機」，START/STOP 無效',
        flashing: '所有點位立即停閃',
        timing: '即時切斷',
        primaryMotors: 'MC1/SON/RDY 立即 OFF、滑台急停',
      },
      {
        order: '2',
        operation: '旋開解除 EMS（0～5s → 滿 5s 後按 HOME）',
        steadyOn: 'M354 消除；滿 5s 後 MC1/RDY ON',
        flashing: '按 HOME 後 A 1Hz 閃爍',
        timing: '5.0s 安全延遲',
        primaryMotors: '未滿 5s 禁止吸合；滿 5s 可回原點',
      },
    ],
  },
];

export const Q3_RUBRIC_BY_ID: Readonly<Record<string, Q3OfficialRubricItem>> =
  Object.fromEntries(Q3_OFFICIAL_RUBRIC_ITEMS.map((item) => [item.caseId, item]));

export const Q3_TUTORIAL_UNITS: ReadonlyArray<Q3TutorialUnitSpec> = [
  {
    id: 'q3_u1_power_delay',
    unitNumber: 1,
    shortTitle: '送電 5 秒激磁',
    title: '單元一：送電 5 秒延遲激磁與初始狀態',
    subtitle: '對應官方 項次 壹',
    rubricIds: ['壹'],
    steps: [
      {
        id: 'q3_u1_s1',
        title: '觀察送電 5 秒延遲後 MC1 與伺服 RDY 吸合',
        rubricCaseId: '壹',
        rubricStepLabel: '項次 壹 · 步驟 1–2',
        rubricRowIndices: [0, 1],
        getActiveRubricRowIndex: (snap) => (snap.loads.MC1 ? 1 : 0),
        otherDefectWarning: '送電未滿 5 秒前若提前吸合 MC1 或 SON 將直接判定不合格。',
        targetControl: null,
        actionPrompt: '請觀察送電後 5 秒倒數（或按「快轉跳過等待」立即推進 5.2 秒）。',
        observePrompt: '0–5s 期間 MC1/RDY 維持 OFF；滿 5 秒後 MC1 吸合、SDE-010A2 顯示 RDY ON，HMI 右上顯示「定點設定」。',
        autoPauseBeforeAction: false,
        autoDemoActions: [],
        fastForwardMs: 5200,
        isCompleted: (snap, mem) =>
          snap.loads.MC1 && snap.slide.servoReady && (mem?.D[109] ?? -1) === 2,
        factoryWhy: {
          headline: '為什麼伺服系統送電與解除急停都要等 5 秒？',
          reason:
            '伺服驅動器內部直流匯流排電容充電與主迴路開關自檢需要數秒穩定時間，延遲 5 秒再給 MC1 與 SON 激磁，可避免衝擊電流與未就緒誤報警。',
        },
      },
    ],
  },
  {
    id: 'q3_u2_jog_params',
    unitNumber: 2,
    shortTitle: '寸動換算',
    title: '單元二：寸動設定畫面參數換算與移動量循環',
    subtitle: '對應官方 項次 貳',
    rubricIds: ['貳'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 5200 },
      { action: 'SET_SWITCH', target: 'HMI_PAGE', value: 'jog_setup', advanceMs: 60 },
    ],
    steps: [
      {
        id: 'q3_u2_s1',
        title: '輸入監評第 2 組速度參數（75 / 120 rpm、TC 4.0s）',
        rubricCaseId: '貳',
        rubricStepLabel: '項次 貳 · 步驟 1',
        rubricRowIndices: [0],
        targetControl: 'HMI_JOG_PARAMS',
        highlightHint: '點 HMI 上方「套用監評第 2 組參數」或直接點數字輸入',
        actionPrompt: '在 HMI「寸動設定畫面」輸入 D100=75 rpm、D102=120 rpm、TC=4.0 s。',
        observePrompt: '觀察右側 DD104 自動算出 2.500 kHz（2500 Hz）、DD106 算出 4.000 kHz（4000 Hz）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_REGISTER', target: 'D100', value: 75 },
          { action: 'SET_REGISTER', target: 'D102', value: 120 },
          { action: 'SET_REGISTER', target: 'D108', value: 40, advanceMs: 200 },
        ],
        isActionTriggered: (action, target) =>
          action === 'SET_REGISTER' && (target === 'D100' || target === 'D102' || target === 'D108'),
        isCompleted: (_snap, mem) =>
          readSigned32(mem, 104) === 2500 &&
          readSigned32(mem, 106) === 4000 &&
          (mem?.D[108] ?? 0) === 40,
        factoryWhy: {
          headline: '為什麼 75 rpm 會剛好等於 2.500 kHz？',
          reason:
            '士林伺服設定 PA44/PA45 電子齒輪比使每轉需要 2000 脈波，故 75 轉/分 × 2000 ÷ 60 秒 = 2500 Hz（2.500 kHz）；階梯圖須用 32 位元 DDIV 防止整數溢位。',
        },
      },
      {
        id: 'q3_u2_s2',
        title: '按「移動量」鍵（M100）循環切換寸動距離',
        rubricCaseId: '貳',
        rubricStepLabel: '項次 貳 · 步驟 2',
        rubricRowIndices: [1],
        targetControl: 'HMI_MOVE_STEP',
        highlightHint: '點擊 HMI 畫面上的藍色「移動量」按鈕',
        actionPrompt: '點擊 HMI「移動量」按鈕，將 D110 由 5 mm 切換為 10 mm。',
        observePrompt: '每次按壓依序在 5 → 10 → 20 → 5 mm 之間循環切換。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'MOVE_STEP', advanceMs: 100 },
          { action: 'RELEASE', target: 'MOVE_STEP', advanceMs: 160 },
        ],
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'MOVE_STEP',
        isCompleted: (_snap, mem) => (mem?.D[110] ?? 0) === 10,
        factoryWhy: {
          headline: '移動量為何採用 5 / 10 / 20 mm 固定三段？',
          reason:
            '現場對刀或粗調機台時，單鍵循環三段定距可避免誤輸入超大距離撞機，並直接乘以 200 pulse/mm 驅動相對定位 DDRVI。',
        },
      },
    ],
  },
  {
    id: 'q3_u3_jog_feed',
    unitNumber: 3,
    shortTitle: '寸動與連續 JOG',
    title: '單元三：寸動單步與按住 TC 轉連續進給（JOG+）',
    subtitle: '對應官方 項次 參',
    rubricIds: ['參'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 5200 },
      { action: 'SET_REGISTER', target: 'D100', value: 75 },
      { action: 'SET_REGISTER', target: 'D102', value: 120 },
      { action: 'SET_REGISTER', target: 'D108', value: 40 },
      { action: 'SET_SWITCH', target: 'HMI_PAGE', value: 'pos_setup', advanceMs: 100 },
    ],
    steps: [
      {
        id: 'q3_u3_s1',
        title: '短按 JOG+ 執行單步 +5.0 mm 進給',
        rubricCaseId: '參',
        rubricStepLabel: '項次 參 · 步驟 1',
        rubricRowIndices: [0],
        targetControl: 'HMI_JOG_PLUS',
        highlightHint: '在「位置設定畫面」短按一下 JOG+ 按鈕',
        actionPrompt: '短按一下 HMI 的「JOG+」按鈕（由初始 50.0 mm 進給至 55.0 mm）。',
        observePrompt: '滑台以 75 rpm 精準右移 +5.0 mm 後停在 55.0 mm，上方目前位置 D124 同步更新。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'JOG+', advanceMs: 100 },
          { action: 'RELEASE', target: 'JOG+', advanceMs: 700 },
        ],
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'JOG+',
        isCompleted: (snap) => snap.slide.positionMm >= 54.4 && snap.slide.direction === 'STOP',
        factoryWhy: {
          headline: '短按 JOG+ 怎麼做到不需一直按著也能走完 5 mm？',
          reason:
            '短按上升緣觸發相對定位 DDRVI（+1000 脈波），因此放開後仍會精準走完指定距離；若按住超過 TC=4.0s 才轉入高速連續進給。',
        },
      },
      {
        id: 'q3_u3_s2',
        title: '長按 JOG+ 超過 TC (4.0s) 進入 120 rpm 連續右行',
        rubricCaseId: '參',
        rubricStepLabel: '項次 參 · 步驟 2',
        rubricRowIndices: [1],
        targetControl: 'HMI_JOG_PLUS',
        highlightHint: '按住 JOG+ 不放超過 4 秒，或點「自動示範」觀看',
        actionPrompt: '按住 HMI「JOG+」不放超過 4.0 秒觀察加速至 120 rpm，移過 68 mm 後放開。',
        observePrompt: '計時滿 TC=4.0s 後切換 120 rpm (4000 Hz) 連續右移，一放開滑台立即停止。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'JOG+', advanceMs: 4800 },
          { action: 'RELEASE', target: 'JOG+', advanceMs: 200 },
        ],
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'JOG+',
        isCompleted: (snap) => snap.slide.positionMm >= 68,
        factoryWhy: {
          headline: '工業機台為什麼把寸動與連續共用同一顆 JOG 鍵？',
          reason:
            '操作員微調時短按走小步、要大距離移車時長按超過 TC 即自動換檔加速，既省面板按鈕又避免手滑瞬間爆衝。',
        },
      },
    ],
  },
  {
    id: 'q3_u4_home_dzrn',
    unitNumber: 4,
    shortTitle: '原點復歸 HOME',
    title: '單元四：原點復歸（DZRN）二段減速與 A 點閃爍',
    subtitle: '對應官方 項次 肆',
    rubricIds: ['肆'],
    setupActions: [
      { action: 'SET_SLIDE_POS', target: 'SLIDE', value: 80 },
      { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 5200 },
      { action: 'SET_SWITCH', target: 'HMI_PAGE', value: 'pos_setup', advanceMs: 100 },
    ],
    steps: [
      {
        id: 'q3_u4_s1',
        title: '按 HOME 執行 150→10 rpm 二段減速原點復歸',
        rubricCaseId: '肆',
        rubricStepLabel: '項次 肆 · 步驟 1–2',
        rubricRowIndices: [0, 1],
        getActiveRubricRowIndex: (snap) =>
          snap.slide.positionMm > 5 ? 0 : 1,
        targetControl: 'HMI_HOME',
        highlightHint: '點擊 HMI 藍色「HOME」按鈕',
        actionPrompt: '滑台目前位於 +80.0 mm，請點擊 HMI「HOME」啟動原點復歸。',
        observePrompt: '觀察滑台先以 150 rpm 快速左行、碰 DOG 亮橘燈後降速 10 rpm 爬行，離開 DOG 下緣精停 0.0 mm；全程 A 點數值 1Hz 閃爍。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'HOME', advanceMs: 100 },
          { action: 'RELEASE', target: 'HOME', advanceMs: 5200 },
        ],
        fastForwardMs: 5200,
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'HOME',
        isCompleted: (snap, mem) =>
          Math.abs(snap.slide.positionMm) <= 0.6 &&
          snap.slide.direction === 'STOP' &&
          Math.abs(mem?.D[124] ?? 999) <= 2,
        factoryWhy: {
          headline: '原點復歸為何一定要「高速找 DOG → 低速爬出下緣」？',
          reason:
            '高速直接急停會有慣性過衝誤差；先 150 rpm 快速接近再以 10 rpm 慢速離開光電下緣並將 D8350 歸零，可將重複定位精度壓在 0.01 mm 內。',
        },
      },
    ],
  },
  {
    id: 'q3_u5_mpg_save_limit',
    unitNumber: 5,
    shortTitle: '手搖輪與極限',
    title: '單元五：手搖輪 MPG 倍率教導、SAVE 存點與極限保護',
    subtitle: '對應官方 項次 伍 ＋ §9.2',
    rubricIds: ['伍'],
    setupActions: [
      { action: 'SET_SLIDE_POS', target: 'SLIDE', value: 30 },
      { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 5200 },
      { action: 'SET_SWITCH', target: 'HMI_PAGE', value: 'pos_setup', advanceMs: 60 },
      { action: 'PRESS', target: 'HOME', advanceMs: 80 },
      { action: 'RELEASE', target: 'HOME', advanceMs: 4500 },
    ],
    steps: [
      {
        id: 'q3_u5_s1',
        title: '切 COS2 至 ×100 並轉動手搖輪移至 B 點 (140.0 mm)',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍 · 步驟 1',
        rubricRowIndices: [0],
        targetControl: 'MPG',
        highlightHint: '先將 COS2 切至「2 ×100」，再轉動手搖輪或點 +20 格按鈕',
        actionPrompt: '切換 COS2 至「2 ×100」（0.5 mm/格），向右轉動手搖輪 MPG 移至 140.0 mm 附近。',
        observePrompt: 'C253 高速計數器即時擷取 A/B 相格數並乘上 D500=100 脈波/格，驅動滑台同步跟隨。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'COS2', value: '2', advanceMs: 100 },
          { action: 'MPG_TURN', target: 'MPG', value: 280, advanceMs: 900 },
        ],
        isActionTriggered: (action, target) =>
          action === 'MPG_TURN' || (action === 'SET_SWITCH' && target === 'COS2'),
        isCompleted: (snap) => snap.slide.positionMm >= 130,
        factoryWhy: {
          headline: '為何手搖輪必須接在固定 X3/X4 且 X5 必須空置？',
          reason:
            '三菱 FX3U 硬體高速計數器 C253 預設硬體綁定 X3(A 相)、X4(B 相) 與 X5(外部復位)；若誤將其他開關接到 X5 會導致手搖輪計數歸零失靈。',
        },
      },
      {
        id: 'q3_u5_s2',
        title: '按 SAVE 存入 B 點並觸發右極限 LSR 保護警報',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍 · 步驟 2–3',
        rubricRowIndices: [1, 2],
        otherDefectWarning: '§9.2 LSL/LSR 須採 Light-ON NC，斷線或遮光均須立即停機並彈 M350/M351。',
        targetControl: 'HMI_SAVE',
        highlightHint: '點擊 HMI「SAVE」存入 B 點，再向右轉動手搖輪觸發 LSR (320mm)',
        actionPrompt: '點擊「SAVE」將目前位置存入 B (D121)，再持續右轉手搖輪至 +320 mm 觸發右極限。',
        observePrompt: '按 SAVE 後 B 點數值 1Hz 閃爍 3 秒；觸及 +320 mm 後滑台立即停止右行，HMI 跨頁彈出「行程超出右極限」紅條（且不擋 JOG- 按鈕方便反向脫離）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'SAVE', advanceMs: 100 },
          { action: 'RELEASE', target: 'SAVE', advanceMs: 400 },
          { action: 'MPG_TURN', target: 'MPG', value: 420, advanceMs: 1200 },
        ],
        isActionTriggered: (action, target) =>
          (action === 'PRESS' && target === 'SAVE') || action === 'MPG_TURN',
        isCompleted: (snap, mem) =>
          (mem?.D[121] ?? 0) >= 1300 && snap.slide.lsrActive && Boolean(mem?.M[351]),
        factoryWhy: {
          headline: '為何極限警報彈窗絕不可擋住 JOG+ / JOG- 按鈕？',
          reason:
            '現場觸及軟硬極限後，操作員必須立刻用反向點動（JOG- 或手搖輪反轉）脫離極限區，介面設計須保證警報醒目同時不阻礙脫離操作。',
        },
      },
    ],
  },
  {
    id: 'q3_u6_single_step',
    unitNumber: 6,
    shortTitle: '單步正反定位',
    title: '單元六：單步運轉（A→B→C 反向定位）',
    subtitle: '對應官方 項次 陸',
    rubricIds: ['陸'],
    setupActions: [
      { action: 'SET_SLIDE_POS', target: 'SLIDE', value: 30 },
      { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 5200 },
      { action: 'SET_REGISTER', target: 'D121', value: 1400 },
      { action: 'SET_REGISTER', target: 'D122', value: 800 },
      { action: 'SET_REGISTER', target: 'D123', value: 2200 },
      { action: 'SET_REGISTER', target: 'D141', value: 60 },
      { action: 'SET_REGISTER', target: 'D142', value: 100 },
      { action: 'SET_REGISTER', target: 'D143', value: 120 },
      { action: 'SET_SWITCH', target: 'HMI_PAGE', value: 'pos_setup', advanceMs: 60 },
      { action: 'PRESS', target: 'HOME', advanceMs: 80 },
      { action: 'RELEASE', target: 'HOME', advanceMs: 4500 },
    ],
    steps: [
      {
        id: 'q3_u6_s1',
        title: '切 COS1 至「0 單步運轉」並按 START 前往 B (140 mm)',
        rubricCaseId: '陸',
        rubricStepLabel: '項次 陸 · 步驟 1',
        rubricRowIndices: [0],
        targetControl: 'COS1',
        highlightHint: '先將 COS1 切至中央「0 單步運轉」，再按 HMI「START」',
        actionPrompt: '將面板 COS1 切至中央「0 單步運轉」並按 START（移動 140 mm 需約 14 秒，可用快轉）。',
        observePrompt: '滑台以 SP1=60 rpm 右行至 B=140.0 mm 精準停住，移動中 B 點 (M191) 1Hz 閃爍。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'COS1', value: '0', advanceMs: 120 },
          { action: 'PRESS', target: 'START', advanceMs: 100 },
          { action: 'RELEASE', target: 'START', advanceMs: 14600 },
        ],
        fastForwardMs: 14600,
        isActionTriggered: (action, target) =>
          (action === 'SET_SWITCH' && target === 'COS1') ||
          (action === 'PRESS' && target === 'START'),
        isCompleted: (snap) =>
          Math.abs(snap.slide.positionMm - 140) <= 0.8 && snap.slide.direction === 'STOP',
        factoryWhy: {
          headline: '為何單步運轉每按一次 START 只走一段就停住？',
          reason:
            '新教導的點位首次試車時，工程師需逐點確認治具與機台有無干涉，單步驗證安全後才切換為連續全自動生產。',
        },
      },
      {
        id: 'q3_u6_s2',
        title: '再按一次 START 觀察 B(140) → C(80 mm) 反向絕對定位',
        rubricCaseId: '陸',
        rubricStepLabel: '項次 陸 · 步驟 2',
        rubricRowIndices: [1],
        targetControl: 'HMI_START',
        highlightHint: '再次點擊 HMI「START」',
        actionPrompt: '再點一次 HMI「START」，觀察滑台自動反轉左行至 C=80.0 mm。',
        observePrompt: '因 C(80mm) < B(140mm)，DDRVA 自動切反向以 SP2=100 rpm 左移至 80.0 mm，途中 C 點 (M192) 閃爍。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'START', advanceMs: 100 },
          { action: 'RELEASE', target: 'START', advanceMs: 4200 },
        ],
        fastForwardMs: 4200,
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'START',
        isCompleted: (snap) =>
          Math.abs(snap.slide.positionMm - 80) <= 0.8 && snap.slide.direction === 'STOP',
        factoryWhy: {
          headline: '為什麼第三題必須用絕對定位 DDRVA 而不是相對 DDRVI？',
          reason:
            '監評第 2、3 組參數刻意安排折返行程（如 140→80→220 mm），DDRVA 直接比對目標絕對座標與 D8350 自動決定正反方向，且不會累積相對誤差。',
        },
      },
    ],
  },
  {
    id: 'q3_u7_auto_ems',
    unitNumber: 7,
    shortTitle: '連續運轉與 EMS',
    title: '單元七：連續自動循環與 EMS 急停 5 秒延遲保護',
    subtitle: '對應官方 項次 柒・捌・玖',
    rubricIds: ['柒', '捌', '玖'],
    setupActions: [
      { action: 'SET_SLIDE_POS', target: 'SLIDE', value: 30 },
      { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 5200 },
      { action: 'SET_REGISTER', target: 'D121', value: 600 },
      { action: 'SET_REGISTER', target: 'D122', value: 300 },
      { action: 'SET_REGISTER', target: 'D123', value: 900 },
      { action: 'SET_REGISTER', target: 'D135', value: 15 },
      { action: 'SET_REGISTER', target: 'D136', value: 15 },
      { action: 'SET_REGISTER', target: 'D137', value: 15 },
      { action: 'SET_REGISTER', target: 'D138', value: 15 },
      { action: 'SET_REGISTER', target: 'D141', value: 120 },
      { action: 'SET_REGISTER', target: 'D142', value: 120 },
      { action: 'SET_REGISTER', target: 'D143', value: 120 },
      { action: 'SET_SWITCH', target: 'HMI_PAGE', value: 'pos_setup', advanceMs: 60 },
      { action: 'PRESS', target: 'HOME', advanceMs: 80 },
      { action: 'RELEASE', target: 'HOME', advanceMs: 4500 },
      { action: 'SET_SWITCH', target: 'COS1', value: '1', advanceMs: 100 },
    ],
    steps: [
      {
        id: 'q3_u7_s1',
        title: '在「1 連續運轉」按 START 啟動自動循環',
        rubricCaseId: '柒',
        rubricStepLabel: '項次 柒 · 步驟 1',
        rubricRowIndices: [0],
        targetControl: 'HMI_START',
        highlightHint: '點擊 HMI 綠色「START」啟動連續循環',
        actionPrompt: 'COS1 已切於「1 連續運轉」，按 START 啟動 A→B→C→D→A 自動循環。',
        observePrompt: '滑台自動前往 B(60mm) 並依設定時間 T1/T2/T3/T0 停留循環；若按 STOP 會跑完本循環回原點才停。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'START', advanceMs: 100 },
          { action: 'RELEASE', target: 'START', advanceMs: 3400 },
        ],
        fastForwardMs: 3400,
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'START',
        isCompleted: (snap) => snap.slide.positionMm >= 58,
        factoryWhy: {
          headline: '連續運轉中按 STOP 與按 EMS 有什麼本質差別？',
          reason:
            'STOP 屬「正常停機」，為避免工件停在加工半途報廢，必須走完本循環回原點停機；EMS 屬「緊急急停」，須無條件瞬間斷電保命。',
        },
      },
      {
        id: 'q3_u7_s2',
        title: '壓下紅色 EMS 急停，再旋開觀察 5 秒延遲復歸',
        rubricCaseId: '玖',
        rubricStepLabel: '項次 玖 · 步驟 1–2',
        rubricRowIndices: [0, 1],
        getActiveRubricRowIndex: (snap) => (snap.controls.emsLatched ? 0 : 1),
        otherDefectWarning: '§9.3 EMS 解除後未滿 5 秒前若提早吸合 MC1 即判定失格。',
        targetControl: 'EMS',
        highlightHint: '先壓下紅色 EMS 蘑菇頭，再點一次解除並等待 5 秒',
        actionPrompt: '壓下紅色 EMS 蘑菇頭確認立即停機與 M354 彈窗，再解除 EMS 並等 5 秒確認重新吸合。',
        observePrompt: '壓下 EMS 瞬間 MC1/RDY 熄滅且彈出「緊急停機」；解除後重新倒數 5 秒才恢復 MC1 與 RDY ON。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'EMS', advanceMs: 400 },
          { action: 'RELEASE', target: 'EMS', advanceMs: 5300 },
        ],
        fastForwardMs: 5300,
        isActionTriggered: (action, target) =>
          (action === 'PRESS' || action === 'RELEASE') && target === 'EMS',
        isCompleted: (snap, mem) =>
          !snap.controls.emsLatched &&
          snap.loads.MC1 &&
          snap.slide.servoReady &&
          !mem?.M[354],
        factoryWhy: {
          headline: '為什麼急停復歸後不直接繼續走完原本行程？',
          reason:
            '急停時人員可能介入機台或移動工件，復歸後禁止自動突衝，必須重等 5 秒激磁並由操作員按 HOME 重新回原點確立基準座標。',
        },
      },
    ],
  },
];
