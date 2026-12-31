import type {
  AmmeterSelector,
  PhysicalActionType,
  PlantModel,
  Q5ControlInputs,
  Q5DoorState,
  Q5LoadsState,
  Q5PlantSnapshot,
  SelectorPosition,
  VoltmeterSelector,
} from './types.js';

/** 自動門移動速率（%/秒）：0 → 100% 全開約 4.0 秒、100 → 0% 全閉約 4.0 秒 */
export const Q5_DOOR_SPEED_PCT_PER_SEC = 25;
/** 3HP 220V 三相電動機額定運轉顯示電流（A） */
export const Q5_MOTOR_CURRENT_A = 6.4;

function createInitialControls(): Q5ControlInputs {
  return {
    nfbOn: true,
    cb1On: true,
    cb2On: true,
    cosPosition: '1',
    vsPosition: 'VRS',
    asPosition: 'R',
    pb1Pressed: false,
    pb2Pressed: false,
    pb3Pressed: false,
    personPresent: false,
    thTripped: false,
    forceMc1Closed: false,
    forceMc2Closed: false,
    forceLs1: null,
    forceLs2: null,
  };
}

function createInitialLoads(): Q5LoadsState {
  return {
    MC1: false,
    MC2: false,
    PL1: false,
    PL2: false,
    PL3: false,
    PL4: false,
    BZ: false,
  };
}

function clampDoorPosition(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(100, pct));
}

function parseCosPosition(value: string | boolean | number | undefined): SelectorPosition {
  if (value === '2' || value === 'AUTO' || value === true || value === 2) {
    return '2';
  }
  return '1';
}

function parseVsPosition(value: string | boolean | number | undefined): VoltmeterSelector {
  if (value === 'OFF' || value === 'VRS' || value === 'VST' || value === 'VTR') {
    return value;
  }
  return 'VRS';
}

function parseAsPosition(value: string | boolean | number | undefined): AmmeterSelector {
  if (value === 'OFF' || value === 'R' || value === 'S' || value === 'T') {
    return value;
  }
  return 'R';
}

function parseBreakerOn(value: string | boolean | number | undefined): boolean {
  if (value === false || value === 'OFF' || value === 'TRIP' || value === '0' || value === 0) {
    return false;
  }
  return true;
}

/**
 * 工業配線乙級 01300 第一站第五題「自動門開閉控制」（01300-10802105）確定性物理模型。
 * - 純 TypeScript、無 DOM、不感知任何 PLC X/Y 位址（嚴格三層解耦）；
 * - NFB OFF 停電期間精確保留 doorPosition，支援評審表 項次參／陸 門中途停電復電測試；
 * - 若 MC1 與 MC2 同時激磁立即鎖定 interlockFault 並停止門體移動；
 * - CB1 / CB2 採與第二題完全一致之 NC 常閉測試開關極性（cbOn=true → actuated=false）。
 */
export class Q5PlantModel implements PlantModel<Q5PlantSnapshot> {
  private controls: Q5ControlInputs;
  private loads: Q5LoadsState;
  private door: Q5DoorState;

  constructor(initialControls?: Partial<Q5ControlInputs>, initialDoorPosition = 0) {
    this.controls = { ...createInitialControls(), ...initialControls };
    this.loads = createInitialLoads();
    this.door = {
      doorPosition: clampDoorPosition(initialDoorPosition),
      direction: 'STOP',
      motorRunning: false,
      motorAngleDeg: 0,
      interlockFault: false,
    };
  }

  public reset(initialControls?: Partial<Q5ControlInputs>, initialDoorPosition = 0): void {
    this.controls = { ...createInitialControls(), ...initialControls };
    this.loads = createInitialLoads();
    this.door = {
      doorPosition: clampDoorPosition(initialDoorPosition),
      direction: 'STOP',
      motorRunning: false,
      motorAngleDeg: 0,
      interlockFault: false,
    };
  }

  public isMainPowerOn(): boolean {
    return this.controls.nfbOn;
  }

  public applyAction(
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ): void {
    switch (target) {
      case 'NFB':
        if (action === 'SET_SWITCH') {
          this.controls.nfbOn = Boolean(value);
        }
        break;
      case 'COS':
        if (action === 'SET_SWITCH') {
          this.controls.cosPosition = parseCosPosition(value);
        }
        break;
      case 'PB1':
        if (action === 'PRESS') this.controls.pb1Pressed = true;
        else if (action === 'RELEASE') this.controls.pb1Pressed = false;
        else if (action === 'SET_SWITCH') this.controls.pb1Pressed = Boolean(value);
        break;
      case 'PB2':
        if (action === 'PRESS') this.controls.pb2Pressed = true;
        else if (action === 'RELEASE') this.controls.pb2Pressed = false;
        else if (action === 'SET_SWITCH') this.controls.pb2Pressed = Boolean(value);
        break;
      case 'PB3':
        if (action === 'PRESS') this.controls.pb3Pressed = true;
        else if (action === 'RELEASE') this.controls.pb3Pressed = false;
        else if (action === 'SET_SWITCH') this.controls.pb3Pressed = Boolean(value);
        break;
      case 'PH':
        if (action === 'PRESS' || action === 'TRIP') this.controls.personPresent = true;
        else if (action === 'RELEASE' || action === 'RESET') this.controls.personPresent = false;
        else if (action === 'SET_SWITCH') this.controls.personPresent = Boolean(value);
        break;
      case 'TH':
        if (action === 'TRIP' || action === 'PRESS') this.controls.thTripped = true;
        else if (action === 'RESET' || action === 'RELEASE') this.controls.thTripped = false;
        else if (action === 'SET_SWITCH') this.controls.thTripped = Boolean(value);
        break;
      case 'CB1':
        if (action === 'TRIP') this.controls.cb1On = false;
        else if (action === 'RESET') this.controls.cb1On = true;
        else if (action === 'SET_SWITCH') this.controls.cb1On = parseBreakerOn(value);
        break;
      case 'CB2':
        if (action === 'TRIP') this.controls.cb2On = false;
        else if (action === 'RESET') this.controls.cb2On = true;
        else if (action === 'SET_SWITCH') this.controls.cb2On = parseBreakerOn(value);
        break;
      case 'FORCE_MC1':
        if (action === 'PRESS' || action === 'TRIP') this.controls.forceMc1Closed = true;
        else if (action === 'RELEASE' || action === 'RESET') this.controls.forceMc1Closed = false;
        else if (action === 'SET_SWITCH') this.controls.forceMc1Closed = Boolean(value);
        break;
      case 'FORCE_MC2':
        if (action === 'PRESS' || action === 'TRIP') this.controls.forceMc2Closed = true;
        else if (action === 'RELEASE' || action === 'RESET') this.controls.forceMc2Closed = false;
        else if (action === 'SET_SWITCH') this.controls.forceMc2Closed = Boolean(value);
        break;
      case 'DOOR_POS':
        if (action === 'SET_SWITCH') {
          if (value === 'OPEN' || value === 'FULL') {
            this.door.doorPosition = 100;
          } else if (value === 'MID') {
            this.door.doorPosition = 50;
          } else if (value === 'CLOSED' || value === 'CLOSE') {
            this.door.doorPosition = 0;
          } else if (typeof value === 'number') {
            this.door.doorPosition = clampDoorPosition(value);
          } else if (typeof value === 'string') {
            const parsed = Number(value);
            if (Number.isFinite(parsed)) {
              this.door.doorPosition = clampDoorPosition(parsed);
            }
          }
        }
        break;
      case 'FORCE_LS1':
        if (action === 'RESET' || value === 'AUTO' || value === undefined) {
          this.controls.forceLs1 = null;
        } else if (action === 'SET_SWITCH') {
          this.controls.forceLs1 = Boolean(value);
        }
        break;
      case 'FORCE_LS2':
        if (action === 'RESET' || value === 'AUTO' || value === undefined) {
          this.controls.forceLs2 = null;
        } else if (action === 'SET_SWITCH') {
          this.controls.forceLs2 = Boolean(value);
        }
        break;
      case 'VS':
        if (action === 'SET_SWITCH') {
          this.controls.vsPosition = parseVsPosition(value);
        }
        break;
      case 'AS':
        if (action === 'SET_SWITCH') {
          this.controls.asPosition = parseAsPosition(value);
        }
        break;
      default:
        break;
    }
  }

  private get ls1Active(): boolean {
    if (this.controls.forceLs1 !== null) {
      return this.controls.forceLs1;
    }
    return this.door.doorPosition >= 100 - 1e-6;
  }

  private get ls2Active(): boolean {
    if (this.controls.forceLs2 !== null) {
      return this.controls.forceLs2;
    }
    return this.door.doorPosition <= 1e-6;
  }

  public getPhysicalInputs(): Record<string, boolean> {
    const mc1Active = this.controls.nfbOn && (this.loads.MC1 || this.controls.forceMc1Closed);
    const mc2Active = this.controls.nfbOn && (this.loads.MC2 || this.controls.forceMc2Closed);
    return {
      NFB: this.controls.nfbOn,
      // 與第一題／第二題 COS 慣例一致：位置 '1'(手動) -> false、位置 '2'(自動) -> true
      COS: this.controls.cosPosition === '2',
      PB1: this.controls.pb1Pressed,
      PB2: this.controls.pb2Pressed,
      PB3: this.controls.pb3Pressed,
      LS1: this.ls1Active,
      LS2: this.ls2Active,
      PH: this.controls.personPresent,
      TH: this.controls.thTripped,
      // CB1 / CB2 採與第二題一致之常閉測試斷路器（NC）：正常閉合(cbOn=true) -> actuated=false；跳開(cbOn=false) -> actuated=true
      CB1: !this.controls.cb1On,
      CB2: !this.controls.cb2On,
      MC1: mc1Active,
      MC2: mc2Active,
    };
  }

  public syncContactorFeedback(plantLoads: Record<string, boolean>): boolean {
    const nextMc1 = this.controls.nfbOn && Boolean(plantLoads.MC1);
    const nextMc2 = this.controls.nfbOn && Boolean(plantLoads.MC2);
    const changed = nextMc1 !== this.loads.MC1 || nextMc2 !== this.loads.MC2;
    this.loads.MC1 = nextMc1;
    this.loads.MC2 = nextMc2;
    return changed;
  }

  public stepPhysics(plantLoads: Record<string, boolean>, dtMs: number): void {
    const nfbOn = this.controls.nfbOn;
    this.loads = {
      MC1: nfbOn && Boolean(plantLoads.MC1),
      MC2: nfbOn && Boolean(plantLoads.MC2),
      PL1: nfbOn && Boolean(plantLoads.PL1),
      PL2: nfbOn && Boolean(plantLoads.PL2),
      PL3: nfbOn && Boolean(plantLoads.PL3),
      PL4: nfbOn && Boolean(plantLoads.PL4),
      BZ: nfbOn && Boolean(plantLoads.BZ),
    };

    const mc1Active = this.loads.MC1 || (nfbOn && this.controls.forceMc1Closed);
    const mc2Active = this.loads.MC2 || (nfbOn && this.controls.forceMc2Closed);

    // 停電（NFB OFF）時停止馬達並精確保留 doorPosition
    if (!nfbOn) {
      this.door.motorRunning = false;
      this.door.direction = 'STOP';
      return;
    }

    // 同時激磁 MC1 與 MC2（違反 §6.2 正反轉互鎖）時觸發硬體錯誤鎖定並停止門體移動
    if (mc1Active && mc2Active) {
      this.door.interlockFault = true;
      this.door.motorRunning = false;
      this.door.direction = 'STOP';
      return;
    }

    if (this.door.interlockFault) {
      this.door.motorRunning = false;
      this.door.direction = 'STOP';
      return;
    }

    const dtSec = Math.max(0, dtMs) / 1000;
    if (mc1Active) {
      this.door.motorRunning = true;
      if (dtSec > 0) {
        this.door.doorPosition = clampDoorPosition(
          this.door.doorPosition + Q5_DOOR_SPEED_PCT_PER_SEC * dtSec,
        );
        this.door.motorAngleDeg = (this.door.motorAngleDeg + dtMs * 0.36) % 360;
      }
      this.door.direction = this.door.doorPosition < 100 - 1e-6 ? 'OPENING' : 'STOP';
    } else if (mc2Active) {
      this.door.motorRunning = true;
      if (dtSec > 0) {
        this.door.doorPosition = clampDoorPosition(
          this.door.doorPosition - Q5_DOOR_SPEED_PCT_PER_SEC * dtSec,
        );
        this.door.motorAngleDeg = (this.door.motorAngleDeg - dtMs * 0.36 + 360) % 360;
      }
      this.door.direction = this.door.doorPosition > 1e-6 ? 'CLOSING' : 'STOP';
    } else {
      this.door.motorRunning = false;
      this.door.direction = 'STOP';
    }
  }

  public getSnapshot(): Q5PlantSnapshot {
    const voltageReadoutV =
      !this.controls.nfbOn || this.controls.vsPosition === 'OFF' ? 0 : 220;
    const currentReadoutA =
      this.controls.nfbOn && this.controls.asPosition !== 'OFF' && this.door.motorRunning
        ? Q5_MOTOR_CURRENT_A
        : 0;

    return {
      controls: { ...this.controls },
      loads: { ...this.loads },
      door: {
        ...this.door,
        doorPosition: Number(this.door.doorPosition.toFixed(2)),
      },
      ls1Active: this.ls1Active,
      ls2Active: this.ls2Active,
      voltageReadoutV,
      currentReadoutA,
    };
  }
}
