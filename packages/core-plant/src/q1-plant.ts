import { SafetyRelayModel } from './safety-relay.js';
import type {
  ConveyorItem,
  MotorState,
  PhysicalActionType,
  PlantModel,
  Q1ControlInputs,
  Q1LoadsState,
  Q1PlantSnapshot,
  SelectorPosition,
  VoltmeterSelector,
} from './types.js';

const MOTOR_TRAVEL_MS = {
  M1: 5000,
  M2: 10000,
  M3: 5000,
} as const;

const MOTOR_KEYS: ReadonlyArray<'M1' | 'M2' | 'M3'> = ['M1', 'M2', 'M3'];
const ITEM_SPAWN_INTERVAL_MS = 2200;
const MAX_CONVEYOR_ITEMS = 12;

function createInitialControls(): Q1ControlInputs {
  return {
    nfbOn: true,
    cb1On: false,
    cb2On: true,
    pb1Pressed: false,
    pb2Pressed: false,
    emoLatched: false,
    cosPosition: '1',
    vsPosition: 'VRS',
    th1Tripped: false,
    th2Tripped: false,
    th3Tripped: false,
  };
}

function createInitialLoads(): Q1LoadsState {
  return {
    MC1: false,
    MC2: false,
    MC3: false,
    PL1: false,
    PL2: false,
    PL3: false,
    PL4: false,
    PL5: false,
    BZ: false,
  };
}

function createInitialMotors(): Record<'M1' | 'M2' | 'M3', MotorState> {
  return {
    M1: {
      id: 'M1',
      contactorId: 'MC1',
      running: false,
      angleDeg: 0,
      travelDurationMs: MOTOR_TRAVEL_MS.M1,
      beltOffset: 0,
    },
    M2: {
      id: 'M2',
      contactorId: 'MC2',
      running: false,
      angleDeg: 0,
      travelDurationMs: MOTOR_TRAVEL_MS.M2,
      beltOffset: 0,
    },
    M3: {
      id: 'M3',
      contactorId: 'MC3',
      running: false,
      angleDeg: 0,
      travelDurationMs: MOTOR_TRAVEL_MS.M3,
      beltOffset: 0,
    },
  };
}

function parseCosPosition(value: string | boolean | undefined): SelectorPosition {
  if (value === '2' || value === true) {
    return '2';
  }
  return '1';
}

function parseVsPosition(value: string | boolean | undefined): VoltmeterSelector {
  if (value === 'OFF' || value === 'VRS' || value === 'VST' || value === 'VTR') {
    return value;
  }
  return 'VRS';
}

/**
 * 工業配線乙級 01300 第一題「自動啟閉控制」實體機台與三段輸送帶物理模型。
 * 純 TypeScript、無 DOM、不感知任何 PLC X/Y 位址（嚴格遵守三層解耦）。
 */
export class Q1PlantModel implements PlantModel<Q1PlantSnapshot> {
  private controls: Q1ControlInputs;
  private readonly safetyRelay: SafetyRelayModel;
  private loads: Q1LoadsState;
  private motors: Record<'M1' | 'M2' | 'M3', MotorState>;
  private items: ConveyorItem[];
  private nextItemId = 1;
  private spawnCooldownMs = 0;
  /** Phase 2.10：按下停止（PB1）、過載跳脫或急停後停止於 M1 入口投料，僅將殘留貨物清離 */
  private infeedStopped = false;

  constructor(initialControls?: Partial<Q1ControlInputs>) {
    this.controls = { ...createInitialControls(), ...initialControls };
    this.safetyRelay = new SafetyRelayModel({
      nfbOn: this.controls.nfbOn,
      emoLatched: this.controls.emoLatched,
      cb1On: this.controls.cb1On,
      cb2On: this.controls.cb2On,
    });
    this.loads = createInitialLoads();
    this.motors = createInitialMotors();
    this.items = [];
  }

  public reset(initialControls?: Partial<Q1ControlInputs>): void {
    this.controls = { ...createInitialControls(), ...initialControls };
    this.safetyRelay.reset();
    this.syncSafetyRelay();
    this.loads = createInitialLoads();
    this.motors = createInitialMotors();
    this.items = [];
    this.nextItemId = 1;
    this.spawnCooldownMs = 0;
    this.infeedStopped = false;
  }

  private syncSafetyRelay(): void {
    this.safetyRelay.update(
      this.controls.nfbOn,
      this.controls.emoLatched,
      this.controls.cb1On,
      this.controls.cb2On,
    );
  }

  public applyAction(
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ): void {
    switch (target) {
      case 'PB1':
        if (action === 'PRESS') {
          this.controls.pb1Pressed = true;
          this.infeedStopped = true;
        }
        if (action === 'RELEASE') this.controls.pb1Pressed = false;
        break;
      case 'PB2':
        if (action === 'PRESS') {
          this.controls.pb2Pressed = true;
          const srReady = this.safetyRelay.getSnapshot().safeReady;
          const anyThTripped =
            this.controls.th1Tripped ||
            this.controls.th2Tripped ||
            this.controls.th3Tripped;
          if (this.controls.nfbOn && !this.controls.emoLatched && srReady && !anyThTripped) {
            this.infeedStopped = false;
          }
        }
        if (action === 'RELEASE') this.controls.pb2Pressed = false;
        break;
      case 'PB6':
      case 'EMO':
      case 'EMS':
        if (action === 'PRESS') {
          this.controls.emoLatched = true;
          this.infeedStopped = true;
        }
        if (action === 'RELEASE') this.controls.emoLatched = false;
        if (action === 'SET_SWITCH') {
          this.controls.emoLatched = Boolean(value);
          if (this.controls.emoLatched) this.infeedStopped = true;
        }
        break;
      case 'COS':
        if (action === 'SET_SWITCH') {
          this.controls.cosPosition = parseCosPosition(value);
        }
        break;
      case 'VS':
        if (action === 'SET_SWITCH') {
          this.controls.vsPosition = parseVsPosition(value);
        }
        break;
      case 'NFB':
        if (action === 'SET_SWITCH') {
          this.controls.nfbOn = Boolean(value);
          if (!this.controls.nfbOn) this.infeedStopped = true;
        }
        break;
      case 'CB1':
        if (action === 'SET_SWITCH') this.controls.cb1On = Boolean(value);
        break;
      case 'CB2':
        if (action === 'SET_SWITCH') this.controls.cb2On = Boolean(value);
        break;
      case 'TH1':
        if (action === 'TRIP') {
          this.controls.th1Tripped = true;
          this.infeedStopped = true;
        }
        if (action === 'RESET') this.controls.th1Tripped = false;
        if (action === 'SET_SWITCH') {
          this.controls.th1Tripped = Boolean(value);
          if (this.controls.th1Tripped) this.infeedStopped = true;
        }
        break;
      case 'TH2':
        if (action === 'TRIP') {
          this.controls.th2Tripped = true;
          this.infeedStopped = true;
        }
        if (action === 'RESET') this.controls.th2Tripped = false;
        if (action === 'SET_SWITCH') {
          this.controls.th2Tripped = Boolean(value);
          if (this.controls.th2Tripped) this.infeedStopped = true;
        }
        break;
      case 'TH3':
        if (action === 'TRIP') {
          this.controls.th3Tripped = true;
          this.infeedStopped = true;
        }
        if (action === 'RESET') this.controls.th3Tripped = false;
        if (action === 'SET_SWITCH') {
          this.controls.th3Tripped = Boolean(value);
          if (this.controls.th3Tripped) this.infeedStopped = true;
        }
        break;
      default:
        break;
    }

    this.syncSafetyRelay();
    if (!this.safetyRelay.getSnapshot().safeReady) {
      this.infeedStopped = true;
    }
  }

  /**
   * 輸出給動態接線層（core-wiring）之實體元件開關與接觸器輔助接點狀態。
   */
  public getPhysicalInputs(): Record<string, boolean> {
    const sr = this.safetyRelay.getSnapshot();
    return {
      NFB: this.controls.nfbOn,
      CB1: this.controls.cb1On,
      CB2: this.controls.cb2On,
      PB1: this.controls.pb1Pressed,
      PB2: this.controls.pb2Pressed,
      PB6: this.controls.emoLatched,
      EMO: this.controls.emoLatched,
      EMS: this.controls.emoLatched,
      COS: this.controls.cosPosition === '2',
      TH1: this.controls.th1Tripped,
      TH2: this.controls.th2Tripped,
      TH3: this.controls.th3Tripped,
      SR: sr.safeReady,
      MC1: this.controls.nfbOn && this.loads.MC1,
      MC2: this.controls.nfbOn && this.loads.MC2,
      MC3: this.controls.nfbOn && this.loads.MC3,
    };
  }

  public isMainPowerOn(): boolean {
    return this.controls.nfbOn;
  }

  /**
   * 單週期內於兩次 solveWiring() 之間即時同步 MC1~MC3 輔助接點狀態，
   * 消除接觸器吸合與 PL1~PL3 燈號間 1 週期視覺延遲；回傳本週期是否有接觸器狀態變化。
   */
  public syncContactorFeedback(plantLoads: Record<string, boolean>): boolean {
    const nextMc1 = this.controls.nfbOn && Boolean(plantLoads.MC1);
    const nextMc2 = this.controls.nfbOn && Boolean(plantLoads.MC2);
    const nextMc3 = this.controls.nfbOn && Boolean(plantLoads.MC3);
    const changed =
      nextMc1 !== this.loads.MC1 ||
      nextMc2 !== this.loads.MC2 ||
      nextMc3 !== this.loads.MC3;
    this.loads.MC1 = nextMc1;
    this.loads.MC2 = nextMc2;
    this.loads.MC3 = nextMc3;
    return changed;
  }

  /**
   * 依據最終接線負載結果推進馬達與三段輸送帶物理狀態（外部注入 dtMs）。
   */
  public stepPhysics(plantLoads: Record<string, boolean>, dtMs: number): void {
    const powered = this.controls.nfbOn;

    this.loads.MC1 = powered && Boolean(plantLoads.MC1);
    this.loads.MC2 = powered && Boolean(plantLoads.MC2);
    this.loads.MC3 = powered && Boolean(plantLoads.MC3);
    this.loads.PL1 = powered && Boolean(plantLoads.PL1);
    this.loads.PL2 = powered && Boolean(plantLoads.PL2);
    this.loads.PL3 = powered && Boolean(plantLoads.PL3);
    this.loads.PL4 = powered && Boolean(plantLoads.PL4);
    this.loads.PL5 = powered && Boolean(plantLoads.PL5);
    this.loads.BZ = powered && Boolean(plantLoads.BZ);

    this.motors.M1.running = this.loads.MC1;
    this.motors.M2.running = this.loads.MC2;
    this.motors.M3.running = this.loads.MC3;

    if (dtMs <= 0) {
      return;
    }

    for (let i = 0; i < 3; i += 1) {
      const m = this.motors[MOTOR_KEYS[i]!];
      if (m.running) {
        m.angleDeg = (m.angleDeg + dtMs * 0.36) % 360;
        m.beltOffset = (m.beltOffset + (dtMs / m.travelDurationMs) * 100) % 100;
      }
    }

    // M1 運轉且未按下 PB1 停料／過載／急停時，週期性於第 1 段起點進料
    const anyThTripped =
      this.controls.th1Tripped ||
      this.controls.th2Tripped ||
      this.controls.th3Tripped;
    const canSpawn =
      this.motors.M1.running &&
      !this.infeedStopped &&
      !this.controls.emoLatched &&
      this.safetyRelay.getSnapshot().safeReady &&
      !anyThTripped;
    if (canSpawn) {
      this.spawnCooldownMs -= dtMs;
      let seg1HasStartItem = false;
      for (let i = 0; i < this.items.length; i += 1) {
        const item = this.items[i]!;
        if (item.segment === 1 && item.progress < 32) {
          seg1HasStartItem = true;
          break;
        }
      }
      if (
        this.spawnCooldownMs <= 0 &&
        !seg1HasStartItem &&
        this.items.length < MAX_CONVEYOR_ITEMS
      ) {
        this.items.push({ id: this.nextItemId++, segment: 1, progress: 0 });
        this.spawnCooldownMs = ITEM_SPAWN_INTERVAL_MS;
      }
    }

    // 推進各段輸送帶上之工件，完成段末移載與離場清除
    if (this.items.length > 0) {
      const remaining: ConveyorItem[] = [];
      for (let i = 0; i < this.items.length; i += 1) {
        const item = this.items[i]!;
        const segMotor =
          item.segment === 1
            ? this.motors.M1
            : item.segment === 2
              ? this.motors.M2
              : this.motors.M3;

        if (segMotor.running) {
          item.progress += (dtMs / segMotor.travelDurationMs) * 100;
        }

        if (item.progress >= 100) {
          if (item.segment === 1) {
            item.segment = 2;
            item.progress -= 100;
            remaining.push(item);
          } else if (item.segment === 2) {
            item.segment = 3;
            item.progress -= 100;
            remaining.push(item);
          }
          // segment === 3 且 progress >= 100：工件已離場清除
        } else {
          remaining.push(item);
        }
      }
      this.items = remaining;
    }
  }

  public getSnapshot(): Q1PlantSnapshot {
    const voltageReadoutV =
      this.controls.nfbOn && this.controls.vsPosition !== 'OFF' ? 220 : 0;
    return {
      controls: { ...this.controls },
      safetyRelay: this.safetyRelay.getSnapshot(),
      motors: {
        M1: { ...this.motors.M1 },
        M2: { ...this.motors.M2 },
        M3: { ...this.motors.M3 },
      },
      loads: { ...this.loads },
      items: this.items.map((item) => ({ ...item })),
      voltageReadoutV,
    };
  }
}
