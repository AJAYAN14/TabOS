---
trigger: model_decision
description: 连接与操作本地 macOS 虚拟机（reims-agent / Reims-Go）的 stdio MCP 调用方式、虚拟机参数、常用工具与踩坑记录。当任务涉及 macOS 虚拟机、reims-agent、真机截图对照或复刻 macOS 原生应用时触发。
---

# macOS 虚拟机连接与操作指引（reims-agent）

## 1. 环境与关键参数

- **宿主机宿主程序**：`D:\Chrome Downloads\reims-go-v0.3.1-windows-amd64.exe`
- **插件侧边程序**：`D:\Data\reims-go\plugins\pkgs\reims.agent\0.1.0\bin\reims-agent.exe`
- **虚拟机配置文件**：`D:\Data\reims-go\data\reims-ctl\vms\macos\vm.toml`
- **虚拟机标识 (`vm`)**：`builtin.driver.reims-macos:macos`
- **系统信息**：`macOS 26.7.5`（`BuildVersion: 25G450`）
- **当前已打通状态**：
  - `state`: `running`
  - `phase`: `normal`（已移除 `installer = "installer.img"` 并备份 `.reims-go-install-guide.json.bak`）
  - `authorized`: `true`（已在 Reims-Go 中允许 AI 操作此虚拟机）
  - **SSH 转发**：`127.0.0.1:2222` → 虚拟机 `22`，用户 `ajian`
  - **SSH 主机指纹**：`SHA256:HY3+0KM7eY54XJvmqOV5VXsSHUDQjwmps2F5mr4spXE`（已通过 `guest_trust_host` 信任固定）

## 2. 连接方式（stdio JSON-RPC）

`reims-agent` 目前未挂载到 MCP 客户端列表中，而是作为 Reims-Go 的 stdio 插件运行。通过以下命令启动 JSON-RPC 通道：

```powershell
D:\Chrome Downloads\reims-go-v0.3.1-windows-amd64.exe plugin connect reims.agent mcp
```

### 可选：直接挂载到 MCP 客户端配置

```json
{
  "mcpServers": {
    "reims-agent": {
      "command": "D:\\Chrome Downloads\\reims-go-v0.3.1-windows-amd64.exe",
      "args": ["plugin", "connect", "reims.agent", "mcp"]
    }
  }
}
```

## 3. 常用 MCP 工具与资源

| 工具 / 资源 | 用途 | 关键参数 |
| :--- | :--- | :--- |
| `vm_list` | 列出虚拟机与状态（`state`、`phase`、`ssh_port`、`authorized`） | `{}` |
| `computer` | 桌面截图与键鼠操作（`screenshot`、`left_click`、`right_click`、`double_click`、`mouse_move`、`left_click_drag`、`scroll`、`key`、`type`、`wait`、`zoom`） | `{"vm": "builtin.driver.reims-macos:macos", "action": "screenshot"}` |
| `guest_exec` | 通过已信任的 SSH 执行终端命令（支持 AppleScript / shell） | `{"vm": "builtin.driver.reims-macos:macos", "command": "whoami && sw_vers"}` |
| `guest_put` / `guest_get` | SFTP 文件传输（限制在用户主目录，单文件 ≤ 64 MiB） | 见 `tools/list` |
| `reims://vm/builtin.driver.reims-macos:macos/screen` | 通过 `resources/read` 读取当前画面 JPEG（不依赖 `computer` 确认状态） | URI |

## 4. PowerShell 调用示例

```powershell
$exe = "D:\Chrome Downloads\reims-go-v0.3.1-windows-amd64.exe"
$init = '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"antigravity","version":"1.0"}}}'
$initialized = '{"jsonrpc":"2.0","method":"notifications/initialized","params":{}}'
$call = '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"vm_list","arguments":{}}}'

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $exe
$psi.Arguments = "plugin connect reims.agent mcp"
$psi.UseShellExecute = $false
$psi.RedirectStandardInput = $true
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.CreateNoWindow = $true

$p = [System.Diagnostics.Process]::Start($psi)
$p.StandardInput.WriteLine($init); $p.StandardInput.Flush()
$null = $p.StandardOutput.ReadLine()
$p.StandardInput.WriteLine($initialized); $p.StandardInput.Flush()
$p.StandardInput.WriteLine($call); $p.StandardInput.Flush()
$resp = $p.StandardOutput.ReadLine()
$p.StandardInput.Close()
if (-not $p.WaitForExit(3000)) { $p.Kill() }
Write-Output $resp
```

## 5. 常见踩坑与排查要点

1. **不要直接运行 `reims-agent.exe --help`**：它是 stdio 服务端，直接执行会挂起等待 JSON-RPC 输入。
2. **修改 `vm.toml` 后需在 Reims-Go 内彻底关机再启动**：仅在 macOS 系统内点“重新启动”不会让 QEMU 重新加载 `hostfwd` 端口转发或移除 `installer.img` 参数。
3. **截图分辨率**：`computer` 的 `screenshot` 默认返回缩放后尺寸（如 `1280x803`），点击/移动坐标基于最近一次截图的像素空间。
4. **若出现 `confirmation_required`（安装器阶段拦截）**：检查 `vm.toml` 中是否重新写入了 `installer = "installer.img"` 或 `.reims-go-install-guide.json` 是否存在；紧急只读查看画面可改用 `resources/read` 读取 `reims://vm/builtin.driver.reims-macos:macos/screen`。
5. **路径变更提醒**：若后续将 `reims-go-v0.3.1-windows-amd64.exe` 从 `D:\Chrome Downloads\` 移走，需同步更新本文件中的可执行文件路径。
