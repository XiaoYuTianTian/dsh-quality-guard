# 复现与证据

## 离线回归

```sh
npm ci
npm run build
npm test
```

`tests/e2e.test.ts` 启动真实 `dsh`，模型请求发到本机模拟服务。它核对：

- 写入 6 参数函数后出现 `QG103`
- 强制续轮后文件改回 5 个参数，最终状态为 `passed`
- 模型拒绝修复时恰好追加 3 次，最终状态为 `failed`，坏文件保留
- `QG302` 只告警，不续轮
- 语法错误记为 `QG901`，状态为 `incomplete`

这些结果证明插件和 `dsh` 的接线，不证明真实模型会自行修复。

## 真实模型对照

```sh
node scripts/verify-live.mjs --live
```

需要可用的模型密钥，并且账户能完成真实请求。步骤和限制见 [live.md](live.md)。

2026-12-20 在本机复查：当前进程里的 `DEEPSEEK_API_KEY` 仍是模拟占位值。此前提供的小米 MiMo 密钥可以列出模型，但对话请求返回余额不足。因此真实模型对照仍记为未完成，没有用模拟结果代替。

## 终端截图

Windows 上可以录制本机控制台：

```sh
python scripts/capture-console.py
```

脚本只截取它自己启动的 PowerShell 窗口。画面来自 `scripts/demo.mjs` 的真实 `dsh` 输出，模型仍是本地模拟服务。
