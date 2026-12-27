export { runComplianceChecks } from './compliance.js';
export {
  HEADLESS_DT_MS,
  runTestbench,
  stepClosedLoop,
  type ClosedLoopTickResult,
} from './runner.js';
export {
  analyzeBooleanSeries,
  evaluateSignalWindow,
  type SignalCheckContext,
  type SignalMetrics,
} from './signal-analyzer.js';
export {
  getQuestionWiringPowerSpec,
  validateWiringStage,
  type QuestionWiringPowerSpec,
  type WiringStageCheckItem,
  type WiringStageValidationResult,
} from './wiring-validator.js';
export type {
  CaseGradeResult,
  ComplianceCheckConfig,
  FailureReportItem,
  FlashingExpectation,
  GradeOptions,
  GradeReport,
  TestStepExpect,
  TestbenchCase,
  TestbenchStep,
  TestbenchSuite,
} from './types.js';
