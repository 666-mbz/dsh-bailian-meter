# 百炼花费 · dsh-bailian-meter

[![CI](https://github.com/666-mbz/dsh-bailian-meter/actions/workflows/ci.yml/badge.svg)](https://github.com/666-mbz/dsh-bailian-meter/actions/workflows/ci.yml)

给 **DSH 网页版 / 桌面端** 左侧栏加一个「百炼花费」面板：从本机会话日志里统计阿里云百炼渠道的 token 用量，按刊例价估算当前花了多少钱、300 元学生券还剩多少。

> 非官方项目，与阿里云、DeepSeek 无关。金额是按公开价格表做的估算，不是阿里云账单。

## 功能

- 左侧栏图标 + 主面板，5 秒自动刷新，也可手动刷新
- 预计剩余额度、已用额度、进度条
- 本对话 / 今日 / 近 7 天花费
- 累计 tokens、缓存命中率、缓存节省
- 近 7 天柱状图、按模型明细、最近计费对话（点击跳回会话）
- 手动校准真实余额：填入控制台看到的余额，之后按新增花费递减

## 安装

要求：DSH 网页版 / 桌面端、Node.js **22.15+**（推荐 24）。插件只读取本机 `$DSH_HOME/sessions`，不需要 API Key，也不会发起外网请求。

### 方式一：插件管理器 + GitHub 地址（推荐）

1. 打开 DSH 的「插件」页，选择安装第三方插件 / 安装 bundle。
2. 粘贴仓库地址：

   ```text
   https://github.com/666-mbz/dsh-bailian-meter
   ```

3. 安装完成后刷新 DSH 页面，左侧栏会出现「百炼花费」。

### 方式二：离线 zip（GitHub 下载失败时用）

1. 打开 [Releases](https://github.com/666-mbz/dsh-bailian-meter/releases)，下载 `dsh-bailian-meter-0.2.0.zip`。
2. 解压，得到包含 `package.json`、`index.js`、`client.js` 的 `dsh-bailian-meter-0.2.0` 文件夹。
3. 在插件管理器里选择「安装本地 bundle / 本地目录」，选中**这个文件夹**（不是 zip 文件本身）。
4. 刷新页面。

> 如果插件管理器只接受目录路径，请选解压后的文件夹；选 zip 或选到上一层目录都会提示找不到 bundle。

### 方式三：命令行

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

## 电脑端装不上时

先看具体报错，再对照：

| 现象 | 处理 |
| --- | --- |
| 插件管理器提示「下载失败」/ 一直转圈 | 多为 GitHub 网络问题。改用上面的离线 zip，或让能访问 GitHub 的机器下载后把文件夹传过去。 |
| 提示「找不到 bundle」/ 没有 `package.json` | 选错层级。要选解压后**直接包含 `package.json` 的那一层文件夹**。 |
| 面板显示「当前 Node.js 不支持 zstd 解压」 | Node 太旧。升级到 Node 24（最低 22.15），重启 DSH。 |
| 面板显示「统计接口未注册」/ HTTP 404 | 插件包已装但没进 profile 的 bundle 列表，或没重启 `dsh web`。重新安装并重启。 |
| 面板显示「会话鉴权失败」/ HTTP 401 | 刷新 DSH 页面；浏览器同源请求需要页面 cookie。 |
| 左侧栏没有图标 | 确认插件版本是 0.2.0+，并在插件列表里启用；然后硬刷新页面。 |

0.2.0 已移除对 `@deepseek-ai/dsh-client-ui-workspace` 的硬依赖，旧版桌面 Harness 没有这个客户端服务也能加载面板；会话跳转变为可选功能。

## 数据口径

- 只统计 `provider` 以 `qwen-token-plan` 开头，或包含 `bailian` / `dashscope` 的 `assistant/message` 事件。
- 读取 `$DSH_HOME/sessions/**/session.v4.jsonl.zstd` 或 `session.v5.jsonl.zstd`；文件按 `size:mtime` 缓存。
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

- 面向 DSH 网页版 / 桌面端 Web UI；不是 dsh-go 手机原生界面的面板。
- 只统计本机、本 `$DSH_HOME` 下的会话；换机器或换 profile 不会自动合并。
- 只统计百炼渠道；`deepseek-account` 等官方账户用量不会算进来。
- 估算值不包含退款、赠送额度调整、价格变动等因素。

## License

[MIT](./LICENSE)
