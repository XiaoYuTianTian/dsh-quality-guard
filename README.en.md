<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/brand/wordmark-light.svg">
    <img alt="dsh-quality-guard" src="docs/assets/brand/wordmark-light.svg" width="464" height="64">
  </picture>
</p>

<p align="center">A quality guard for DeepSeek Harness. It rechecks each edit and keeps the turn open until blocking issues are fixed.</p>

<p align="center">
  <a href="https://github.com/XiaoYuTianTian/dsh-quality-guard/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/XiaoYuTianTian/dsh-quality-guard/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-087C75"></a>
  <a href="README.md">简体中文</a>
</p>

Supports Java, Go, Python, TypeScript/TSX, C, C++, and Rust. The plugin reports problems. It does not rewrite or roll back code.

## What an intercept looks like

These frames are real `dsh` console captures from this machine. A local mock model drives the write and the repair so the run is repeatable. They are not evidence that a paid model repaired the code by itself.

![Six-parameter function intercepted](docs/assets/intercept.png)

![Recheck passed after the function was reduced to five parameters](docs/assets/verified.png)

![Console sequence from intercept to recheck](docs/assets/terminal.gif)

## Install

Requires Node.js `^24.22.3` or `>=26.13.1`, plus `dsh` and `pnpm`.

```sh
dsh plugin --profile web add github:XiaoYuTianTian/dsh-quality-guard
dsh plugin --profile headless add github:XiaoYuTianTian/dsh-quality-guard
```

Restart the profile after install. The plugin loads automatically. The repository ships built JavaScript.

## Rule catalog

The original four checks remain: cyclomatic complexity, function tokens, parameter count, and call depth. Nine dimensions were added for file and module size, nesting, assertions, and error handling. Nine rules block by default. Four rules warn by default.

<p>
  <img alt="Original dimensions 4" src="https://img.shields.io/badge/original-4-475467">
  <img alt="Added dimensions 9" src="https://img.shields.io/badge/added-9-087C75">
  <img alt="Block by default 9" src="https://img.shields.io/badge/block-9-B42318">
  <img alt="Warn by default 4" src="https://img.shields.io/badge/warn-4-B54708">
</p>

### Original dimensions

<table>
  <thead>
    <tr>
      <th align="left">ID</th>
      <th align="left">Dimension</th>
      <th align="left">Default limit</th>
      <th align="left">Default action</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>QG101</code></td>
      <td>Cyclomatic complexity</td>
      <td>Greater than 8</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG102</code></td>
      <td>Function tokens</td>
      <td>Greater than 850, excluding comments and whitespace</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG103</code></td>
      <td>Function parameters</td>
      <td>Greater than 5; Go receivers are excluded</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG104</code></td>
      <td>Call-chain depth</td>
      <td>Greater than 5; <code>A→B</code> counts as 1</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
  </tbody>
</table>

### Added dimensions

<table>
  <thead>
    <tr>
      <th align="left">ID</th>
      <th align="left">Dimension</th>
      <th align="left">What it checks</th>
      <th align="left">Default limit</th>
      <th align="left">Default action</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>QG105</code></td>
      <td>File tokens</td>
      <td>Size of one file, excluding comments and whitespace</td>
      <td>Greater than 5000 and still growing this turn</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG106</code></td>
      <td>Module tokens</td>
      <td>Grouped by explicit directory, nearest manifest, or first source subdirectory</td>
      <td>Greater than 30000 and still growing this turn</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG107</code></td>
      <td>Control-flow nesting</td>
      <td>Deepest path of branches, loops, switch, and try inside a function</td>
      <td>Greater than 4</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG201</code></td>
      <td>Invalid assertion</td>
      <td>Assertions that always pass, such as <code>assert True</code></td>
      <td>Reported when the check is provably true</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG202</code></td>
      <td>Weakened assertion</td>
      <td>The last real check is removed, or equality becomes a truthiness check</td>
      <td>Weaker than the file before this turn</td>
      <td><img alt="Warn" src="https://img.shields.io/badge/warn-warn-B54708"></td>
    </tr>
    <tr>
      <td><code>QG203</code></td>
      <td>Skipped or focused tests</td>
      <td>New skip, todo, or only markers</td>
      <td>Reported when introduced this turn</td>
      <td><img alt="Warn" src="https://img.shields.io/badge/warn-warn-B54708"></td>
    </tr>
    <tr>
      <td><code>QG301</code></td>
      <td>Swallowed error</td>
      <td>Empty <code>catch</code>, or Python <code>except: pass</code></td>
      <td>Empty handlers added or changed this turn</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG302</code></td>
      <td>Silent fallback</td>
      <td>A handler only logs, or returns a default value</td>
      <td>Silent fallbacks added this turn</td>
      <td><img alt="Warn" src="https://img.shields.io/badge/warn-warn-B54708"></td>
    </tr>
    <tr>
      <td><code>QG303</code></td>
      <td>Weakened error handling</td>
      <td>A throw or raise becomes a success return</td>
      <td>Weaker than the file before this turn</td>
      <td><img alt="Warn" src="https://img.shields.io/badge/warn-warn-B54708"></td>
    </tr>
  </tbody>
</table>

<details>
  <summary>Incomplete-check IDs</summary>
  <table>
    <thead>
      <tr>
        <th align="left">ID</th>
        <th align="left">Situation</th>
        <th align="left">Result</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><code>QG901</code></td>
        <td>A changed source file cannot be parsed</td>
        <td>Marked incomplete, never treated as passed</td>
      </tr>
      <tr>
        <td><code>QG902</code></td>
        <td>The scan exceeds <code>timeoutMs</code></td>
        <td>Marked incomplete, never treated as passed</td>
      </tr>
      <tr>
        <td><code>QG903</code></td>
        <td>A file cannot be read, or exceeds 1,000,000 bytes</td>
        <td>Marked incomplete, never treated as passed</td>
      </tr>
      <tr>
        <td><code>QG904</code></td>
        <td>The plugin or parser fails internally</td>
        <td>Marked incomplete, never treated as passed</td>
      </tr>
    </tbody>
  </table>
</details>

Only issues introduced or worsened in the current turn can block it. Thresholds use a strict greater-than comparison. Each rule can be set to <code>error</code>, <code>warn</code>, or <code>off</code>. See the <a href="docs/rules.md">rule handbook</a>, plus <a href="docs/size.md">size</a>, <a href="docs/assertions.md">assertions</a>, and <a href="docs/error-handling.md">error handling</a>.

## Verify

```sh
npm ci
npm run check
```

Offline end-to-end checks, console capture, and the optional live-model comparison are described in [docs/verification.md](docs/verification.md). As of 2026-12-20, the live-model comparison has not completed.

## License

MIT
