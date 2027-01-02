import type { FailureReportItem, TestbenchSuite } from '@laddernet/core-grader';
import type {
  HmiScreenConfig,
  LadderProgram,
  WatchDeviceSpec,
} from '@laddernet/core-plc';
import type { Netlist, WiringNode } from '@laddernet/core-wiring';
import type {
  OfficialRubricItem,
  RubricCaseId,
  TutorialUnitSpec,
} from '../data/q1ActionGuideData.js';
import type {
  Q2OfficialRubricItem,
  Q2TutorialUnitSpec,
} from '../data/q2ActionGuideData.js';
import type {
  Q3OfficialRubricItem,
  Q3TutorialUnitSpec,
} from '../data/q3ActionGuideData.js';
import type {
  Q4OfficialRubricItem,
  Q4TutorialUnitSpec,
} from '../data/q4ActionGuideData.js';
import type {
  Q5OfficialRubricItem,
  Q5TutorialUnitSpec,
} from '../data/q5ActionGuideData.js';
import type {
  Q6OfficialRubricItem,
  Q6TutorialUnitSpec,
} from '../data/q6ActionGuideData.js';
import type { Q1RagRuleEntry } from '../data/q1KnowledgeBase.js';
import type {
  PlacedComponentState,
  Q1ComponentCatalogItem,
  WiringComponentId,
} from '../store/wiringCatalog.js';

export interface QuestionOtherDefectRule {
  code: string;
  severity: '重大缺點（直接不合格）' | '主要缺點（0 容錯）';
  clause: string;
}

export interface QuestionActionGuideBundle {
  otherDefectRules: ReadonlyArray<QuestionOtherDefectRule>;
  rubricItems: ReadonlyArray<
    | OfficialRubricItem
    | Q2OfficialRubricItem
    | Q3OfficialRubricItem
    | Q4OfficialRubricItem
    | Q5OfficialRubricItem
    | Q6OfficialRubricItem
  >;
  rubricById: Readonly<
    Record<
      string,
      | OfficialRubricItem
      | Q2OfficialRubricItem
      | Q3OfficialRubricItem
      | Q4OfficialRubricItem
      | Q5OfficialRubricItem
      | Q6OfficialRubricItem
    >
  >;
  tutorialUnits: ReadonlyArray<
    | TutorialUnitSpec
    | Q2TutorialUnitSpec
    | Q3TutorialUnitSpec
    | Q4TutorialUnitSpec
    | Q5TutorialUnitSpec
    | Q6TutorialUnitSpec
  >;
}

export interface QuestionWiringCatalogBundle {
  items: ReadonlyArray<Q1ComponentCatalogItem>;
  byId: Readonly<Record<string, Q1ComponentCatalogItem>>;
  createBaseNodes: () => WiringNode[];
  createDefaultPlacedComponents: () => PlacedComponentState[];
  createNodesForComponent: (
    id: WiringComponentId,
    contactTypeOverride?: 'NO' | 'NC',
    sensorPolarity?: 'PNP' | 'NPN',
  ) => WiringNode[];
}

/**
 * Phase 4.2：跨題泛化前端插件規格介面（QuestionUiDefinition）：
 * 同時驅動第 1 題（4 關卡、含安全電驛）與第 2 題（5 關卡、含 7 吋 HMI 視覺設計器與水塔雙泵操作台）。
 */
export interface QuestionUiDefinition {
  questionId: string;
  code: string;
  shortTitle: string;
  title: string;
  /** PLC 主體標題橫幅（如 FX 3G/3U MR PLC -- 第一題 / FX3U-32MT 電晶體型 -- 第三題） */
  plcBannerLabel: string;
  /** PLC 硬體機型：繼電器輸出型（FX3U_MR，Q1/Q2）、電晶體汲極型（FX3U_32MT，Q3）、繼電器混壓通訊型（FX3U_32MR_COMM，Q4）或純交流繼電器型（FX3U_32MR，Q5） */
  plcModel?: 'FX3U_MR' | 'FX3U_32MT' | 'FX3U_32MR_COMM' | 'FX3U_32MR';
  /** 關卡 1 接線盤是否顯示外掛直流電源供應器 DC 24V POWER（預設 true；第 5 題直接用 PLC 內建 24V 設 false） */
  hasExternalPsu?: boolean;
  /** 本題是否含安全電驛模組 XPS-AF（第 1 題為 true，其餘為 false） */
  hasSafetyRelay: boolean;
  /** 本題是否含獨立「繪製 7 吋 HMI」關卡（僅第 2 題為 true，啟用 5 階段流程；第 3、4 題為 false） */
  hasHmi: boolean;
  /** 關卡 1 接線盤是否顯示 7 吋 HMI DC 24V 電源座（第 2、3、4 題為 true） */
  hasHmiPowerUnit?: boolean;
  /** 關卡 1 接線盤是否顯示士林 SDE-010A2 伺服驅動器 CN1 端子組（第 3 題為 true） */
  hasServoDrive?: boolean;
  /** 關卡 1 接線盤是否顯示永宏 FBs-1HLC5 秤重模組（第 4 題為 true） */
  hasLoadCellModule?: boolean;
  /** 關卡 1 接線盤是否顯示 4 位 BCD 指撥開關模組 DSW（第 4 題為 true） */
  hasThumbwheelModule?: boolean;
  /** 關卡 1 接線盤是否顯示緩啟動器 SMC 常駐主體（第 6 題為 true） */
  hasSmcStarter?: boolean;
  /** 關卡 1 接線盤是否顯示變頻器 INV 常駐主體（第 6 題為 true） */
  hasInverter?: boolean;
  /** 關卡 1 工具列是否顯示使用者可選 PNP/NPN PLC 輸入型式切換器（第 6 題為 true） */
  supportsPlcInputTypeSwitch?: boolean;
  /** FX3U_32MR 機型中須呈現 DC 藍端標記之 COM 群組（第 6 題為 ['COM4']） */
  dcComGroups?: ReadonlyArray<string>;
  /** 依 PNP/NPN 極性分別提供之黃金示範網表（第 6 題雙極性對稱） */
  goldenNetlistByPolarity?: Readonly<Record<'PNP' | 'NPN', Netlist>>;
  /** 內建官方固定 7 吋 HMI 畫面組態（用於 hasHmi: false 但機台含內建 HMI 之題目，如第 3 題） */
  builtinHmi?: HmiScreenConfig;
  /** 第 1 關外部接線審核總項數（Q1=10, Q2=9） */
  stageWiringCheckCount: number;
  /** 官方其他規定條文章節名稱（Q1: §4 其它規定、Q2: §7 其他規定、Q3: §9 其他規定） */
  complianceClauseLabel: string;
  /** 官方功能評審大項計數文案（Q1: 11 大項、Q2: 9 大項、Q3: 9 大項） */
  functionalCaseCountLabel: string;
  /** 階梯圖工具列是否提供傳統型示範程式（Q1 有傳統＋步進；Q2 採課本步進 STL＋CMP） */
  hasTraditionalDemo: boolean;
  goldenNetlist: Netlist;
  goldenHmi?: HmiScreenConfig;
  goldenLadder: LadderProgram;
  goldenLadderStl: LadderProgram;
  testbenchSuite: TestbenchSuite;
  /** 關卡 0 動作導覽預設動態軟元件監看清單 */
  watchDevices: ReadonlyArray<WatchDeviceSpec>;
  actionGuide: QuestionActionGuideBundle;
  wiringCatalog: QuestionWiringCatalogBundle;
  lookupRagRule: (failure: FailureReportItem) => Q1RagRuleEntry;
}

export type { RubricCaseId };
