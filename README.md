# 百炼花费 · dsh-bailian-meter

[![CI](https://github.com/666-mbz/dsh-bailian-meter/actions/workflows/ci.yml/badge.svg)](https://github.com/666-mbz/dsh-bailian-meter/actions/workflows/ci.yml)

给 **DSH Web** 左侧栏加一个「百炼花费」面板：从本机会话日志里统计阿里云百炼渠道的 token 用量，按刊例价估算当前花了多少钱、额度还剩多少。

> 非官方项目，与阿里云、DeepSeek 无关。金额是按公开价格表做的估算，不是阿里云账单。

## 功能

- 左侧栏图标 + 主面板，5 秒自动刷新，也可手动刷新
- 预计剩余额度、已用额度、进度条
- 本对话 / 今日 / 近 7 天花费
- 累计 tokens、缓存命中率、缓存节省
- 近 7 天柱状图、按模型明细、最近计费对话（点击跳回会话）
- 手动校准真实余额：填入控制台看到的余额，之后按新增花费递减

## 安装

要求：DSH Web（Cordis Web profile）、Node.js 24+。插件只读取本机 `$DSH_HOME/sessions`，不需要 API Key，也不会发起外网请求。

### 方式一：DSH 插件管理器

1. 克隆或下载本仓库。
2. 在 DSH Web 的插件管理器里选择「安装本地 bundle」，指向本目录。
3. 刷新 Web 页面，左侧栏会出现「百炼花费」。

### 方式二：命令行

```bash
git clone https://github.com/666-mbz/dsh-bailian-meter.git
cd dsh-bailian-meter
dsh plugin --profile web add "$PWD"
```

然后把 `dsh-bailian-meter` 加入 `~/.dsh/profiles/web/package.json` 的 `dsh.profile.bundles`，重启 `dsh web`：

```json
{
  "dsh": {
    "profile": {
      "bundles": ["...", "dsh-bailian-meter"]
    }
  }
}
```

## 数据口径

- 只统计 `provider` 以 `qwen-token-plan` 开头，或包含 `bailian` / `dashscope` 的 `assistant/message` 事件。
- 读取 `$DSH_HOME/sessions/**/session.v4.jsonl.zstd`，Node 24 自带 zstd 解压；文件按 `size:mtime` 缓存。
- 同时监听 Host 的 `session/event` 实时流，尚未落盘的消息也能先计入。
- 价格单位：元 / 百万 token；闲时指北京时间 22:00–08:00。

| 模型 | 缓存命中（闲/忙） | 输入（闲/忙） | 输出（闲/忙） |
| --- | --- | --- | --- |
| DeepSeek V4.1 Flash / V4 Flash / Flash | 0.02 / 0.04 | 1 / 2 | 4 / 8 |
| DeepSeek V4 Pro | 0.45 / 0.9 | 4.5 / 9 | 13.5 / 27 |

价格来源：[阿里云百炼 DeepSeek V4.1 Flash 文档](https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash)。价格可能调整，请以控制台为准；可在 `lib/meter.js` 的 `PRICES` 里改。

## 配置

| 想改什么 | 位置 |
| --- | --- |
| 默认额度（默认 300 元） | `lib/meter.js` 的 `DEFAULT_BUDGET` |
| 模型价格 | `lib/meter.js` 的 `PRICES` |
| 自动刷新间隔（默认 5 秒） | `client.js` 的 `REFRESH_MS` |
| 校准余额 | 面板底部，存在浏览器 `localStorage` 的 `dsh-bailian-meter:calibration` |

## 为什么不直接查阿里云余额

百炼的模型 API Key 没有公开的账户余额查询接口。要精确读取余额，需要额外的阿里云 AccessKey 和 BSS 权限，超出这个本地插件的范围。因此这里用「300 元面值 - 估算花费」得到预计剩余，并提供手动校准。

## 开发

```bash
npm run check   # node --check 三个入口文件
npm test        # 价格与闲时判定测试
```

仓库自带 GitHub Actions，push 后会自动跑检查。

## 已知限制

- 只支持 DSH Web UI；不是 dsh-go 手机原生界面的面板。
- 只统计本机、本 `$DSH_HOME` 下的会话；换机器或换 profile 不会自动合并。
- 只统计百炼渠道；`deepseek-account` 等官方账户用量不会算进来。
- 估算值不包含退款、赠送额度调整、价格变动等因素。

## License

[MIT](./LICENSE)