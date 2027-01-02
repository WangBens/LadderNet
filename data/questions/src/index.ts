import type { TestbenchSuite } from '@laddernet/core-grader';
import type { HmiScreenConfig, LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import goldenLadderJson from '../q1/golden-ladder.json' with { type: 'json' };
import goldenLadderStlJson from '../q1/golden-ladder-stl.json' with { type: 'json' };
import goldenNetlistJson from '../q1/golden-netlist.json' with { type: 'json' };
import testbenchJson from '../q1/testbench.json' with { type: 'json' };
import q2GoldenHmiJson from '../q2/golden-hmi.json' with { type: 'json' };
import q2GoldenLadderJson from '../q2/golden-ladder.json' with { type: 'json' };
import q2GoldenLadderStlJson from '../q2/golden-ladder-stl.json' with { type: 'json' };
import q2GoldenNetlistJson from '../q2/golden-netlist.json' with { type: 'json' };
import q2TestbenchJson from '../q2/testbench.json' with { type: 'json' };
import q3BuiltinHmiJson from '../q3/builtin-hmi.json' with { type: 'json' };
import q3GoldenLadderStlJson from '../q3/golden-ladder-stl.json' with { type: 'json' };
import q3GoldenNetlistJson from '../q3/golden-netlist.json' with { type: 'json' };
import q3TestbenchJson from '../q3/testbench.json' with { type: 'json' };
import q4BuiltinHmiJson from '../q4/builtin-hmi.json' with { type: 'json' };
import q4GoldenLadderStlJson from '../q4/golden-ladder-stl.json' with { type: 'json' };
import q4GoldenNetlistJson from '../q4/golden-netlist.json' with { type: 'json' };
import q4TestbenchJson from '../q4/testbench.json' with { type: 'json' };
import q5GoldenLadderStlJson from '../q5/golden-ladder-stl.json' with { type: 'json' };
import q5GoldenNetlistJson from '../q5/golden-netlist.json' with { type: 'json' };
import q5TestbenchJson from '../q5/testbench.json' with { type: 'json' };
import q6GoldenLadderStlJson from '../q6/golden-ladder-stl.json' with { type: 'json' };
import q6GoldenNetlistNpnJson from '../q6/golden-netlist-npn.json' with { type: 'json' };
import q6GoldenNetlistPnpJson from '../q6/golden-netlist-pnp.json' with { type: 'json' };
import q6TestbenchJson from '../q6/testbench.json' with { type: 'json' };

export const q1GoldenNetlist: Netlist = goldenNetlistJson as Netlist;
export const q1GoldenLadder: LadderProgram = goldenLadderJson as LadderProgram;
export const q1GoldenLadderStl: LadderProgram = goldenLadderStlJson as LadderProgram;
export const q1TestbenchSuite: TestbenchSuite = testbenchJson as TestbenchSuite;

export const q2GoldenNetlist: Netlist = q2GoldenNetlistJson as Netlist;
export const q2GoldenHmi: HmiScreenConfig = q2GoldenHmiJson as HmiScreenConfig;
export const q2GoldenLadder: LadderProgram = q2GoldenLadderJson as LadderProgram;
export const q2GoldenLadderStl: LadderProgram = q2GoldenLadderStlJson as LadderProgram;
export const q2TestbenchSuite: TestbenchSuite = q2TestbenchJson as TestbenchSuite;

export const q3GoldenNetlist: Netlist = q3GoldenNetlistJson as Netlist;
export const q3BuiltinHmi: HmiScreenConfig = q3BuiltinHmiJson as HmiScreenConfig;
export const q3GoldenLadderStl: LadderProgram = q3GoldenLadderStlJson as LadderProgram;
export const q3TestbenchSuite: TestbenchSuite = q3TestbenchJson as TestbenchSuite;

export const q4GoldenNetlist: Netlist = q4GoldenNetlistJson as Netlist;
export const q4BuiltinHmi: HmiScreenConfig = q4BuiltinHmiJson as HmiScreenConfig;
export const q4GoldenLadderStl: LadderProgram = q4GoldenLadderStlJson as LadderProgram;
export const q4TestbenchSuite: TestbenchSuite = q4TestbenchJson as TestbenchSuite;

export const q5GoldenNetlist: Netlist = q5GoldenNetlistJson as Netlist;
export const q5GoldenLadderStl: LadderProgram = q5GoldenLadderStlJson as LadderProgram;
export const q5TestbenchSuite: TestbenchSuite = q5TestbenchJson as TestbenchSuite;

export const q6GoldenNetlistPnp: Netlist = q6GoldenNetlistPnpJson as Netlist;
export const q6GoldenNetlistNpn: Netlist = q6GoldenNetlistNpnJson as Netlist;
export const q6GoldenNetlist: Netlist = q6GoldenNetlistPnp;
export const q6GoldenLadderStl: LadderProgram = q6GoldenLadderStlJson as LadderProgram;
export const q6TestbenchSuite: TestbenchSuite = q6TestbenchJson as TestbenchSuite;
