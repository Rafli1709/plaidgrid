// SPDX-License-Identifier: MIT
// The Python picker behind `npm run cases`. python.org's installer for Windows adds no python3, and on a fresh Windows that
// name is only the Microsoft Store's placeholder, so the first Python 3.10+ among python3, python and py runs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findPython } from './find-python.ts';

const runner = join(import.meta.dirname, 'run-python.ts');

/** A computer where only the commands in `installed` start a new enough Python. */
const computer = (...installed: string[]) => (command: string) => installed.includes(command);

test('python3 comes first, so Linux and CI run what they always ran', () => {
  assert.deepEqual(findPython(computer('python3', 'python', 'py')), ['python3']);
});

test('where python3 does not work, python runs, and then the py launcher', () => {
  assert.deepEqual(findPython(computer('python', 'py')), ['python']);
  assert.deepEqual(findPython(computer('py')), ['py', '-3']);
});

test('the runner hands its arguments to Python and passes the exit code on', () => {
  const run = spawnSync(process.execPath, [runner, '-I', '-c', 'import sys; sys.exit(3 if sys.version_info >= (3, 10) else 9)']);
  assert.equal(run.status, 3);
});

test('with no Python at all the runner fails and says what is missing', () => {
  const empty = mkdtempSync(join(tmpdir(), 'plaidgrid-no-python-'));
  try {
    const others = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH');
    const env = { ...Object.fromEntries(others), PATH: empty };
    const run = spawnSync(process.execPath, [runner, '-c', 'pass'], { env, encoding: 'utf8' });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /Python 3\.10 or newer/);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});
