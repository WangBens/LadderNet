export { isValidOctalAddress, normalizeOctalAddress } from './address.js';
export {
  extractIoMapping,
  type ComGroupMappingEntry,
  type InputPolarity,
  type IoContactRef,
  type IoInputMappingEntry,
  type IoMappingReport,
  type IoOutputMappingEntry,
} from './io-mapping.js';
export { createWiringSolver, solveWiring, type WiringSolver } from './solver.js';
export type {
  Netlist,
  WiringDiagnostic,
  WiringDiagnosticCode,
  WiringEdge,
  WiringNode,
  WiringNodeType,
  WiringSolveResult,
} from './types.js';
