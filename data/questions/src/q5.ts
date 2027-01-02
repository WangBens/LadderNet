import type { TestbenchSuite } from '@laddernet/core-grader';
import type { LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import q5GoldenLadderStlJson from '../q5/golden-ladder-stl.json' with { type: 'json' };
import q5GoldenNetlistJson from '../q5/golden-netlist.json' with { type: 'json' };
import q5TestbenchJson from '../q5/testbench.json' with { type: 'json' };

export const q5GoldenNetlist: Netlist = q5GoldenNetlistJson as Netlist;
export const q5GoldenLadderStl: LadderProgram = q5GoldenLadderStlJson as LadderProgram;
export const q5TestbenchSuite: TestbenchSuite = q5TestbenchJson as TestbenchSuite;
