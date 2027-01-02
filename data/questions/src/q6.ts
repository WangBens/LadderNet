import type { TestbenchSuite } from '@laddernet/core-grader';
import type { LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import q6GoldenLadderStlJson from '../q6/golden-ladder-stl.json' with { type: 'json' };
import q6GoldenNetlistNpnJson from '../q6/golden-netlist-npn.json' with { type: 'json' };
import q6GoldenNetlistPnpJson from '../q6/golden-netlist-pnp.json' with { type: 'json' };
import q6TestbenchJson from '../q6/testbench.json' with { type: 'json' };

export const q6GoldenNetlistPnp: Netlist = q6GoldenNetlistPnpJson as Netlist;
export const q6GoldenNetlistNpn: Netlist = q6GoldenNetlistNpnJson as Netlist;
export const q6GoldenNetlist: Netlist = q6GoldenNetlistPnp;
export const q6GoldenLadderStl: LadderProgram = q6GoldenLadderStlJson as LadderProgram;
export const q6TestbenchSuite: TestbenchSuite = q6TestbenchJson as TestbenchSuite;
