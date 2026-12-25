export type SelectorPosition = '1' | '2';

export type VoltmeterSelector = 'OFF' | 'VRS' | 'VST' | 'VTR';

export type PhysicalActionType =
  | 'PRESS'
  | 'RELEASE'
  | 'SET_SWITCH'
  | 'TRIP'
  | 'RESET';

export interface SafetyRelayState {
  nfbOn: boolean;
  ch1Closed: boolean;
  ch2Closed: boolean;
  safeReady: boolean;
  faultLatched: boolean;
}

export interface MotorState {
  id: 'M1' | 'M2' | 'M3';
  contactorId: 'MC1' | 'MC2' | 'MC3';
  running: boolean;
  angleDeg: number;
  travelDurationMs: number;
  beltOffset: number;
}

export interface ConveyorItem {
  id: number;
  segment: 1 | 2 | 3;
  progress: number; // 0..100
}

export interface Q1ControlInputs {
  nfbOn: boolean;
  cb1On: boolean;
  cb2On: boolean;
  pb1Pressed: boolean;
  pb2Pressed: boolean;
  emoLatched: boolean;
  cosPosition: SelectorPosition;
  vsPosition: VoltmeterSelector;
  th1Tripped: boolean;
  th2Tripped: boolean;
  th3Tripped: boolean;
}

export interface Q1LoadsState {
  MC1: boolean;
  MC2: boolean;
  MC3: boolean;
  PL1: boolean;
  PL2: boolean;
  PL3: boolean;
  PL4: boolean;
  PL5: boolean;
  BZ: boolean;
}

export interface Q1PlantSnapshot {
  controls: Q1ControlInputs;
  safetyRelay: SafetyRelayState;
  motors: Record<'M1' | 'M2' | 'M3', MotorState>;
  loads: Q1LoadsState;
  items: ConveyorItem[];
  voltageReadoutV: number;
}
