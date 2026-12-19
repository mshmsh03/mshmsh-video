// The Python the scripts run: PYTHON when it is set (a venv, say), else the
// first command that runs Python. On Windows that is `python`, then the `py`
// launcher: Python from python.org or winget may answer only to `py`, and
// `python` can be the Microsoft Store's stand-in that only opens the Store.
// Elsewhere `python3`, then `python`.
//
//   const py = python();
//   execFileSync(py.cmd, [...py.args, "script.py"]);   // py.name goes in messages

import { spawnSync } from "node:child_process";

const runsPython = (cmd, args) =>
  spawnSync(cmd, [...args, "-c", "import sys"], {
    stdio: "ignore",
    timeout: 30000,
    windowsHide: true,
  }).status === 0;

export const findPython = ({ env = process.env, platform = process.platform, probe = runsPython } = {}) => {
  if (env.PYTHON) return { cmd: env.PYTHON, args: [], name: env.PYTHON };
  const tries = platform === "win32" ? [["python"], ["py", "-3"]] : [["python3"], ["python"]];
  // With none of them working, the first still names the usual command in install hints.
  const [cmd, ...args] = tries.find(([c, ...a]) => probe(c, a)) ?? tries[0];
  return { cmd, args, name: [cmd, ...args].join(" ") };
};

let found;
export const python = () => (found ??= findPython());
