import type {
  AmmeterSelector,
  PhysicalActionType,
  PlantModel,
  Q2ControlInputs,
  Q2LoadsState,
  Q2PlantSnapshot,
  Q2PumpState,
  SelectorPosition,
  VoltmeterSelector,
} from './types.js';

const WATER_LEVEL_HIGH_THRESHOLD = 90;
const WATER_LEVEL_LOW_THRESHOLD = 20;
/** 單部抽水機注水速率（%/秒）；兼顧即時動畫觀賞性與 10~15 秒測試視窗不提前觸頂 */
const PUMP_FILL_RATE_PCT_PER_SEC = 2.0;
const AUTO_DRAIN_IDLE_RATE_PCT_PER_SEC = 4.5;
const AUTO_DRAIN_RUNNING_OFFSET_PCT_PER_SEC = 0.4;
const AUTO_DRAIN_MIN_LEVEL_PCT = 5;
const SINGLE_PUMP_CURRENT_A = 7.8;

function createInitialControls(): Q2ControlInputs {
  return {
    nfbOn: true,
    cb1On: true,
    cb2On: true,
    emsLatched: false,
    cos2Position: '2',
    vsPosition: 'VRS',
    asPosition: 'R',
    th1Tripped: false,
    th2Tripped: false,
    forceMc1Closed: false,
    forceMc2Closed: false,
    autoDrainEnabled: false,
  };
}

function createInitialLoads(): Q2LoadsState {
  return {
    MC1: false,
    MC2: false,
    BZ: false,
  };
}

function createInitialPumps(): Record<'M1' | 'M2', Q2PumpState> {
  return {
    M1: { id: 'M1', contactorId: 'MC1', running: false, angleDeg: 0 },
    M2: { id: 'M2', contactorId: 'MC2', running: false, angleDeg: 0 },
  };
}

function parseCos2Position(value: string | boolean | undefined): SelectorPosition {
  if (value === '1' || value === 'EMPTY' || value === false) {
    return '1';
  }
  return '2';
}

function parseVsPosition(value: string | boolean | undefined): VoltmeterSelector {
  if (value === 'OFF' || value === 'VRS' || value === 'VST' || value === 'VTR') {
    return value;
  }
  return 'VRS';
}

function parseAsPosition(value: string | boolean | undefined): AmmeterSelector {
  if (value === 'OFF' || value === 'R' || value === 'S' || value === 'T') {
    return value;
  }
  return 'R';
}

function parseBreakerOn(value: string | boolean | undefined): boolean {
  if (value === false || value === 'OFF' || value === 'TRIP' || value === '0') {
    return false;
  }
  return true;
}

function clampWaterLevel(pct: number): number {
  if (!Number.isFinite(pct)) return 100;
  return Math.max(0, Math.min(100, pct));
}

/**
 * 工業配線乙級 01300 第二題「兩部抽水機控制」實體機台與水塔浮球物理模型。
 * 純 TypeScript、無 DOM、不感知任何 PLC X/Y 位址（嚴格遵守三層解耦）。
 */
export class Q2PlantModel implements PlantModel<Q2PlantSnapshot> {
  private controls: Q2ControlInputs;
  private loads: Q2LoadsState;
  private pumps: Record<'M1' | 'M2', Q2PumpState>;
  private waterLevelPct = 100;

  constructor(initialControls?: Partial<Q2ControlInputs>, initialWaterLevelPct = 100) {
    this.controls = { ...createInitialControls(), ...initialControls };
    this.loads = createInitialLoads();
    this.pumps = createInitialPumps();
    this.waterLevelPct = clampWaterLevel(initialWaterLevelPct);
  }

  public reset(initialControls?: Partial<Q2ControlInputs>, initialWaterLevelPct = 100): void {
    this.controls = { ...createInitialControls(), ...initialControls };
    this.loads = createInitialLoads();
    this.pumps = createInitialPumps();
    this.waterLevelPct = clampWaterLevel(initialWaterLevelPct);
  }

  public isMainPowerOn(): boolean {
    return this.controls.nfbOn;
  }

  public applyAction(
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ): void {
    switch (target) {
      case 'NFB':
        if (action === 'SET_SWITCH') {
          this.controls.nfbOn = Boolean(value);
        }
        break;
      case 'EMS':
      case 'EMO':
        if (action === 'PRESS' || action === 'TRIP') {
          this.controls.emsLatched = true;
        } else if (action === 'RELEASE' || action === 'RESET') {
          this.controls.emsLatched = false;
        } else if (action === 'SET_SWITCH') {
          this.controls.emsLatched = Boolean(value);
        }
        break;
      case 'COS2':
        if (action === 'SET_SWITCH') {
          this.controls.cos2Position = parseCos2Position(value);
        }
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
      case 'TH1':
        if (action === 'TRIP') this.controls.th1Tripped = true;
        else if (action === 'RESET') this.controls.th1Tripped = false;
        else if (action === 'SET_SWITCH') this.controls.th1Tripped = Boolean(value);
        break;
      case 'TH2':
        if (action === 'TRIP') this.controls.th2Tripped = true;
        else if (action === 'RESET') this.controls.th2Tripped = false;
        else if (action === 'SET_SWITCH') this.controls.th2Tripped = Boolean(value);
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
      case 'WATER_LEVEL':
        if (action === 'SET_SWITCH') {
          if (value === 'LOW') {
            this.waterLevelPct = 10;
          } else if (value === 'MID') {
            this.waterLevelPct = 55;
          } else if (value === 'HIGH' || value === 'FULL') {
            this.waterLevelPct = 100;
          } else if (typeof value === 'string') {
            const parsed = Number(value);
            if (Number.isFinite(parsed)) {
              this.waterLevelPct = clampWaterLevel(parsed);
            }
          }
        }
        break;
      case 'LS1D':
        if (action === 'SET_SWITCH') {
          if (Boolean(value)) {
            this.waterLevelPct = 10;
          } else if (this.waterLevelPct <= WATER_LEVEL_LOW_THRESHOLD) {
            this.waterLevelPct = 55;
          }
        }
        break;
      case 'LS1U':
        if (action === 'SET_SWITCH') {
          if (!Boolean(value)) {
            this.waterLevelPct = 100;
          } else if (this.waterLevelPct >= WATER_LEVEL_HIGH_THRESHOLD) {
            this.waterLevelPct = 55;
          }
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
      case 'AUTO_DRAIN':
        if (action === 'SET_SWITCH') {
          this.controls.autoDrainEnabled = Boolean(value);
        }
        break;
      default:
        break;
    }
  }

  private get ls1dLow(): boolean {
    return this.waterLevelPct <= WATER_LEVEL_LOW_THRESHOLD + 1e-6;
  }

  private get ls1uNotFull(): boolean {
    return this.waterLevelPct < WATER_LEVEL_HIGH_THRESHOLD - 1e-6;
  }

  public getPhysicalInputs(): Record<string, boolean> {
    const mc1Active = this.controls.nfbOn && (this.loads.MC1 || this.controls.forceMc1Closed);
    const mc2Active = this.controls.nfbOn && (this.loads.MC2 || this.controls.forceMc2Closed);
    return {
      NFB: this.controls.nfbOn,
      LS1D: this.ls1dLow,
      LS1U: this.ls1uNotFull,
      // 與第一題 3 腳 SPDT COS 慣例完全一致：位置 '1'(缺水) -> false (NC 閉合)、位置 '2'(允許抽水) -> true (NO 閉合)
      COS2: this.controls.cos2Position === '2',
      EMS: this.controls.emsLatched,
      EMO: this.controls.emsLatched,
      // CB1 / CB2 採常閉測試開關（NC）：正常閉合(cbOn=true) -> actuated=false；跳開切斷(cbOn=false) -> actuated=true
      CB1: !this.controls.cb1On,
      CB2: !this.controls.cb2On,
      TH1: this.controls.th1Tripped,
      TH2: this.controls.th2Tripped,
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
      BZ: nfbOn && Boolean(plantLoads.BZ),
    };

    const m1Running = this.loads.MC1 || (nfbOn && this.controls.forceMc1Closed);
    const m2Running = this.loads.MC2 || (nfbOn && this.controls.forceMc2Closed);

    const runningMap: Record<'M1' | 'M2', boolean> = {
      M1: m1Running,
      M2: m2Running,
    };

    const dtSec = Math.max(0, dtMs) / 1000;
    for (const id of ['M1', 'M2'] as const) {
      const pump = this.pumps[id];
      pump.running = runningMap[id];
      if (pump.running && dtMs > 0) {
        pump.angleDeg = (pump.angleDeg + dtMs * 0.36) % 360;
      }
    }

    // 水塔水位物理積分：預設僅在蓄水池允許抽水（COS2='2'）且泵浦運轉時注水；
    // 若開啟自動用水消耗（autoDrainEnabled=true），停泵時自動下降、運轉時扣除微幅用水量。
    if (dtSec > 0) {
      const runningCount =
        this.controls.cos2Position === '2'
          ? (m1Running ? 1 : 0) + (m2Running ? 1 : 0)
          : 0;
      let deltaPct = runningCount * PUMP_FILL_RATE_PCT_PER_SEC * dtSec;
      if (this.controls.autoDrainEnabled === true) {
        if (runningCount === 0) {
          if (this.waterLevelPct > AUTO_DRAIN_MIN_LEVEL_PCT) {
            deltaPct = -AUTO_DRAIN_IDLE_RATE_PCT_PER_SEC * dtSec;
          }
        } else {
          deltaPct -= AUTO_DRAIN_RUNNING_OFFSET_PCT_PER_SEC * dtSec;
        }
      }
      if (deltaPct !== 0) {
        const nextLevel = this.waterLevelPct + deltaPct;
        this.waterLevelPct = clampWaterLevel(
          this.controls.autoDrainEnabled === true && runningCount === 0
            ? Math.max(AUTO_DRAIN_MIN_LEVEL_PCT, nextLevel)
            : nextLevel,
        );
      }
    }
  }

  public getSnapshot(): Q2PlantSnapshot {
    const voltageReadoutV =
      !this.controls.nfbOn || this.controls.vsPosition === 'OFF' ? 0 : 220;

    let currentReadoutA = 0;
    if (this.controls.nfbOn && this.controls.asPosition !== 'OFF') {
      const runningCount =
        (this.pumps.M1.running ? 1 : 0) + (this.pumps.M2.running ? 1 : 0);
      currentReadoutA = Number((runningCount * SINGLE_PUMP_CURRENT_A).toFixed(1));
    }

    return {
      controls: { ...this.controls },
      pumps: {
        M1: { ...this.pumps.M1 },
        M2: { ...this.pumps.M2 },
      },
      loads: { ...this.loads },
      waterLevelPct: Number(this.waterLevelPct.toFixed(2)),
      ls1dLow: this.ls1dLow,
      ls1uNotFull: this.ls1uNotFull,
      voltageReadoutV,
      currentReadoutA,
    };
  }
}
