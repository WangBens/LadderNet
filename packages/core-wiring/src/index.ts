export { isValidOctalAddress, normalizeOctalAddress } from './address.js';
export {
  extractIoMapping,
  type ComGroupMappingEntry,
  type ComPowerSource,
  type InputPolarity,
  type IoContactRef,
  type IoInputMappingEntry,
  type IoMappingReport,
  type IoOutputMappingEntry,
} from './io-mapping.js';
export {
  analyzeWireColors,
  createWiringSolver,
  solveWiring,
  type WireColorAnalysisOptions,
  type WiringSolver,
} from './solver.js';
export type {
  CommWiringStatus,
  Netlist,
  PhotoSensorMode,
  PowerDomain,
  ProxSensorChannelStatus,
  ProxSensorPowerState,
  ProxWiringStatus,
  ServoWiringStatus,
  WireColor,
  WiringDiagnostic,
  WiringDiagnosticCode,
  WiringEdge,
  WiringNode,
  WiringNodeType,
  WiringSolveResult,
} from './types.js';
