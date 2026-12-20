<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/brand/wordmark-light.svg">
    <img alt="dsh-quality-guard" src="docs/assets/brand/wordmark-light.svg" width="464" height="64">
  </picture>
</p>

<p align="center">DeepSeek Harness 的编码质量护栏。写入之后立刻复查，违规未修好就不让这一轮结束。</p>

<p align="center">
  <a href="https://github.com/XiaoYuTianTian/dsh-quality-guard/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/XiaoYuTianTian/dsh-quality-guard/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-087C75"></a>
  <a href="README.en.md">English</a>
</p>

支持 Java、Go、Python、TypeScript/TSX、C、C++、Rust。插件只报告问题，不改写或回滚代码。

## 实际拦截

下面两张图来自本机真实 `dsh` 控制台。模型是本地模拟服务，用来稳定复现写入和修复，不是付费模型的自行修复证明。

![写入 6 参数函数后被拦截](docs/assets/intercept.png)

![修复为 5 参数后复检通过](docs/assets/verified.png)

![拦截后修复的控制台过程](docs/assets/terminal.gif)

## 安装

需要 Node.js `^24.22.3` 或 `>=26.13.1`，以及已安装的 `dsh` 和 `pnpm`。

```sh
dsh plugin --profile web add github:XiaoYuTianTian/dsh-quality-guard
dsh plugin --profile headless add github:XiaoYuTianTian/dsh-quality-guard
```

安装后重启对应配置。插件会自动加载。仓库发布的是已构建的 JavaScript。

## 第一次体验

在空目录里让 `dsh` 写一个函数。若本轮改动超过阈值，终端会出现 `[quality-guard]` 诊断，例如 `QG103` 和实际参数个数。修好并通过复检后，状态变为 `passed`。

## 规则

| 编号 | 检查 | 默认 |
| --- | --- | --- |
| QG101–QG104 | 圈复杂度 8、函数 token 850、参数 5、调用链 5 | 拦截 |
| QG105–QG107 | 文件 token 5000、模块 token 30000、嵌套 4 | 拦截 |
| QG201 | 恒通过的断言 | 拦截 |
| QG301 | 空的异常处理 | 拦截 |
| QG202、QG203、QG302、QG303 | 断言弱化、跳过测试、异常降级 | 告警 |

完整口径见 [规则手册](docs/rules.md)。只检查本轮新增或加重的问题，历史问题不会拦住当前回合。

## 配置

在 profile 的 `cordis.patch.yml` 中覆盖：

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

后写的配置会整段替换 `config`。单条规则可设为 `error`、`warn` 或 `off`。

## 验证

```sh
npm ci
npm run check
```

离线联调、截图复现和真实模型对照见 [docs/verification.md](docs/verification.md)。真实模型对照需要可用额度和显式的 `--live`。截至 2026-12-20，这项对照尚未跑通。

## 卸载

```sh
dsh plugin --profile web remove dsh-quality-guard
```

## 许可证

MIT
