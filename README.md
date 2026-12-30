# openwrt-concord

专为 **OpenWrt / ImmortalWrt 25.12+**（同时兼容 24.10，`firewall4` / `nftables` / `apk` & `opkg` / `ucode`）打造的 **Concord (Rust)** 高性能透明代理服务与现代 LuCI 控制台，可直接作为 **标准 OpenWrt 编译 Feed 源** 接入固件构建，并特别针对 **MediaTek Filogic MT7981（双核 Cortex-A53 / 489MB RAM / 33MB 小闪存）** 路由器做了全链路调优。

---

## 一、作为 OpenWrt / ImmortalWrt 编译 Feed 源接入

本仓库采用标准 OpenWrt Feed 顶层包结构，包含以下可独立选择的软件包：

| 包名 | 说明 | 体积特点 | 适用设备 |
| :--- | :--- | :--- | :--- |
| `luci-app-concord` | 现代 LuCI JS 控制台与 `rpcd` 后端（自动依赖 `concord`） | ~80 KB (`all`) | 所有 OpenWrt 24.10 / 25.12 设备 |
| `luci-i18n-concord-zh-cn` | 简体中文语言包 | ~2 KB (`all`) | 中文界面用户 |
| `concord` | 核心服务、`init.d`、纯 `ucode` 分流引擎、`nftables` 透明代理规则 | ~35 KB (`all`) | 所有 OpenWrt 24.10 / 25.12 设备 |
| `concord-core` *(可选)* | 预编译官方 `concord` Linux musl 二进制（安装至 `/usr/bin/concord`） | ~32 MB (`aarch64` / `x86_64`) | **仅大闪存 / 软路由（>=64MB 可用闪存）勾选** |

### 1. 在本地或云编译固件中加入 Feed 源

在 OpenWrt / ImmortalWrt 源码根目录执行：

```sh
echo 'src-git concord https://github.com/ackd7/openwrt-concord.git;main' >> feeds.conf.default
./scripts/feeds update concord
./scripts/feeds install -a -p concord
make menuconfig
```

### 2. `make menuconfig` 勾选位置

- **必选**：`LuCI` -> `Applications` -> `luci-app-concord`（会自动勾选 `concord` 及其全部内核模块与 `ucode` 依赖）
- **可选（大闪存固件内置核心）**：`Network` -> `concord-core`
  - **MT7981 等 33MB 小闪存路由器请勿勾选 `concord-core`**，保持未选即可；刷机后默认采用 **`tmpfs` 内存运行模式**（`/tmp/concord/concord`，零占用 `/overlay`），开机自动校验并拉取核心。
  - 若设备闪存充裕并勾选了 `concord-core`，首次开机初始化会自动检测 `/usr/bin/concord` 并切换为 `persistent` 持久化模式，零手工配置。

### 3. 在 GitHub Actions 云编译（如 `diy-part1.sh` / `.config`）中集成

```sh
# diy-part1.sh
echo 'src-git concord https://github.com/ackd7/openwrt-concord.git;main' >> feeds.conf.default
```

```ini
# .config（小闪存 MT7981 推荐）
CONFIG_PACKAGE_luci-app-concord=y
CONFIG_PACKAGE_luci-i18n-concord-zh-cn=y

# 若为大闪存 / x86_64 / ARM64 软路由需要把二进制直接打进固件，再追加：
# CONFIG_PACKAGE_concord-core=y
```

### 4. 在 OpenWrt / ImmortalWrt SDK 中单独编译 `.apk` / `.ipk`

```sh
echo 'src-git concord https://github.com/ackd7/openwrt-concord.git;main' >> feeds.conf.default
./scripts/feeds update base luci concord
./scripts/feeds install luci-base
./scripts/feeds install -a -p concord
make defconfig
make package/feeds/concord/concord/compile V=s -j$(nproc)
make package/feeds/concord/luci-app-concord/compile V=s -j$(nproc)
# 可选（大闪存）：
# make package/feeds/concord/concord-core/compile V=s -j$(nproc)
```

---

## 二、核心特性

1. **零 `yq` 依赖的纯 `ucode` 分流与 Mihomo 特性引擎**
   - 直接使用 ImmortalWrt 25.12 内置的 `ucode` + `utpl` + `rpcd-mod-ucode`，不引入额外的 Go `yq`。
   - [mixin.uc](concord/files/ucode/mixin.uc) 支持可视化 **场景分流策略**（AIGC、流媒体、Google、Telegram、广告拦截、国内直连、默认兜底）、**直连/代理白名单**、**自定义分流规则**，并完整注入 OpenClash / Mihomo 经典优化项：
     - **域名嗅探 (`sniffer`)**：HTTP / TLS / QUIC 端口嗅探 + `force-dns-mapping` + `parse-pure-ip`，自动跳过 `Mijia Cloud`、`+.push.apple.com`、`+.ts.net`。
     - **状态持久化 (`profile`)**：`store-selected`（重启记忆手动所选节点）与 `store-fake-ip`（重启保留 Fake-IP 缓存不断流）。
     - **性能与 DNS 防污染**：`tcp-concurrent` 并发建连、`unified-delay` 统一延迟测速、`proxy-server-nameserver` 节点域名专用 DNS、以及 `fallback-filter`（`geoip: true, geoip-code: CN`）防污染回落过滤。
   - 启动前自动预拉取 `Country.mmdb` 与 `GeoSite.dat`，执行 `concord -t -c` 预检，等待控制端口就绪后再挂载 `nftables`，并支持 `SIGHUP` 热重载。
2. **小闪存路由器双模式核心管理与内存守护（MT7981 专属优化）**
   - **内存模式 (`tmpfs`, 默认)**：核心存放于 `/tmp/concord/concord`，零占用 `/overlay`，官方源下载强制 SHA256 校验与安全解包。
   - **持久化模式 (`/usr/bin/concord`)**：配合可选 `concord-core` 包或 [build-concord-lite.yml](.github/workflows/build-concord-lite.yml)（4 KiB 页面 jemalloc + UPX）使用。
   - 内置 `_RJEM_MALLOC_CONF=narenas:1,dirty_decay_ms:0,muzzy_decay_ms:0,tcache:false` 与 `--memory-watchdog --memory-limit`（默认 192 MB，可调/可关）双重内存保护。
3. **原生 `firewall4` / `nftables` 双栈透明代理与局域网设备控制**
   - 独立表 `table inet concord`，与 `fw4`、`miniupnpd`、`flow_offloading=0` 完全兼容。
   - 支持 **Redirect + TProxy（默认推荐）**、**Full TProxy**、**TUN（Rust 用户态 BBR 栈）** 及 **Core-Only（仅核心模式）**。
   - 内置 **Fake-IP Ping 劫持**（ICMP / ICMPv6 echo-request 重定向）与可选 **仅代理常见端口（绕过 BT/PT 高端口）**，默认放行保留网段、Tailscale `100.64.0.0/10` 与 UDP `41641 / 3478`，支持可选拦截 QUIC (UDP 443)、国内 IP 绕行及按局域网设备 IP/MAC 精确控制（fail-closed）。
4. **Caramel Mochi + Hallmark 规范 LuCI 控制台**
   - 6 大工作区：**总览 · 代理节点（含实时连接监控与一键断连） · 分流规则（含多订阅节点池与自定义策略组） · 配置订阅（按订阅独立开关定时更新 + Tsubasa 旁挂隧道管理） · 透明路由 · 日志诊断**。
   - 温暖焦糖奶油画布（支持浅/深色切换）、零原生 `<select>`（液态毛玻璃 Picker Sheet）、零闪烁原地 diff 轮询、通过本机 `ubus` 桥接 Concord Clash REST API，并支持按需开启局域网外部面板访问（Zashboard / MetaCubeXD）与一键复制连接凭据。
5. **Tsubasa / Yamabiko 抗丢包隧道旁挂集成（零魔改核心）**
   - 直接在线拉取或本地上传官方预编译 `yamabiko`（纯 `mode = "proxy"` SOCKS5 流模式，不建 TUN、不抢路由与 DNS）或 `tsubasa-client`（原生 UDP 隧道）二进制，支持 `tmpfs` 内存运行。
   - 通过 `procd` 以 `nogroup`（GID `65534`）独立运行，并在 `nftables`（`meta skgid 65534 return` + 服务端 IP 自动集合）与 `mixin.uc`（服务端域名/IP 自动直连与 `fake-ip-filter`）实现双层零回环防死循环。
   - 支持**自动识别并转译订阅中的 Tsubasa 节点**：同时兼容 Clash/Mihomo YAML 中的 `type: tsubasa` / `type: yamabiko` 节点与纯文本/Base64 `tsubasa://` 链接订阅，自动改写为本地 `socks5` 节点并按策略组引用优先级与并发上限（`max_sub_tunnels`，默认 `4`）错峰按需拉起旁挂进程。
   - 同时支持在 LuCI 一键粘贴解析 `tsubasa://` 分享链接手动新建隧道、环境变量安全注入密码（`TSUBASA_PASSWORD` 不落盘），启用的手动隧道以 `[Tsubasa] <名称>` 自动加入节点池。

---

## 三、已刷好固件的路由器一键安装

```sh
curl -fsSL https://raw.githubusercontent.com/ackd7/openwrt-concord/main/install.sh | sh
```

使用 GitHub 镜像加速：

```sh
curl -fsSL https://ghfast.top/https://raw.githubusercontent.com/ackd7/openwrt-concord/main/install.sh | sh -s -- --mirror https://ghfast.top
```

卸载清理：

```sh
curl -fsSL https://raw.githubusercontent.com/ackd7/openwrt-concord/main/uninstall.sh | sh
```

## 目录结构

```text
openwrt-concord/
├── concord/                         # OpenWrt 后端服务包 (all)
├── concord-core/                    # 可选 Concord Rust 核心二进制包 (aarch64 / x86_64)
├── luci-app-concord/                # 现代 LuCI JS 前端包 + zh_Hans 翻译 (all)
├── preview/index.html               # 本地静态交互预览页
├── install.sh / uninstall.sh        # 路由器一键安装 / 卸载脚本
└── .github/workflows/               # 基于标准 Feed 流程的 25.12 apk / 24.10 ipk 自动构建
```

## 开源协议

GPL-3.0-or-later
