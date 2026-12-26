# openwrt-concord

专为 **OpenWrt / ImmortalWrt 25.12+**（`firewall4` / `nftables` / `apk` / `ucode`）打造的 **Concord (Rust)** 高性能透明代理服务与现代 LuCI 控制台，特别针对 **MediaTek Filogic MT7981（双核 Cortex-A53 / 489MB RAM / 33MB 小闪存）** 路由器做了全链路调优。

## 核心特性

1. **零 `yq` 依赖的纯 `ucode` 架构**
   - 直接使用 ImmortalWrt 25.12 内置的 `ucode` + `utpl` + `rpcd-mod-ucode`，不引入额外的 Go `yq`（节省 ~10 MB 闪存）。
   - `mixin.uc` 按顶层 YAML 块安全注入运行时端口、DNS、外部控制、防环路标记与 TUN 参数，完整保留订阅中的 `proxies`、`proxy-groups`（含 Concord 原生 `smart` 组）、`rules` 与注释。
   - 启动前自动调用 `concord -t -c` 预检，并支持 `SIGHUP` 热重载。
2. **小闪存路由器双模式核心管理（MT7981 专属优化）**
   - **内存模式 (`tmpfs`, 默认)**：核心存放于 `/tmp/concord/concord`，零占用 `/overlay` 闪存；支持开机缺失时自动拉取官方 `concord-net/concord` Linux musl Release（带 SHA256 校验与可选 GitHub 镜像加速）。
   - **持久化模式 (`/usr/bin/concord`)**：适用于大闪存、外置存储或通过仓库自带 Workflow 构建的 4 KiB 页面 jemalloc + UPX 裁剪版核心。
   - 内置 `_RJEM_MALLOC_CONF=narenas:1,dirty_decay_ms:0,muzzy_decay_ms:0,tcache:false` 环境变量，释放空闲内存页以控制 489MB RAM 路由器常驻占用。
3. **原生 `firewall4` / `nftables` 双栈透明代理**
   - 独立表 `table inet concord`，与 `fw4`、`miniupnpd`、`flow_offloading=0` 完全兼容。
   - 支持 **Redirect + TProxy（默认推荐）**、**Full TProxy**、**TUN（Rust 用户态 BBR 栈）** 及 **Core-Only（仅内核模式）** 四种运行方式。
   - 默认放行保留网段、Tailscale `100.64.0.0/10` 及 UDP `41641 / 3478`，支持可选拦截 QUIC (UDP 443)、IPv4/IPv6 双栈 DNS 劫持与国内 IP 集合绕行。
   - 内置 PassWall 活跃表检测，未停用 PassWall 时在控制台主动提醒，支持先切 **Core-Only** 安全共存测试。
4. **Caramel Mochi + Hallmark 规范 LuCI 界面**
   - 温暖焦糖奶油画布（支持浅色/深色一键切换）、无边框桃色光晕卡片、焦糖实体 Hero 状态板、G2 连续圆角与弹簧触控反馈。
   - 全程**零原生 `<select>` 下拉框**（统一由毛玻璃 Picker Sheet 承载）、零闪烁原地 diff 轮询、完整键盘 `:focus-visible` 与 `prefers-reduced-motion` 支持。
   - 经由本机 `ubus luci.concord api` 桥接 Concord Clash REST API，在 LuCI 内即可切换代理组、测试节点延迟、管理订阅与编辑 YAML，无需向外网暴露控制密钥。

## 目录结构

```text
openwrt-concord/
├── concord/                         # OpenWrt 后端服务包 (init.d / ucode / nftables / scripts)
├── luci-app-concord/                # 现代 LuCI JS 前端包 (tokens.css / app.css / main.js / rpcd)
├── preview/index.html               # 本地静态交互预览页
├── install.sh                       # 路由器一键安装脚本
├── uninstall.sh                     # 路由器一键卸载脚本
└── .github/workflows/               # OpenWrt 25.12 apk / 24.10 ipk 与 ARM64 4K页核心构建工作流
```

## 快速安装（ImmortalWrt 25.12+）

在路由器 SSH 中执行：

```sh
curl -fsSL https://raw.githubusercontent.com/ackd7/openwrt-concord/main/install.sh | sh
```

如需通过 GitHub 镜像加速：

```sh
curl -fsSL https://ghfast.top/https://raw.githubusercontent.com/ackd7/openwrt-concord/main/install.sh | sh -s -- --mirror https://ghfast.top
```

安装完成后登录 LuCI，进入 **服务 → Concord**：
1. 在 **总览** 点击 **下载或更新核心**（自动拉取并校验 `aarch64-unknown-linux-musl` 核心至 `/tmp/concord/concord`）；
2. 在 **配置订阅** 添加订阅或新建本地 YAML 配置并选定启用；
3. 如路由器同时运行着 PassWall，建议先在 **透明路由** 将运行模式设为 **仅核心模式 (Core-Only)** 验证节点和分流，确认无误后再切换为透明代理模式。

## 开源协议

GPL-3.0-or-later
