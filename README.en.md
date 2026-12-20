<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/brand/hero-light.svg">
    <img alt="dsh-quality-guard" src="docs/assets/brand/hero-light.svg" width="100%">
  </picture>
</p>

<p align="center"><strong>A quality guard for DeepSeek Harness.</strong><br>It rechecks each edit and keeps the turn open until blocking issues are fixed.</p>

<p align="center">
  <a href="https://github.com/XiaoYuTianTian/dsh-quality-guard/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/XiaoYuTianTian/dsh-quality-guard/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-0F766E"></a>
  <img alt="7 languages" src="https://img.shields.io/badge/languages-7-0F766E">
  <a href="README.md">简体中文</a>
</p>

<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/assets/brand/icon-recheck.svg" width="48" height="48" alt=""><br>
      <strong>Recheck on write</strong><br>
      Every edit is checked immediately
    </td>
    <td align="center" width="25%">
      <img src="docs/assets/brand/icon-scope.svg" width="48" height="48" alt=""><br>
      <strong>This turn only</strong><br>
      Older issues do not block the turn
    </td>
    <td align="center" width="25%">
      <img src="docs/assets/brand/icon-lang.svg" width="48" height="48" alt=""><br>
      <strong>Seven languages</strong><br>
      Java, Go, Python<br>
      TS, C, C++, Rust
    </td>
    <td align="center" width="25%">
      <img src="docs/assets/brand/icon-tune.svg" width="48" height="48" alt=""><br>
      <strong>Configurable</strong><br>
      Block, warn, or turn a rule off
    </td>
  </tr>
</table>

The plugin reports problems. It does not rewrite or roll back code.

## Intercept in action

In local dsh web, the assistant creates `demo.py`. After `run` is written with six parameters, quality-guard reports that the parameter count 6 exceeds 5 and the turn stays open for repair. After the function is reduced to five parameters, the side preview shows the fixed file and the turn finishes.

<p align="center">
  <img src="docs/assets/web-intercept.png" alt="Local dsh web blocks a six-parameter function" width="920">
</p>

<p align="center">
  <img src="docs/assets/web-verified.png" alt="Local dsh web turn finishes after the function is reduced to five parameters" width="920">
</p>

## Install

Requires Node.js `^24.22.3` or `>=26.13.1`, plus `dsh` and `pnpm`.

```sh
dsh plugin --profile web add github:XiaoYuTianTian/dsh-quality-guard
dsh plugin --profile headless add github:XiaoYuTianTian/dsh-quality-guard
```

Restart the profile after install. The plugin loads automatically.

## First run

In dsh web, ask the assistant to edit a function. If the current edit exceeds a limit, the conversation shows a `quality-guard` diagnostic, such as `QG103` and the actual parameter count. After the fix passes the recheck, the turn can finish.

## Rule catalog

Seven languages are supported. Checks are grouped by functions and size, assertions and tests, and error handling. Nine rules block by default. Four rules warn by default.

<p>
  <img alt="7 languages" src="https://img.shields.io/badge/languages-7-0F766E">
  <img alt="13 checks" src="https://img.shields.io/badge/checks-13-475467">
  <img alt="Block by default 9" src="https://img.shields.io/badge/block-9-B42318">
  <img alt="Warn by default 4" src="https://img.shields.io/badge/warn-4-B54708">
</p>

### Languages

<table>
  <thead>
    <tr>
      <th align="left">Language</th>
      <th align="left">Files</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Java</td>
      <td><code>.java</code></td>
    </tr>
    <tr>
      <td>Go</td>
      <td><code>.go</code></td>
    </tr>
    <tr>
      <td>Python</td>
      <td><code>.py</code></td>
    </tr>
    <tr>
      <td>TypeScript</td>
      <td><code>.ts</code>, <code>.tsx</code></td>
    </tr>
    <tr>
      <td>C</td>
      <td><code>.c</code>, <code>.h</code></td>
    </tr>
    <tr>
      <td>C++</td>
      <td><code>.cc</code>, <code>.cpp</code>, <code>.cxx</code>, <code>.hpp</code>, <code>.hh</code>, <code>.hxx</code></td>
    </tr>
    <tr>
      <td>Rust</td>
      <td><code>.rs</code></td>
    </tr>
  </tbody>
</table>

### Functions and size

<table>
  <thead>
    <tr>
      <th align="left">ID</th>
      <th align="left">Dimension</th>
      <th align="left">Check</th>
      <th align="left">Limit</th>
      <th align="left">Action</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>QG101</code></td>
      <td>Cyclomatic complexity</td>
      <td>Branches and loops in a function</td>
      <td>Greater than 8</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG102</code></td>
      <td>Function tokens</td>
      <td>Lexical size of one function</td>
      <td>Greater than 850, excluding comments and whitespace</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG103</code></td>
      <td>Function parameters</td>
      <td>Parameters in the function signature</td>
      <td>Greater than 5; Go receivers are excluded</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG104</code></td>
      <td>Call-chain depth</td>
      <td>Call levels among project functions</td>
      <td>Greater than 5; <code>A→B</code> counts as 1</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG105</code></td>
      <td>File tokens</td>
      <td>Size of one file</td>
      <td>Over 5000 and still growing</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG106</code></td>
      <td>Module tokens</td>
      <td>Grouped by directory or manifest</td>
      <td>Over 30000 and still growing</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG107</code></td>
      <td>Control-flow nesting</td>
      <td>Deepest control flow in a function</td>
      <td>Greater than 4</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
  </tbody>
</table>

### Assertions and tests

<table>
  <thead>
    <tr>
      <th align="left">ID</th>
      <th align="left">Dimension</th>
      <th align="left">Check</th>
      <th align="left">Limit</th>
      <th align="left">Action</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>QG201</code></td>
      <td>Invalid assertion</td>
      <td>Always-true checks such as <code>assert True</code></td>
      <td>Provably always true</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG202</code></td>
      <td>Weakened assertion</td>
      <td>Last real check removed, or equality weakened</td>
      <td>Weaker than before this turn</td>
      <td><img alt="Warn" src="https://img.shields.io/badge/warn-warn-B54708"></td>
    </tr>
    <tr>
      <td><code>QG203</code></td>
      <td>Skipped tests</td>
      <td>New skip, todo, or only markers</td>
      <td>Introduced this turn</td>
      <td><img alt="Warn" src="https://img.shields.io/badge/warn-warn-B54708"></td>
    </tr>
  </tbody>
</table>

### Error handling

<table>
  <thead>
    <tr>
      <th align="left">ID</th>
      <th align="left">Dimension</th>
      <th align="left">Check</th>
      <th align="left">Limit</th>
      <th align="left">Action</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>QG301</code></td>
      <td>Swallowed error</td>
      <td>Empty <code>catch</code> or <code>except: pass</code></td>
      <td>Added or changed this turn</td>
      <td><img alt="Block" src="https://img.shields.io/badge/block-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG302</code></td>
      <td>Silent fallback</td>
      <td>Logs only, or returns a default</td>
      <td>Added this turn</td>
      <td><img alt="Warn" src="https://img.shields.io/badge/warn-warn-B54708"></td>
    </tr>
    <tr>
      <td><code>QG303</code></td>
      <td>Weakened error handling</td>
      <td>Throw or raise becomes a success return</td>
      <td>Weaker than before this turn</td>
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

Only issues introduced or worsened in the current turn can block it. Thresholds use a strict greater-than comparison. See the <a href="docs/rules.md">rule handbook</a>, plus <a href="docs/size.md">size</a>, <a href="docs/assertions.md">assertions</a>, and <a href="docs/error-handling.md">error handling</a>.

## Configure

Override the plugin in the profile `cordis.patch.yml`:

```yaml
- id: quality-guard
  config:
    maxComplexity: 8
    maxTokens: 850
    maxParams: 5
    maxCallDepth: 5
    maxFileTokens: 5000
    maxModuleTokens: 30000
    maxNesting: 4
    maxRepairAttempts: 3
    timeoutMs: 15000
    rules:
      QG302: warn
```

A later config replaces the whole `config` block. Each rule can be set to `error`, `warn`, or `off`.

## Uninstall

```sh
dsh plugin --profile web remove dsh-quality-guard
```

## License

MIT
