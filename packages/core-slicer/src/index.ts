export { computeSliceHash } from './hash.js';
export { detectCrossLayerHints, type HintDetectionInput } from './hints.js';
export { sliceForFailure } from './slicer.js';
export {
  extractTutorActions,
  splitThinkingContent,
  type ExtractTutorActionsOptions,
  type ExtractTutorActionsResult,
  type SplitThinkingResult,
  type TutorAction,
  type TutorActionWhitelist,
} from './tutor-actions.js';
export {
  buildTutorContext,
  computeTutorStateDiff,
  estimateTutorTokens,
  normalizeTutorQuestionKey,
  type AnyTutorPlantSnapshot,
  type TutorContextInput,
  type TutorContextSnapshot,
  type TutorQuestionKey,
  type TutorSnapshotFingerprints,
  type TutorStageKey,
} from './tutor-context.js';
export type {
  CrossLayerHint,
  CrossLayerHintCode,
  DebugSlice,
  SliceInputWiringSummary,
  SliceOptions,
  SliceOutputWiringSummary,
  SlicedRungEntry,
} from './types.js';
