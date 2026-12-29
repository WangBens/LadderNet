import type { IoMappingReport, Netlist } from '@laddernet/core-wiring';
import {
  validateRelayPlcWiringStage,
  type QuestionWiringPowerSpec,
  type QuestionWiringSpec,
  type WiringStageValidationResult,
} from './shared.js';

export const Q2_WIRING_NORMAL_INPUTS: Record<string, boolean> = {
  NFB: true,
  CB1: false,
  CB2: false,
  LS1D: false,
  LS1U: false,
  COS2: true,
  EMS: false,
  TH1: false,
  TH2: false,
  MC1: false,
  MC2: false,
};

export const Q2_WIRING_ACTUATED_INPUTS: Record<string, boolean> = {
  ...Q2_WIRING_NORMAL_INPUTS,
  LS1D: true,
  LS1U: true,
  COS2: false,
  EMS: true,
  TH1: true,
  TH2: true,
  MC1: true,
  MC2: true,
};

/**
 * 01300 第二題「兩部抽水機控制（含 HMI）」第 1 關外部接線 9 大項審核器（FX3G/3U MR + HMI 電源 + CB1/CB2）。
 */
export function validateQ2WiringStage(
  netlist: Netlist,
  ioMapping: IoMappingReport,
  spec: QuestionWiringSpec,
  powerSpec: QuestionWiringPowerSpec,
  questionId = 'q2',
): WiringStageValidationResult {
  return validateRelayPlcWiringStage({
    questionId,
    netlist,
    ioMapping,
    spec,
    powerSpec,
    normalInputs: Q2_WIRING_NORMAL_INPUTS,
    actuatedInputs: Q2_WIRING_ACTUATED_INPUTS,
  });
}
