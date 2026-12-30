import { AcSourceNode } from './units/AcSourceNode.js';
import { ElectricalSymbolNode } from './units/ElectricalSymbolNode.js';
import { HmiPowerNode } from './units/HmiPowerNode.js';
import { LoadCellModuleNode } from './units/LoadCellModuleNode.js';
import { PlcUnitNode } from './units/PlcUnitNode.js';
import { PsuUnitNode } from './units/PsuUnitNode.js';
import { SafetyRelayNode } from './units/SafetyRelayNode.js';
import { ServoDriveNode } from './units/ServoDriveNode.js';
import { ThumbwheelNode } from './units/ThumbwheelNode.js';

export {
  AcSourceNode,
  ElectricalSymbolNode,
  HmiPowerNode,
  LoadCellModuleNode,
  PlcUnitNode,
  PsuUnitNode,
  SafetyRelayNode,
  ServoDriveNode,
  ThumbwheelNode,
};

export const WIRING_NODE_TYPES = {
  plcUnit: PlcUnitNode,
  acSource: AcSourceNode,
  psuUnit: PsuUnitNode,
  srUnit: SafetyRelayNode,
  hmiUnit: HmiPowerNode,
  servoDrive: ServoDriveNode,
  loadCellModule: LoadCellModuleNode,
  thumbwheelModule: ThumbwheelNode,
  elecSymbol: ElectricalSymbolNode,
};
