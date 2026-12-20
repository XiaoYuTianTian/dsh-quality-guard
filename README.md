# dsh-quality-guard

DeepSeek Harness（`dsh`）质量护栏插件。安装后随 `dsh` 自动加载，在每次编码后检查本轮改动；发现问题会把诊断交回模型，并在问题解决前阻止回合结束。

支持 Java、Go、Python、TypeScript/TSX、C、C++、Rust。

## 效果

默认拦截：

| 维度 | 阈值 | 放行条件 |
| --- | --- | --- |
| 圈复杂度 | 8 | 小于等于 8 |
| 函数词法 token | 850 | 小于等于 850，不计注释和空白 |
| 函数参数 | 5 | 小于等于 5 |
| 调用链深度 | 5 | `A→B` 算 1 层，小于等于 5 |

只检查本轮新增或修改的函数，以及本轮导致超限的调用链。历史问题不会拦住当前回合。

本地验收使用真实 `dsh` 和本地模拟模型，不消耗 API 额度。

![违规写入](docs/assets/demo-violation.png)

![修复后放行](docs/assets/demo-fixed.png)

![修复流程](docs/assets/demo.gif)

![Web 界面已启用插件](docs/assets/web-plugins.png)

## 安装

需要：

- Node.js `^24.22.3` 或 `>=26.13.1`
- 已安装的 `dsh` 与 `pnpm`

Web 界面：

```sh
dsh plugin --profile web add github:XiaoYuTianTian/dsh-quality-guard
```

命令行：

```sh
dsh plugin --profile headless add github:XiaoYuTianTian/dsh-quality-guard
```

锁定某次提交：

```sh
dsh plugin --profile web add github:XiaoYuTianTian/dsh-quality-guard#<commit>
```

安装后重启对应的 `dsh` 配置。插件会自动加载，业务项目里不用再写配置。

本仓库发布的是已构建的 JavaScript，从 Git 安装时不需要授权编译脚本。

## 工作方式

1. 回合开始时记录工作区基线。
2. 写入、编辑、补丁或 Shell 改动文件后，插件复查本轮变更。
3. 若有违规，通过 `tools/post-execute` 把文件、行号、函数、实测值和阈值交回模型。
4. 模型准备结束时，插件再次检查；未通过则要求继续修复。
5. 默认最多追加 3 次修复请求。达到上限、解析失败或检查超时会明确报告未通过或未完成。

插件只报告问题，不直接改写或回滚你的代码。

## 配置

可在 profile 的 `cordis.patch.yml` 中覆盖默认值：

```yaml
- id: quality-guard
  config:
    maxComplexity: 8
    maxTokens: 850
    maxParams: 5
    maxCallDepth: 5
    maxRepairAttempts: 3
    timeoutMs: 15000
    exclude:
      - node_modules
      - dist
      - lib
      - build
      - target
      - vendor
      - .git
      - .dsh
```

后应用的配置会整段替换 `config`，覆盖时请写全需要保留的键。

## 统计规则

- 圈复杂度从 1 起算，计入分支、循环、`case`/`match` 臂、`catch`、`&&`、`||` 和三元表达式。
- 函数 token 按 Tree-sitter 词法单元计数，忽略注释和空白。
- 参数按函数签名中的形参计数。Go 的接收者不计入参数。
- 调用链只连接项目内能唯一确认的目标。同名歧义、动态分派和反射调用不会猜测，因此可能漏检。
- 递归环不会重复加深。

## 升级与卸载

```sh
dsh plugin --profile web add github:XiaoYuTianTian/dsh-quality-guard
dsh plugin --profile web remove dsh-quality-guard
```

命令行用户把 `web` 换成 `headless`。

## 开发

```sh
npm install
npm test
npm run build
```

离线联调会启动真实 `dsh`，并把模型请求发到本机模拟服务。

## 许可证

MIT
