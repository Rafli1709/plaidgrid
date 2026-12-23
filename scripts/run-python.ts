// SPDX-License-Identifier: MIT
// Runs Python 3.10+ with the arguments given, under whichever name it has on this computer:
//   node scripts/run-python.ts -I spec/tools/make_cases.py --check

import { spawnSync } from 'node:child_process';
import { findPython } from './find-python.ts';

const python = findPython((command, args) => spawnSync(command, args, { stdio: 'ignore' }).status === 0);

// exitCode, not process.exit(): the message and Python's own output are written out in full.
if (python) {
  const [command, ...args] = python;
  process.exitCode = spawnSync(command, [...args, ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1;
} else {
  console.error('No Python 3.10 or newer found: tried python3, python and py -3.');
  process.exitCode = 1;
}
