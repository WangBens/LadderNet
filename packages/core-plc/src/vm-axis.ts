import { toInt32, type ParsedDevice } from './devices.js';
import type { PlcMemory, PositioningAxisTelemetry } from './types.js';
import {
  readInt32D,
  readWordSource,
  writeInt32D,
  type CompiledVmInstruction,
} from './vm-math.js';

export const MAX_PULSE_FREQ_HZ = 100000;

export interface PositioningAxisRuntime {
  axis: 1 | 2;
  activeStep: number | null;
  mode: 'IDLE' | 'DDRVI' | 'DDRVA' | 'DZRN';
  busy: boolean;
  targetPulses: number;
  freqHz: number;
  direction: 1 | -1 | 0;
  dzrnPhase: 'SEEK_DOG' | 'CREEP_OFF_DOG' | 'DONE';
  pulseFrac: number;
  pulsesDeltaThisScan: number;
  completeLatchedStep: number | null;
  ownsM8029: boolean;
}

export function createAxisRuntime(axis: 1 | 2): PositioningAxisRuntime {
  return {
    axis,
    activeStep: null,
    mode: 'IDLE',
    busy: false,
    targetPulses: 0,
    freqHz: 0,
    direction: 0,
    dzrnPhase: 'DONE',
    pulseFrac: 0,
    pulsesDeltaThisScan: 0,
    completeLatchedStep: null,
    ownsM8029: false,
  };
}

export function stopAxisRuntime(
  mem: PlcMemory,
  axes: Record<1 | 2, PositioningAxisRuntime>,
  axisId: 1 | 2,
  keepLatch: boolean,
): void {
  const st = axes[axisId];
  const busyBit = axisId === 1 ? 8340 : 8350;
  const pulseY = axisId === 1 ? 'Y0' : 'Y1';
  st.busy = false;
  st.mode = 'IDLE';
  st.freqHz = 0;
  st.direction = 0;
  st.pulseFrac = 0;
  st.activeStep = null;
  if (!keepLatch) {
    st.completeLatchedStep = null;
    if (st.ownsM8029) {
      mem.M[8029] = false;
      st.ownsM8029 = false;
    }
  }
  mem.M[busyBit] = false;
  if (mem.Y[pulseY] !== undefined) {
    mem.Y[pulseY] = false;
  }
}

export function executePositioningInstruction(
  mem: PlcMemory,
  axes: Record<1 | 2, PositioningAxisRuntime>,
  inst: CompiledVmInstruction,
  driven: boolean,
  dtMs: number,
  drivenPosSteps: Set<number>,
  readBitFn: (dev: ParsedDevice) => boolean,
): void {
  const axisId = inst.posAxis!;
  const st = axes[axisId];
  const busyBit = axisId === 1 ? 8340 : 8350;
  const fwdLimBit = axisId === 1 ? 8343 : 8353;
  const revLimBit = axisId === 1 ? 8344 : 8354;
  const stopBit = axisId === 1 ? 8349 : 8359;
  const posReg = axisId === 1 ? 8340 : 8350;
  const pulseY = axisId === 1 ? 'Y0' : 'Y1';
  const dirY = inst.op === 'DZRN' ? (axisId === 1 ? 'Y4' : 'Y5') : inst.dirTarget!.normalized;

  if (!driven) {
    if (st.activeStep === inst.step) {
      stopAxisRuntime(mem, axes, axisId, false);
    } else if (st.completeLatchedStep === inst.step) {
      st.completeLatchedStep = null;
      if (st.ownsM8029) {
        mem.M[8029] = false;
        st.ownsM8029 = false;
      }
    }
    return;
  }

  drivenPosSteps.add(inst.step);

  // 若本指令已完成且驅動條件尚未轉 OFF，保持完成鎖定不重複啟動
  if (st.completeLatchedStep === inst.step) {
    return;
  }

  // 同一軸已有其他定位指令正在輸出脈波時不搶佔（對齊 FX3U 單軸互斥）
  if (st.busy && st.activeStep !== null && st.activeStep !== inst.step) {
    return;
  }

  const fwdLimit = mem.M[fwdLimBit] === true;
  const revLimit = mem.M[revLimBit] === true;
  const stopCmd = mem.M[stopBit] === true;
  const curPos = readInt32D(mem, posReg);

  // 啟動初始化（上升沿）
  if (st.activeStep !== inst.step) {
    st.completeLatchedStep = null;
    mem.M[8029] = false;
    axes[1].ownsM8029 = false;
    axes[2].ownsM8029 = false;

    if (inst.op === 'DZRN') {
      const highHz = Math.min(
        MAX_PULSE_FREQ_HZ,
        Math.max(0, readWordSource(mem, inst.cmpS1!, true)),
      );
      const creepHz = Math.min(
        MAX_PULSE_FREQ_HZ,
        Math.max(0, readWordSource(mem, inst.cmpS2!, true)),
      );
      if (highHz <= 0 || creepHz <= 0 || stopCmd || revLimit) {
        st.completeLatchedStep = inst.step;
        return;
      }
      const dogNow = readBitFn(inst.dirTarget!);
      st.activeStep = inst.step;
      st.mode = 'DZRN';
      st.busy = true;
      st.direction = -1;
      st.dzrnPhase = dogNow ? 'CREEP_OFF_DOG' : 'SEEK_DOG';
      st.freqHz = dogNow ? creepHz : highHz;
      st.pulseFrac = 0;
      mem.M[busyBit] = true;
    } else {
      const rawS1 = readWordSource(mem, inst.cmpS1!, true);
      const rawHz = Math.min(
        MAX_PULSE_FREQ_HZ,
        Math.max(0, readWordSource(mem, inst.cmpS2!, true)),
      );
      const target = inst.op === 'DDRVI' ? toInt32(curPos + rawS1) : toInt32(rawS1);
      const diff = target - curPos;
      if (diff === 0) {
        st.activeStep = null;
        st.busy = false;
        st.mode = 'IDLE';
        st.freqHz = 0;
        st.direction = 0;
        st.completeLatchedStep = inst.step;
        st.ownsM8029 = true;
        mem.M[busyBit] = false;
        mem.M[8029] = true;
        return;
      }
      const dir: 1 | -1 = diff > 0 ? 1 : -1;
      if (rawHz <= 0 || stopCmd || (dir === 1 && fwdLimit) || (dir === -1 && revLimit)) {
        st.completeLatchedStep = inst.step;
        return;
      }
      st.activeStep = inst.step;
      st.mode = inst.op === 'DDRVI' ? 'DDRVI' : 'DDRVA';
      st.busy = true;
      st.targetPulses = target;
      st.freqHz = rawHz;
      st.direction = dir;
      st.pulseFrac = 0;
      mem.M[busyBit] = true;
    }
  }

  // 執行中檢查停止與極限保護
  if (
    stopCmd ||
    (st.direction === 1 && fwdLimit) ||
    (st.direction === -1 && revLimit)
  ) {
    st.completeLatchedStep = inst.step;
    stopAxisRuntime(mem, axes, axisId, true);
    return;
  }

  if (st.mode === 'DZRN') {
    const highHz = Math.min(
      MAX_PULSE_FREQ_HZ,
      Math.max(1, readWordSource(mem, inst.cmpS1!, true)),
    );
    const creepHz = Math.min(
      MAX_PULSE_FREQ_HZ,
      Math.max(1, readWordSource(mem, inst.cmpS2!, true)),
    );
    const dogNow = readBitFn(inst.dirTarget!);

    if (st.dzrnPhase === 'SEEK_DOG') {
      if (dogNow) {
        st.dzrnPhase = 'CREEP_OFF_DOG';
        st.freqHz = creepHz;
      } else {
        st.freqHz = highHz;
      }
    } else if (st.dzrnPhase === 'CREEP_OFF_DOG') {
      if (!dogNow) {
        // 偵測 DOG 下降沿：立即停止、歸零 D8340/D8350 並發 M8029
        writeInt32D(mem, posReg, 0);
        st.pulsesDeltaThisScan = 0;
        st.completeLatchedStep = inst.step;
        st.ownsM8029 = true;
        stopAxisRuntime(mem, axes, axisId, true);
        mem.M[8029] = true;
        return;
      }
      st.freqHz = creepHz;
    }

    const rawPulses = (st.freqHz * dtMs) / 1000 + st.pulseFrac;
    const emit = Math.floor(rawPulses);
    st.pulseFrac = rawPulses - emit;
    const signedDelta = -emit;
    if (signedDelta !== 0) {
      writeInt32D(mem, posReg, toInt32(curPos + signedDelta));
    }
    st.pulsesDeltaThisScan = signedDelta;
    mem.M[busyBit] = true;
    mem.Y[pulseY] = emit > 0;
    mem.Y[dirY] = false;
    return;
  }

  // DDRVI / DDRVA 推進
  const remaining = st.targetPulses - curPos;
  if (remaining === 0) {
    st.pulsesDeltaThisScan = 0;
    st.completeLatchedStep = inst.step;
    st.ownsM8029 = true;
    stopAxisRuntime(mem, axes, axisId, true);
    mem.M[8029] = true;
    return;
  }

  const dir: 1 | -1 = remaining > 0 ? 1 : -1;
  st.direction = dir;
  const rawPulses = (st.freqHz * dtMs) / 1000 + st.pulseFrac;
  const maxStep = Math.floor(rawPulses);
  st.pulseFrac = rawPulses - maxStep;
  const absRem = Math.abs(remaining);
  const emit = Math.min(absRem, maxStep);
  const signedDelta = dir * emit;
  const nextPos = toInt32(curPos + signedDelta);
  writeInt32D(mem, posReg, nextPos);
  st.pulsesDeltaThisScan = signedDelta;
  mem.Y[pulseY] = emit > 0;
  mem.Y[dirY] = dir > 0;

  if (nextPos === st.targetPulses) {
    st.completeLatchedStep = inst.step;
    st.ownsM8029 = true;
    st.busy = false;
    st.mode = 'IDLE';
    st.freqHz = 0;
    st.direction = 0;
    st.pulseFrac = 0;
    st.activeStep = null;
    mem.M[busyBit] = false;
    mem.M[8029] = true;
  } else {
    mem.M[busyBit] = true;
  }
}

export function finalizeScanAxes(
  mem: PlcMemory,
  axes: Record<1 | 2, PositioningAxisRuntime>,
  drivenPosSteps: Set<number>,
  isStepStlDisabled?: (step: number) => boolean,
): void {
  const isStepInactive = (step: number): boolean =>
    !drivenPosSteps.has(step) || (isStepStlDisabled !== undefined && isStepStlDisabled(step));

  for (const axisId of [1, 2] as const) {
    const st = axes[axisId];
    const fwdLimBit = axisId === 1 ? 8343 : 8353;
    const revLimBit = axisId === 1 ? 8344 : 8354;
    const stopBit = axisId === 1 ? 8349 : 8359;
    if (st.activeStep !== null && isStepInactive(st.activeStep)) {
      stopAxisRuntime(mem, axes, axisId, false);
    } else if (
      st.busy &&
      (mem.M[stopBit] === true ||
        (st.direction === 1 && mem.M[fwdLimBit] === true) ||
        (st.direction === -1 && mem.M[revLimBit] === true))
    ) {
      st.completeLatchedStep = st.activeStep;
      stopAxisRuntime(mem, axes, axisId, true);
    } else if (
      st.completeLatchedStep !== null &&
      isStepInactive(st.completeLatchedStep)
    ) {
      st.completeLatchedStep = null;
      if (st.ownsM8029) {
        mem.M[8029] = false;
        st.ownsM8029 = false;
      }
    }
  }
}

export function buildAxisTelemetry(
  mem: PlcMemory,
  axes: Record<1 | 2, PositioningAxisRuntime>,
  axis: 1 | 2,
): PositioningAxisTelemetry {
  const st = axes[axis];
  const posReg = axis === 1 ? 8340 : 8350;
  return {
    axis,
    mode: st.mode,
    busy: st.busy,
    pulsesDelta: st.pulsesDeltaThisScan,
    currentPulses: readInt32D(mem, posReg),
    freqHz: st.freqHz,
    direction: st.direction,
    dzrnCreeping: st.mode === 'DZRN' && st.dzrnPhase === 'CREEP_OFF_DOG',
  };
}
