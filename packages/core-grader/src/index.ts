export { runComplianceChecks } from './compliance.js';
export {
  getQuestionCore,
  listQuestionCoreIds,
  registerQuestionCore,
  type QuestionCoreDefinition,
  type QuestionWiringPowerSpec,
  type QuestionWiringSpec,
} from './question-registry.js';
export {
  HEADLESS_DT_MS,
  runTestbench,
  stepClosedLoop,
  type ClosedLoopTickResult,
} from './runner.js';
export {
  analyzeBooleanSeries,
  evaluateExtendedSignalWindow,
  evaluateSignalWindow,
  type ExtendedSampleTick,
  type SignalCheckContext,
  type SignalMetrics,
} from './signal-analyzer.js';
export {
  getQuestionWiringPowerSpec,
  validateWiringStage,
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
  RegisterExpectation,
  SlideExpectation,
  TestStepExpect,
  TestbenchCase,
  TestbenchStep,
  TestbenchSuite,
} from './types.js';
