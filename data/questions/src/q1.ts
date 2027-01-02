import type { TestbenchSuite } from '@laddernet/core-grader';
import type { LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import goldenLadderJson from '../q1/golden-ladder.json' with { type: 'json' };
import goldenLadderStlJson from '../q1/golden-ladder-stl.json' with { type: 'json' };
import goldenNetlistJson from '../q1/golden-netlist.json' with { type: 'json' };
import testbenchJson from '../q1/testbench.json' with { type: 'json' };

export const q1GoldenNetlist: Netlist = goldenNetlistJson as Netlist;
export const q1GoldenLadder: LadderProgram = goldenLadderJson as LadderProgram;
export const q1GoldenLadderStl: LadderProgram = goldenLadderStlJson as LadderProgram;
export const q1TestbenchSuite: TestbenchSuite = testbenchJson as TestbenchSuite;
