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

## Rules

Blocking defaults: complexity 8, function tokens 850, parameters 5, call depth 5, file tokens 5000, module tokens 30000, nesting 4, tautological assertions, and empty exception handlers. Weakened assertions, skipped tests, and silent fallbacks warn by default. See [docs/rules.md](docs/rules.md).

Only issues introduced or worsened in the current turn can block it.

## Verify

```sh
npm ci
npm run check
```

Offline end-to-end checks, console capture, and the optional live-model comparison are described in [docs/verification.md](docs/verification.md). As of 2026-12-20, the live-model comparison has not completed.

## License

MIT
