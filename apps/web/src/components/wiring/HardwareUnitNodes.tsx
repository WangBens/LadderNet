import { AcSourceNode } from './units/AcSourceNode.js';
import { ElectricalSymbolNode } from './units/ElectricalSymbolNode.js';
import { HmiPowerNode } from './units/HmiPowerNode.js';
import { PlcUnitNode } from './units/PlcUnitNode.js';
import { PsuUnitNode } from './units/PsuUnitNode.js';
import { SafetyRelayNode } from './units/SafetyRelayNode.js';
import { ServoDriveNode } from './units/ServoDriveNode.js';

export {
  AcSourceNode,
  ElectricalSymbolNode,
  HmiPowerNode,
  PlcUnitNode,
  PsuUnitNode,
  SafetyRelayNode,
  ServoDriveNode,
};

export const WIRING_NODE_TYPES = {
  plcUnit: PlcUnitNode,
  acSource: AcSourceNode,
  psuUnit: PsuUnitNode,
  srUnit: SafetyRelayNode,
  hmiUnit: HmiPowerNode,
  servoDrive: ServoDriveNode,
  elecSymbol: ElectricalSymbolNode,
};
