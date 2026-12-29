import type {
  PhysicalActionType,
  PlantModel,
  Q3ControlInputs,
  Q3Cos1Position,
  Q3Cos2Position,
  Q3LoadsState,
  Q3PlantSnapshot,
  SlideDirection,
  VoltmeterSelector,
} from './types.js';

/** 滾珠螺桿物理常數（對齊 108 試題與士林 SDE-010A2：導程 10 mm/rev、電子齒輪比 2000 pulse/rev） */
export const Q3_MM_PER_REV = 10;
export const Q3_PULSES_PER_REV = 2000;
export const Q3_MM_PER_PULSE = Q3_MM_PER_REV / Q3_PULSES_PER_REV; // 0.005 mm/pulse
export const Q3_MIN_POS_MM = -25.0;
export const Q3_MAX_POS_MM = 330.0;
export const Q3_LSL_TRIGGER_MM = -20.0;
export const Q3_LSR_TRIGGER_MM = 320.0;
export const Q3_DOG_MIN_MM = 0.0;
export const Q3_DOG_MAX_MM = 4.0;
export const Q3_INITIAL_POS_MM = 50.0;

export interface ServoMotionBridgeInput {
  opcPowered: boolean;
  sgGrounded: boolean;
  sonEnergized: boolean;
  pulseWired: boolean;
  dirWired: boolean;
  pulsesDelta: number;
  freqHz: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function createInitialControls(): Q3ControlInputs {
  return {
    nfbOn: true,
    vsPosition: 'VRS',
    emsLatched: false,
    cos1Position: '2', // 預設於定點設定（2）
    cos2Position: '0', // 預設手搖輪倍率 ×10（0）
  };
}

/**
 * 01300 第一站第三題「多段行程教導運轉定位與顯示控制」純物理閉迴路機台模型（零 DOM 依賴）：
 * - 滾珠螺桿滑台：10 mm/rev、2000 pulse/rev（0.005 mm/pulse），行程 -25..+330 mm；
 * - 槽型光電感測器：LSL (≤ -20 mm)、DOG (0.0..+4.0 mm)、LSR (≥ +320 mm)；
 * - 士林 SDE-010A2 伺服聯鎖：NFB + MC1 + SG + SON → RDY；僅於 RDY + OPC + PP/NP 正常時將脈波轉為滑台位移；
 * - 實體控制：3 段 COS1 (0單步/1連續/2定點)、3 段 COS2 (1=×1/0=×10/2=×100)、EMS (1b NC)、MPG 手搖輪。
 */
export class Q3PlantModel implements PlantModel<Q3PlantSnapshot> {
  private controls: Q3ControlInputs;
  private loads: Q3LoadsState;
  private positionMm: number;
  private rpm: number;
  private direction: SlideDirection;
  private screwAngleDeg: number;
  private servoReady: boolean;
  private opcPowered: boolean;
  private sgGrounded: boolean;
  private sonEnergized: boolean;
  private pendingMpgTicks: number;

  constructor(initialPosMm = Q3_INITIAL_POS_MM) {
    this.controls = createInitialControls();
    this.loads = { MC1: false };
    this.positionMm = clamp(initialPosMm, Q3_MIN_POS_MM, Q3_MAX_POS_MM);
    this.rpm = 0;
    this.direction = 'STOP';
    this.screwAngleDeg = 0;
    this.servoReady = false;
    this.opcPowered = false;
    this.sgGrounded = false;
    this.sonEnergized = false;
    this.pendingMpgTicks = 0;
  }

  public isMainPowerOn(): boolean {
    return this.controls.nfbOn;
  }

  public reset(): void {
    this.controls = createInitialControls();
    this.loads = { MC1: false };
    this.positionMm = Q3_INITIAL_POS_MM;
    this.rpm = 0;
    this.direction = 'STOP';
    this.screwAngleDeg = 0;
    this.servoReady = false;
    this.opcPowered = false;
    this.sgGrounded = false;
    this.sonEnergized = false;
    this.pendingMpgTicks = 0;
  }

  public applyAction(
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ): void {
    if (action === 'SET_SLIDE_POS' && value !== undefined) {
      const num = typeof value === 'number' ? value : Number(value);
      if (Number.isFinite(num)) {
        this.positionMm = clamp(num, Q3_MIN_POS_MM, Q3_MAX_POS_MM);
      }
      return;
    }

    if (action === 'MPG_TURN' && value !== undefined) {
      const ticks = typeof value === 'number' ? value : Number(value);
      if (Number.isFinite(ticks) && ticks !== 0) {
        this.pendingMpgTicks += Math.trunc(ticks);
      }
      return;
    }

    switch (target) {
      case 'NFB': {
        if (action === 'SET_SWITCH') this.controls.nfbOn = Boolean(value);
        else if (action === 'TRIP') this.controls.nfbOn = false;
        else if (action === 'RESET') this.controls.nfbOn = true;
        return;
      }
      case 'EMS':
      case 'PB6': {
        if (action === 'PRESS' || action === 'TRIP') {
          this.controls.emsLatched = true;
        } else if (action === 'RELEASE' || action === 'RESET') {
          this.controls.emsLatched = false;
        } else if (action === 'SET_SWITCH') {
          this.controls.emsLatched = Boolean(value);
        }
        return;
      }
      case 'COS1': {
        if (
          action === 'SET_SWITCH' &&
          (value === '0' || value === '1' || value === '2' || value === 0 || value === 1 || value === 2)
        ) {
          this.controls.cos1Position = String(value) as Q3Cos1Position;
        }
        return;
      }
      case 'COS2': {
        if (
          action === 'SET_SWITCH' &&
          (value === '0' || value === '1' || value === '2' || value === 0 || value === 1 || value === 2)
        ) {
          this.controls.cos2Position = String(value) as Q3Cos2Position;
        }
        return;
      }
      case 'VS': {
        if (
          action === 'SET_SWITCH' &&
          (value === 'OFF' || value === 'VRS' || value === 'VST' || value === 'VTR')
        ) {
          this.controls.vsPosition = value as VoltmeterSelector;
        }
        return;
      }
      default:
        return;
    }
  }

  /**
   * 取出並清空待饋入 PLC C253 之手搖輪有號格數脈波。
   */
  public consumePendingMpgTicks(): number {
    const ticks = this.pendingMpgTicks;
    this.pendingMpgTicks = 0;
    return ticks;
  }

  /**
   * 供核心接線求解器讀取之外部開關、光電感測器與伺服 RDY 狀態：
   * - COS1_1 (X13)：COS1 === '1'（連續運轉）
   * - COS1_2 (X14)：COS1 === '2'（定點設定）；兩者皆 OFF 為 '0'（單步運轉）
   * - COS2_1 (X15)：COS2 === '1'（×1）；COS2_2 (X16)：COS2 === '2'（×100）；皆 OFF 為 '0'（×10）
   * - DOG (0.0..+4.0 mm)、LSL (≤ -20 mm)、LSR (≥ +320 mm)
   * - EMS (1b NC)、RDY (伺服備妥回授 CN1-45)
   */
  public getPhysicalInputs(): Record<string, boolean> {
    return {
      NFB: this.controls.nfbOn,
      EMS: this.controls.emsLatched,
      COS1_1: this.controls.cos1Position === '1',
      COS1_2: this.controls.cos1Position === '2',
      COS2_1: this.controls.cos2Position === '1',
      COS2_2: this.controls.cos2Position === '2',
      DOG: this.positionMm >= Q3_DOG_MIN_MM && this.positionMm <= Q3_DOG_MAX_MM,
      LSL: this.positionMm <= Q3_LSL_TRIGGER_MM,
      LSR: this.positionMm >= Q3_LSR_TRIGGER_MM,
      RDY: this.servoReady,
      MC1: this.loads.MC1,
    };
  }

  public syncContactorFeedback(
    plantLoads: Record<string, boolean>,
    servoWiring?: { sgGrounded: boolean; sonEnergized: boolean; opcPowered: boolean },
  ): boolean {
    const nextMc1 = this.controls.nfbOn && plantLoads.MC1 === true;
    const nextSg = servoWiring?.sgGrounded ?? this.sgGrounded;
    const nextSon = servoWiring?.sonEnergized ?? this.sonEnergized;
    const nextOpc = servoWiring?.opcPowered ?? this.opcPowered;
    const nextRdy = this.controls.nfbOn && nextMc1 && nextSg && nextSon;

    const changed = nextMc1 !== this.loads.MC1 || nextRdy !== this.servoReady;
    this.loads.MC1 = nextMc1;
    this.sgGrounded = nextSg;
    this.sonEnergized = nextSon;
    this.opcPowered = nextOpc;
    this.servoReady = nextRdy;
    return changed;
  }

  /**
   * 推進滾珠螺桿滑台物理運動（受 NFB、MC1、SG、SON、OPC 與 PP/NP 接線完整性嚴格門控）。
   */
  public stepServoMotion(
    plantLoads: Record<string, boolean>,
    bridge: ServoMotionBridgeInput | null,
    dtMs: number,
  ): void {
    this.syncContactorFeedback(
      plantLoads,
      bridge !== null
        ? {
            sgGrounded: bridge.sgGrounded,
            sonEnergized: bridge.sonEnergized,
            opcPowered: bridge.opcPowered,
          }
        : undefined,
    );

    if (
      !this.servoReady ||
      bridge === null ||
      !bridge.opcPowered ||
      !bridge.pulseWired ||
      !bridge.dirWired ||
      bridge.pulsesDelta === 0 ||
      dtMs <= 0
    ) {
      this.rpm = 0;
      this.direction = 'STOP';
      return;
    }

    const deltaMm = bridge.pulsesDelta * Q3_MM_PER_PULSE;
    const nextPos = clamp(this.positionMm + deltaMm, Q3_MIN_POS_MM, Q3_MAX_POS_MM);
    const actualDeltaMm = nextPos - this.positionMm;
    this.positionMm = nextPos;
    this.screwAngleDeg = (this.screwAngleDeg + (actualDeltaMm / Q3_MM_PER_REV) * 360) % 360;

    if (Math.abs(actualDeltaMm) < 1e-6) {
      this.rpm = 0;
      this.direction = 'STOP';
      return;
    }

    this.direction = actualDeltaMm > 0 ? 'RIGHT' : 'LEFT';
    const effectiveHz =
      bridge.freqHz > 0
        ? bridge.freqHz
        : Math.abs(bridge.pulsesDelta) / (dtMs / 1000);
    this.rpm = (effectiveHz * 60) / Q3_PULSES_PER_REV;
  }

  public stepPhysics(plantLoads: Record<string, boolean>, dtMs: number): void {
    this.stepServoMotion(plantLoads, null, dtMs);
  }

  public getSnapshot(): Q3PlantSnapshot {
    return {
      controls: { ...this.controls },
      loads: { ...this.loads },
      slide: {
        positionMm: this.positionMm,
        rpm: this.rpm,
        direction: this.direction,
        screwAngleDeg: this.screwAngleDeg,
        dogActive: this.positionMm >= Q3_DOG_MIN_MM && this.positionMm <= Q3_DOG_MAX_MM,
        lslActive: this.positionMm <= Q3_LSL_TRIGGER_MM,
        lsrActive: this.positionMm >= Q3_LSR_TRIGGER_MM,
        servoReady: this.servoReady,
        servoMainPower: this.controls.nfbOn && this.loads.MC1,
        opcPowered: this.opcPowered,
      },
      voltageReadoutV:
        this.controls.nfbOn && this.controls.vsPosition !== 'OFF' ? 220 : 0,
    };
  }
}
