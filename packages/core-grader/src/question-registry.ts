import {
  Q1PlantModel,
  Q2PlantModel,
  Q3PlantModel,
  Q4PlantModel,
  Q5PlantModel,
  Q6PlantModel,
  type PlantModel,
} from '@laddernet/core-plant';

/**
 * 題目級配線電源規範（跨 01300 第 1～6 題共用）：
 * - 明確規範是否使用外掛直流電源供應器（PSU）、是否允許 PLC 內部 DC 24V、是否須檢核 SR / HMI DC 24V 極性；
 * - 明確定義 PLC 輸出型態（繼電器 RELAY 或電晶體汲極 TRANSISTOR_SINK）與每個輸出負載的額定電源域。
 */
export interface QuestionWiringPowerSpec {
  questionId: string;
  requiresExternalPsu: boolean;
  allowPlcInternalDc24v: boolean;
  requiresSrDcPower: boolean;
  requiresHmiDcPower?: boolean;
  plcOutputType?: 'RELAY' | 'TRANSISTOR_SINK';
  /** 第 6 題選填：場地近接開關型式（PNP→S/S 0V 源型；NPN→S/S +24V 漏型） */
  plcInputType?: 'PNP' | 'NPN';
  requiresServoDrive?: boolean;
  loadPowerDomains: Readonly<Record<string, 'AC' | 'DC'>>;
}

export interface QuestionWiringSpec {
  powerSpec: QuestionWiringPowerSpec;
  requiredInputs: ReadonlyArray<string>;
  requiredLoads: ReadonlyArray<string>;
  motorLoads: ReadonlyArray<string>;
  alarmLoadsKeepAliveOnSrOff: ReadonlyArray<string>;
  plMcPairs: ReadonlyArray<{ lampId: string; contactorId: string }>;
  seriesBreakerLoads?: ReadonlyArray<{ breakerId: string; loadId: string }>;
  emoForbiddenDirectIds: string[];
  failSafeNcComponents: string[];
}

/**
 * Phase 3.5 / 5.1：純核心多題插件規格（無 DOM / 無前端依賴）。
 */
export interface QuestionCoreDefinition {
  questionId: string;
  code: string;
  title: string;
  complianceClauseLabel: string;
  functionalCaseCount: number;
  wiringSpec: QuestionWiringSpec;
  createPlant: () => PlantModel;
}

const Q1_WIRING_SPEC: QuestionWiringSpec = {
  powerSpec: {
    questionId: 'q1',
    requiresExternalPsu: true,
    allowPlcInternalDc24v: true,
    requiresSrDcPower: true,
    plcOutputType: 'RELAY',
    loadPowerDomains: {
      MC1: 'AC',
      MC2: 'AC',
      MC3: 'AC',
      PL1: 'AC',
      PL2: 'AC',
      PL3: 'AC',
      PL4: 'AC',
      PL5: 'AC',
      BZ: 'AC',
    },
  },
  requiredInputs: ['PB1', 'PB2', 'COS', 'TH1', 'TH2', 'TH3', 'SR'],
  requiredLoads: ['MC1', 'MC2', 'MC3', 'PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'BZ'],
  motorLoads: ['MC1', 'MC2', 'MC3'],
  alarmLoadsKeepAliveOnSrOff: ['PL4', 'PL5', 'BZ'],
  plMcPairs: [
    { lampId: 'PL1', contactorId: 'MC1' },
    { lampId: 'PL2', contactorId: 'MC2' },
    { lampId: 'PL3', contactorId: 'MC3' },
  ],
  emoForbiddenDirectIds: ['PB6', 'EMO', 'EMS'],
  failSafeNcComponents: ['TH1', 'TH2', 'TH3'],
};

const Q1_CORE_DEFINITION: QuestionCoreDefinition = {
  questionId: 'q1',
  code: '01300 乙級第一站 · 第一題',
  title: '第一題：自動啟閉控制',
  complianceClauseLabel: '§4 其它規定',
  functionalCaseCount: 11,
  wiringSpec: Q1_WIRING_SPEC,
  createPlant: () => new Q1PlantModel(),
};

const Q2_WIRING_SPEC: QuestionWiringSpec = {
  powerSpec: {
    questionId: 'q2',
    requiresExternalPsu: true,
    allowPlcInternalDc24v: true,
    requiresSrDcPower: false,
    requiresHmiDcPower: true,
    plcOutputType: 'RELAY',
    loadPowerDomains: {
      BZ: 'AC',
      MC1: 'AC',
      MC2: 'AC',
    },
  },
  requiredInputs: ['LS1D', 'LS1U', 'COS2', 'EMS', 'MC1', 'MC2', 'TH1', 'TH2'],
  requiredLoads: ['BZ', 'MC1', 'MC2'],
  motorLoads: ['MC1', 'MC2'],
  alarmLoadsKeepAliveOnSrOff: [],
  plMcPairs: [],
  seriesBreakerLoads: [
    { breakerId: 'CB1', loadId: 'MC1' },
    { breakerId: 'CB2', loadId: 'MC2' },
  ],
  emoForbiddenDirectIds: [],
  failSafeNcComponents: ['TH1', 'TH2', 'EMS'],
};

const Q2_CORE_DEFINITION: QuestionCoreDefinition = {
  questionId: 'q2',
  code: '01300 乙級第一站 · 第二題',
  title: '第二題：兩部抽水機控制（含 HMI）',
  complianceClauseLabel: '§7 其他規定',
  functionalCaseCount: 9,
  wiringSpec: Q2_WIRING_SPEC,
  createPlant: () => new Q2PlantModel(),
};

const Q3_WIRING_SPEC: QuestionWiringSpec = {
  powerSpec: {
    questionId: 'q3',
    requiresExternalPsu: true,
    allowPlcInternalDc24v: true,
    requiresSrDcPower: false,
    requiresHmiDcPower: true,
    plcOutputType: 'TRANSISTOR_SINK',
    requiresServoDrive: true,
    loadPowerDomains: {
      MC1: 'DC',
    },
  },
  requiredInputs: ['COS1_1', 'COS1_2', 'COS2_1', 'COS2_2', 'EMS'],
  requiredLoads: ['MC1'],
  motorLoads: ['MC1'],
  alarmLoadsKeepAliveOnSrOff: [],
  plMcPairs: [],
  emoForbiddenDirectIds: [],
  failSafeNcComponents: ['EMS'],
};

const Q3_CORE_DEFINITION: QuestionCoreDefinition = {
  questionId: 'q3',
  code: '01300 乙級第一站 · 第三題',
  title: '第三題：多段行程教導運轉定位與顯示控制',
  complianceClauseLabel: '§9 其他規定',
  functionalCaseCount: 9,
  wiringSpec: Q3_WIRING_SPEC,
  createPlant: () => new Q3PlantModel(),
};

const Q4_WIRING_SPEC: QuestionWiringSpec = {
  powerSpec: {
    questionId: 'q4',
    requiresExternalPsu: true,
    allowPlcInternalDc24v: true,
    requiresSrDcPower: false,
    requiresHmiDcPower: true,
    plcOutputType: 'RELAY',
    loadPowerDomains: {
      BZ: 'AC',
      PL1: 'AC',
      PL2: 'AC',
      PL3: 'AC',
      MC1: 'AC',
      MC2: 'AC',
    },
  },
  requiredInputs: ['LT1', 'LT2', 'LT3', 'COS4_1', 'COS4_2', 'COS5', 'PB1', 'PB2', 'PB3', 'PB4', 'TH'],
  requiredLoads: ['BZ', 'PL1', 'PL2', 'PL3', 'MC1', 'MC2'],
  motorLoads: ['MC1', 'MC2'],
  alarmLoadsKeepAliveOnSrOff: [],
  plMcPairs: [],
  emoForbiddenDirectIds: [],
  failSafeNcComponents: ['PB4', 'TH'],
};

const Q4_CORE_DEFINITION: QuestionCoreDefinition = {
  questionId: 'q4',
  code: '01300 乙級第一站 · 第四題',
  title: '第四題：粉料秤重控制系統',
  complianceClauseLabel: '§2 其它規定',
  functionalCaseCount: 5,
  wiringSpec: Q4_WIRING_SPEC,
  createPlant: () => new Q4PlantModel(),
};

const Q5_WIRING_SPEC: QuestionWiringSpec = {
  powerSpec: {
    questionId: 'q5',
    requiresExternalPsu: false,
    allowPlcInternalDc24v: true,
    requiresSrDcPower: false,
    requiresHmiDcPower: false,
    plcOutputType: 'RELAY',
    loadPowerDomains: {
      BZ: 'AC',
      PL1: 'AC',
      PL2: 'AC',
      PL3: 'AC',
      PL4: 'AC',
      MC1: 'AC',
      MC2: 'AC',
    },
  },
  requiredInputs: ['COS', 'PB1', 'PB2', 'PB3', 'LS1', 'LS2', 'PH', 'MC1', 'MC2', 'TH'],
  requiredLoads: ['BZ', 'PL1', 'PL2', 'PL3', 'PL4', 'MC1', 'MC2'],
  motorLoads: ['MC1', 'MC2'],
  alarmLoadsKeepAliveOnSrOff: [],
  plMcPairs: [],
  seriesBreakerLoads: [
    { breakerId: 'CB1', loadId: 'MC1' },
    { breakerId: 'CB2', loadId: 'MC2' },
  ],
  emoForbiddenDirectIds: [],
  failSafeNcComponents: ['TH'],
};

const Q5_CORE_DEFINITION: QuestionCoreDefinition = {
  questionId: 'q5',
  code: '01300 乙級第一站 · 第五題',
  title: '第五題：自動門開閉控制',
  complianceClauseLabel: '§6 其它規定',
  functionalCaseCount: 12,
  wiringSpec: Q5_WIRING_SPEC,
  createPlant: () => new Q5PlantModel(),
};

const Q6_WIRING_SPEC: QuestionWiringSpec = {
  powerSpec: {
    questionId: 'q6',
    requiresExternalPsu: false,
    allowPlcInternalDc24v: true,
    requiresSrDcPower: false,
    requiresHmiDcPower: false,
    plcOutputType: 'RELAY',
    loadPowerDomains: {
      BZ: 'AC',
      PL1: 'AC',
      PL2: 'AC',
      PL3: 'AC',
      PL4: 'AC',
      PL5: 'AC',
      PL6: 'AC',
      MC1: 'AC',
      MC2: 'AC',
      SMC_START: 'AC',
      INV_FWD: 'DC',
      INV_SPS: 'DC',
    },
  },
  requiredInputs: [
    'COS_1',
    'COS_2',
    'PB1',
    'PB2',
    'PB3',
    'PB4',
    'PB5',
    'PB6',
    'SMC_OL',
    'INV_OL',
    'PXS1',
    'PXS2',
    'PXS3',
    'PXS4',
    'PXS5',
    'PXS6',
  ],
  requiredLoads: [
    'BZ',
    'PL1',
    'PL2',
    'PL3',
    'PL4',
    'PL5',
    'PL6',
    'MC1',
    'MC2',
    'SMC_START',
    'INV_FWD',
    'INV_SPS',
  ],
  motorLoads: ['MC1', 'MC2'],
  alarmLoadsKeepAliveOnSrOff: [],
  plMcPairs: [],
  emoForbiddenDirectIds: [],
  failSafeNcComponents: ['PB6', 'SMC_OL', 'INV_OL'],
};

const Q6_CORE_DEFINITION: QuestionCoreDefinition = {
  questionId: 'q6',
  code: '01300 乙級第一站 · 第六題',
  title: '第六題：污水池排放控制',
  complianceClauseLabel: '§六 其它規定',
  functionalCaseCount: 7,
  wiringSpec: Q6_WIRING_SPEC,
  createPlant: () => new Q6PlantModel(),
};

const coreRegistry = new Map<string, QuestionCoreDefinition>([
  [Q1_CORE_DEFINITION.questionId, Q1_CORE_DEFINITION],
  [Q2_CORE_DEFINITION.questionId, Q2_CORE_DEFINITION],
  [Q3_CORE_DEFINITION.questionId, Q3_CORE_DEFINITION],
  [Q4_CORE_DEFINITION.questionId, Q4_CORE_DEFINITION],
  [Q5_CORE_DEFINITION.questionId, Q5_CORE_DEFINITION],
  [Q6_CORE_DEFINITION.questionId, Q6_CORE_DEFINITION],
]);

export function registerQuestionCore(def: QuestionCoreDefinition): void {
  coreRegistry.set(def.questionId, def);
}

export function getQuestionCore(questionId = 'q1'): QuestionCoreDefinition {
  const found = coreRegistry.get(questionId);
  if (found !== undefined) {
    return found;
  }
  return Q1_CORE_DEFINITION;
}

export function listQuestionCoreIds(): string[] {
  return Array.from(coreRegistry.keys());
}
