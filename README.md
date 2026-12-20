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

## 拦截清单

原先的四项仍在：圈复杂度、函数 token、函数参数、调用链深度。这次新增了 9 个维度，覆盖文件规模、断言和异常处理。默认拦截 9 项，默认告警 4 项。

<p>
  <img alt="原有维度 4" src="https://img.shields.io/badge/%E5%8E%9F%E6%9C%89%E7%BB%B4%E5%BA%A6-4-475467">
  <img alt="新增维度 9" src="https://img.shields.io/badge/%E6%96%B0%E5%A2%9E%E7%BB%B4%E5%BA%A6-9-087C75">
  <img alt="默认拦截 9" src="https://img.shields.io/badge/%E9%BB%98%E8%AE%A4%E6%8B%A6%E6%88%AA-9-B42318">
  <img alt="默认告警 4" src="https://img.shields.io/badge/%E9%BB%98%E8%AE%A4%E5%91%8A%E8%AD%A6-4-B54708">
</p>

### 原有维度

<table>
  <thead>
    <tr>
      <th align="left">编号</th>
      <th align="left">维度</th>
      <th align="left">默认口径</th>
      <th align="left">默认动作</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>QG101</code></td>
      <td>圈复杂度</td>
      <td>大于 8</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG102</code></td>
      <td>函数 token</td>
      <td>大于 850，不计注释和空白</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG103</code></td>
      <td>函数参数</td>
      <td>大于 5，Go 接收者不计入</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG104</code></td>
      <td>调用链深度</td>
      <td>大于 5，<code>A→B</code> 算 1</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
  </tbody>
</table>

### 新增维度

<table>
  <thead>
    <tr>
      <th align="left">编号</th>
      <th align="left">维度</th>
      <th align="left">检查什么</th>
      <th align="left">默认口径</th>
      <th align="left">默认动作</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>QG105</code></td>
      <td>文件 token</td>
      <td>单文件规模，注释和空白不计</td>
      <td>大于 5000，且本轮继续增长</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG106</code></td>
      <td>模块 token</td>
      <td>按显式目录、最近清单或首级源码目录汇总</td>
      <td>大于 30000，且本轮继续增长</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG107</code></td>
      <td>控制流嵌套</td>
      <td>函数内分支、循环、switch、try 的最深路径</td>
      <td>大于 4</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG201</code></td>
      <td>无效断言</td>
      <td>恒通过的断言，例如 <code>assert True</code></td>
      <td>能判定一定通过时报告</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG202</code></td>
      <td>断言弱化</td>
      <td>删掉最后有效断言，或把相等检查改成真值检查</td>
      <td>相对本轮编辑前变弱</td>
      <td><img alt="告警" src="https://img.shields.io/badge/%E5%91%8A%E8%AD%A6-warn-B54708"></td>
    </tr>
    <tr>
      <td><code>QG203</code></td>
      <td>跳过或独占测试</td>
      <td>新增 skip、todo、only 等标记</td>
      <td>本轮新引入时报告</td>
      <td><img alt="告警" src="https://img.shields.io/badge/%E5%91%8A%E8%AD%A6-warn-B54708"></td>
    </tr>
    <tr>
      <td><code>QG301</code></td>
      <td>吞掉异常</td>
      <td>空 <code>catch</code>，或 Python 的 <code>except: pass</code></td>
      <td>本轮新增或改动的空处理</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG302</code></td>
      <td>异常降级</td>
      <td>捕获后只打日志，或直接返回默认值</td>
      <td>本轮新增的静默降级</td>
      <td><img alt="告警" src="https://img.shields.io/badge/%E5%91%8A%E8%AD%A6-warn-B54708"></td>
    </tr>
    <tr>
      <td><code>QG303</code></td>
      <td>错误处理改弱</td>
      <td>从抛错改为返回成功</td>
      <td>相对本轮编辑前变弱</td>
      <td><img alt="告警" src="https://img.shields.io/badge/%E5%91%8A%E8%AD%A6-warn-B54708"></td>
    </tr>
  </tbody>
</table>

<details>
  <summary>检查未完成时的编号</summary>
  <table>
    <thead>
      <tr>
        <th align="left">编号</th>
        <th align="left">情况</th>
        <th align="left">结果</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><code>QG901</code></td>
        <td>变更后的源文件无法解析</td>
        <td>记为未完成，不会当成通过</td>
      </tr>
      <tr>
        <td><code>QG902</code></td>
        <td>扫描超过 <code>timeoutMs</code></td>
        <td>记为未完成，不会当成通过</td>
      </tr>
      <tr>
        <td><code>QG903</code></td>
        <td>文件无法读取，或超过 1,000,000 字节</td>
        <td>记为未完成，不会当成通过</td>
      </tr>
      <tr>
        <td><code>QG904</code></td>
        <td>插件或解析器内部失败</td>
        <td>记为未完成，不会当成通过</td>
      </tr>
    </tbody>
  </table>
</details>

只检查本轮新增或加重的问题，历史问题不会拦住当前回合。阈值按大于拦截，等于上限放行。单条规则可改为 <code>error</code>、<code>warn</code> 或 <code>off</code>。完整口径见 <a href="docs/rules.md">规则手册</a>，规模、断言和异常处理分别见 <a href="docs/size.md">规模规则</a>、<a href="docs/assertions.md">断言规则</a> 和 <a href="docs/error-handling.md">错误处理</a>。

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
