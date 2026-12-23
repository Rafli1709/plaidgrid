// SPDX-License-Identifier: MIT
// Which command starts Python 3.10+ here. python.org's installer for Windows adds python.exe and the py launcher but no
// python3, and on a fresh Windows the name python3 is only the Microsoft Store's placeholder, so each name is tried.

const candidates = [['python3'], ['python'], ['py', '-3']];

const newEnough = ['-I', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)'];

/** The first candidate that starts a new enough Python. `works` runs a command and says whether it succeeded. */
export function findPython(works: (command: string, args: string[]) => boolean): string[] | undefined {
  return candidates.find(([command, ...args]) => works(command, [...args, ...newEnough]));
}
