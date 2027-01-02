import type { TestbenchSuite } from '@laddernet/core-grader';
import type { HmiScreenConfig, LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import q3BuiltinHmiJson from '../q3/builtin-hmi.json' with { type: 'json' };
import q3GoldenLadderStlJson from '../q3/golden-ladder-stl.json' with { type: 'json' };
import q3GoldenNetlistJson from '../q3/golden-netlist.json' with { type: 'json' };
import q3TestbenchJson from '../q3/testbench.json' with { type: 'json' };

export const q3GoldenNetlist: Netlist = q3GoldenNetlistJson as Netlist;
export const q3BuiltinHmi: HmiScreenConfig = q3BuiltinHmiJson as HmiScreenConfig;
export const q3GoldenLadderStl: LadderProgram = q3GoldenLadderStlJson as LadderProgram;
export const q3TestbenchSuite: TestbenchSuite = q3TestbenchJson as TestbenchSuite;
