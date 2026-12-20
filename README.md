<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/brand/hero-light.svg">
    <img alt="dsh-quality-guard" src="docs/assets/brand/hero-light.svg" width="100%">
  </picture>
</p>

<p align="center"><strong>DeepSeek Harness 的编码质量护栏。</strong><br>写入之后立刻复查，违规未修好就不让这一轮结束。</p>

<p align="center">
  <a href="https://github.com/XiaoYuTianTian/dsh-quality-guard/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/XiaoYuTianTian/dsh-quality-guard/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-0F766E"></a>
  <img alt="7 languages" src="https://img.shields.io/badge/languages-7-0F766E">
  <a href="README.en.md">English</a>
</p>

<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/assets/brand/icon-recheck.svg" width="48" height="48" alt=""><br>
      <strong>写入即复查</strong><br>
      每次改动后立刻检查
    </td>
    <td align="center" width="25%">
      <img src="docs/assets/brand/icon-scope.svg" width="48" height="48" alt=""><br>
      <strong>只拦本轮</strong><br>
      历史问题不挡当前回合
    </td>
    <td align="center" width="25%">
      <img src="docs/assets/brand/icon-lang.svg" width="48" height="48" alt=""><br>
      <strong>七种语言</strong><br>
      Java、Go、Python<br>
      TS、C、C++、Rust
    </td>
    <td align="center" width="25%">
      <img src="docs/assets/brand/icon-tune.svg" width="48" height="48" alt=""><br>
      <strong>规则可配置</strong><br>
      拦截、告警或关闭
    </td>
  </tr>
</table>

插件只报告问题，不改写或回滚代码。

## 拦截现场

在本机 dsh web 中让助手创建 `demo.py`。写入 6 个参数的 `run` 后，对话出现质量护栏提示「函数 run 参数个数 6 超过 5」，这一轮继续修复。改成 5 个参数后，右侧预览显示修复结果，回合结束。

<p align="center">
  <img src="docs/assets/web-intercept.png" alt="本机 dsh web 写入 6 参数函数后被质量护栏拦截" width="920">
</p>

<p align="center">
  <img src="docs/assets/web-verified.png" alt="本机 dsh web 修复为 5 参数后回合结束" width="920">
</p>

## 安装

需要 Node.js `^24.22.3` 或 `>=26.13.1`，以及已安装的 `dsh` 和 `pnpm`。

```sh
dsh plugin --profile web add github:XiaoYuTianTian/dsh-quality-guard
dsh plugin --profile headless add github:XiaoYuTianTian/dsh-quality-guard
```

安装后重启对应配置。插件会自动加载。

## 第一次体验

在 dsh web 里让助手改一个函数。若本轮改动超过阈值，对话里会出现 `quality-guard` 诊断，例如 `QG103` 和实际参数个数。修好并通过复检后，这一轮才会结束。

## 拦截清单

支持 7 种语言，按函数与规模、断言与测试、异常处理列出检查维度。默认拦截 9 项，默认告警 4 项。

<p>
  <img alt="7 种语言" src="https://img.shields.io/badge/%E8%AF%AD%E8%A8%80-7-0F766E">
  <img alt="13 项检查" src="https://img.shields.io/badge/%E6%A3%80%E6%9F%A5-13-475467">
  <img alt="默认拦截 9" src="https://img.shields.io/badge/%E9%BB%98%E8%AE%A4%E6%8B%A6%E6%88%AA-9-B42318">
  <img alt="默认告警 4" src="https://img.shields.io/badge/%E9%BB%98%E8%AE%A4%E5%91%8A%E8%AD%A6-4-B54708">
</p>

### 语言

<table>
  <thead>
    <tr>
      <th align="left">语言</th>
      <th align="left">文件</th>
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
      <td><code>.ts</code>、<code>.tsx</code></td>
    </tr>
    <tr>
      <td>C</td>
      <td><code>.c</code>、<code>.h</code></td>
    </tr>
    <tr>
      <td>C++</td>
      <td><code>.cc</code>、<code>.cpp</code>、<code>.cxx</code>、<code>.hpp</code>、<code>.hh</code>、<code>.hxx</code></td>
    </tr>
    <tr>
      <td>Rust</td>
      <td><code>.rs</code></td>
    </tr>
  </tbody>
</table>

### 函数与规模

<table>
  <thead>
    <tr>
      <th align="left">编号</th>
      <th align="left">维度</th>
      <th align="left">说明</th>
      <th align="left">口径</th>
      <th align="left">动作</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>QG101</code></td>
      <td>圈复杂度</td>
      <td>函数内分支与循环复杂度</td>
      <td>大于 8</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG102</code></td>
      <td>函数 token</td>
      <td>单个函数的词法规模</td>
      <td>大于 850，不计注释和空白</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG103</code></td>
      <td>函数参数</td>
      <td>函数签名中的参数个数</td>
      <td>大于 5，Go 接收者不计入</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG104</code></td>
      <td>调用链深度</td>
      <td>项目内函数调用层级</td>
      <td>大于 5，<code>A→B</code> 算 1</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG105</code></td>
      <td>文件 token</td>
      <td>单文件规模</td>
      <td>大于 5000，且本轮继续增长</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG106</code></td>
      <td>模块 token</td>
      <td>按目录或清单汇总</td>
      <td>大于 30000，且本轮继续增长</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG107</code></td>
      <td>控制流嵌套</td>
      <td>函数内最深控制流</td>
      <td>大于 4</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
  </tbody>
</table>

### 断言与测试

<table>
  <thead>
    <tr>
      <th align="left">编号</th>
      <th align="left">维度</th>
      <th align="left">说明</th>
      <th align="left">口径</th>
      <th align="left">动作</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>QG201</code></td>
      <td>无效断言</td>
      <td>恒通过断言，如 <code>assert True</code></td>
      <td>能判定一定通过</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG202</code></td>
      <td>断言弱化</td>
      <td>最后有效断言消失，或相等检查改成真值检查</td>
      <td>比本轮编辑前更弱</td>
      <td><img alt="告警" src="https://img.shields.io/badge/%E5%91%8A%E8%AD%A6-warn-B54708"></td>
    </tr>
    <tr>
      <td><code>QG203</code></td>
      <td>跳过测试</td>
      <td>新增 skip、todo、only</td>
      <td>本轮新引入</td>
      <td><img alt="告警" src="https://img.shields.io/badge/%E5%91%8A%E8%AD%A6-warn-B54708"></td>
    </tr>
  </tbody>
</table>

### 异常处理

<table>
  <thead>
    <tr>
      <th align="left">编号</th>
      <th align="left">维度</th>
      <th align="left">说明</th>
      <th align="left">口径</th>
      <th align="left">动作</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>QG301</code></td>
      <td>吞错</td>
      <td>空 <code>catch</code> 或 <code>except: pass</code></td>
      <td>本轮新增或改动</td>
      <td><img alt="拦截" src="https://img.shields.io/badge/%E6%8B%A6%E6%88%AA-error-B42318"></td>
    </tr>
    <tr>
      <td><code>QG302</code></td>
      <td>异常降级</td>
      <td>只打日志，或直接返回默认值</td>
      <td>本轮新增</td>
      <td><img alt="告警" src="https://img.shields.io/badge/%E5%91%8A%E8%AD%A6-warn-B54708"></td>
    </tr>
    <tr>
      <td><code>QG303</code></td>
      <td>错误处理改弱</td>
      <td>从抛错改为返回成功</td>
      <td>比本轮编辑前更弱</td>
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

只检查本轮新增或加重的问题。阈值按大于拦截，等于上限放行。完整口径见 <a href="docs/rules.md">规则手册</a>，规模、断言和异常处理分别见 <a href="docs/size.md">规模规则</a>、<a href="docs/assertions.md">断言规则</a> 和 <a href="docs/error-handling.md">错误处理</a>。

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

## 卸载

```sh
dsh plugin --profile web remove dsh-quality-guard
```

## 许可证

MIT
