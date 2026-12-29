import type { IoMappingReport, Netlist } from '@laddernet/core-wiring';
import {
  validateRelayPlcWiringStage,
  type QuestionWiringPowerSpec,
  type QuestionWiringSpec,
  type WiringStageValidationResult,
} from './shared.js';

export const Q1_WIRING_NORMAL_INPUTS: Record<string, boolean> = {
  NFB: true,
  CB1: false,
  CB2: true,
  PB1: false,
  PB2: false,
  PB6: false,
  EMO: false,
  EMS: false,
  COS: false,
  TH1: false,
  TH2: false,
  TH3: false,
  SR: true,
  MC1: false,
  MC2: false,
  MC3: false,
};

export const Q1_WIRING_ACTUATED_INPUTS: Record<string, boolean> = {
  ...Q1_WIRING_NORMAL_INPUTS,
  PB1: true,
  PB2: true,
  COS: true,
  TH1: true,
  TH2: true,
  TH3: true,
  SR: true,
  MC1: true,
  MC2: true,
  MC3: true,
};

/**
 * 01300 第一題「自動啟閉控制」第 1 關外部接線 10 大項審核器（FX3G/3U MR + XPS-AF）。
 */
export function validateQ1WiringStage(
  netlist: Netlist,
  ioMapping: IoMappingReport,
  spec: QuestionWiringSpec,
  powerSpec: QuestionWiringPowerSpec,
  questionId = 'q1',
): WiringStageValidationResult {
  return validateRelayPlcWiringStage({
    questionId,
    netlist,
    ioMapping,
    spec,
    powerSpec,
    normalInputs: Q1_WIRING_NORMAL_INPUTS,
    actuatedInputs: Q1_WIRING_ACTUATED_INPUTS,
  });
}
