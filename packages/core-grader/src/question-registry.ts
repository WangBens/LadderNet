import { Q1PlantModel, Q2PlantModel, type PlantModel } from '@laddernet/core-plant';

/**
 * 題目級配線電源規範（跨 01300 第 1～6 題共用）：
 * - 明確規範是否使用外掛直流電源供應器（PSU）、是否允許 PLC 內部 DC 24V、是否須檢核 SR / HMI DC 24V 極性；
 * - 明確定義每個輸出負載的額定電源域（AC 220V 黃線 或 DC 24V 藍線）。
 */
export interface QuestionWiringPowerSpec {
  questionId: string;
  requiresExternalPsu: boolean;
  allowPlcInternalDc24v: boolean;
  requiresSrDcPower: boolean;
  requiresHmiDcPower?: boolean;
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
 * Phase 3.5：純核心多題插件規格（無 DOM / 無前端依賴）：
 * 未來新增第 2～6 題只需呼叫 registerQuestionCore() 註冊，
 * wiring-validator 與 Headless runner 無須再寫 if (questionId === 'q1')。
 */
export interface QuestionCoreDefinition {
  questionId: string;
  code: string;
  title: string;
  wiringSpec: QuestionWiringSpec;
  createPlant: () => PlantModel;
}

const Q1_WIRING_SPEC: QuestionWiringSpec = {
  powerSpec: {
    questionId: 'q1',
    requiresExternalPsu: true,
    allowPlcInternalDc24v: true,
    requiresSrDcPower: true,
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
  wiringSpec: Q2_WIRING_SPEC,
  createPlant: () => new Q2PlantModel(),
};

const coreRegistry = new Map<string, QuestionCoreDefinition>([
  [Q1_CORE_DEFINITION.questionId, Q1_CORE_DEFINITION],
  [Q2_CORE_DEFINITION.questionId, Q2_CORE_DEFINITION],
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
