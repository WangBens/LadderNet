import type { TestbenchSuite } from '@laddernet/core-grader';
import type { HmiScreenConfig, LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import q4BuiltinHmiJson from '../q4/builtin-hmi.json' with { type: 'json' };
import q4GoldenLadderStlJson from '../q4/golden-ladder-stl.json' with { type: 'json' };
import q4GoldenNetlistJson from '../q4/golden-netlist.json' with { type: 'json' };
import q4TestbenchJson from '../q4/testbench.json' with { type: 'json' };

export const q4GoldenNetlist: Netlist = q4GoldenNetlistJson as Netlist;
export const q4BuiltinHmi: HmiScreenConfig = q4BuiltinHmiJson as HmiScreenConfig;
export const q4GoldenLadderStl: LadderProgram = q4GoldenLadderStlJson as LadderProgram;
export const q4TestbenchSuite: TestbenchSuite = q4TestbenchJson as TestbenchSuite;
