import type { TestbenchSuite } from '@laddernet/core-grader';
import type { HmiScreenConfig, LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import q2GoldenHmiJson from '../q2/golden-hmi.json' with { type: 'json' };
import q2GoldenLadderJson from '../q2/golden-ladder.json' with { type: 'json' };
import q2GoldenLadderStlJson from '../q2/golden-ladder-stl.json' with { type: 'json' };
import q2GoldenNetlistJson from '../q2/golden-netlist.json' with { type: 'json' };
import q2TestbenchJson from '../q2/testbench.json' with { type: 'json' };

export const q2GoldenNetlist: Netlist = q2GoldenNetlistJson as Netlist;
export const q2GoldenHmi: HmiScreenConfig = q2GoldenHmiJson as HmiScreenConfig;
export const q2GoldenLadder: LadderProgram = q2GoldenLadderJson as LadderProgram;
export const q2GoldenLadderStl: LadderProgram = q2GoldenLadderStlJson as LadderProgram;
export const q2TestbenchSuite: TestbenchSuite = q2TestbenchJson as TestbenchSuite;
