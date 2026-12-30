'use strict';
'require view';
'require uci';
'require poll';
'require concord.api as api';

const ICONS = {
	brand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5"/><path d="M12 12v9"/><path d="M12 12L4 7.5"/></svg>',
	overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>',
	proxies: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="12" cy="18" r="3"/><path d="M8.5 7.5L11 15.5"/><path d="M15.5 7.5L13 15.5"/></svg>',
	shunt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>',
	profiles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>',
	routing: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
	logs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
	chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>',
	check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
	sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>',
	moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
	close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
};

const TABS = [
	{ id: 'overview', label: '总览', icon: ICONS.overview },
	{ id: 'proxies', label: '代理节点', icon: ICONS.proxies },
	{ id: 'shunt', label: '分流规则', icon: ICONS.shunt },
	{ id: 'profiles', label: '配置订阅', icon: ICONS.profiles },
	{ id: 'routing', label: '透明路由', icon: ICONS.routing },
	{ id: 'logs', label: '日志诊断', icon: ICONS.logs }
];

const PICKER_OPTIONS = {
	core_storage: [
		{ value: 'tmpfs', label: '内存运行 (tmpfs)', desc: '存放于 /tmp/concord/concord，零占用闪存，专为 MT7981 等 33MB 小闪存设计' },
		{ value: 'persistent', label: '闪存持久化 (/usr/bin)', desc: '存放于 /usr/bin/concord，适合大闪存、外置存储或裁剪压缩版核心' }
	],
	core_only: [
		{ value: '0', label: '透明代理模式', desc: '通过 nftables (fw4) 接管局域网与路由器流量及 DNS' },
		{ value: '1', label: '仅核心模式 (Core-Only)', desc: '仅开启本地混合代理端口，不写入 nftables，可与 PassWall 共存测试' }
	],
	tcp_mode: [
		{ value: 'redirect', label: 'Redirect (推荐)', desc: '内核 NAT 重定向 TCP，MT7981 双核负载最低' },
		{ value: 'tproxy', label: 'TProxy', desc: '完整透明代理 TCP，保留原始目标地址' },
		{ value: 'tun', label: 'TUN 虚拟网卡', desc: '使用 Concord Rust 用户态协议栈 (BBR)' },
		{ value: 'off', label: '关闭 TCP 劫持', desc: '不劫持 TCP 流量' }
	],
	udp_mode: [
		{ value: 'tproxy', label: 'TProxy (推荐)', desc: '完整透明代理 UDP，兼容游戏与语音' },
		{ value: 'tun', label: 'TUN 虚拟网卡', desc: '通过虚拟网卡转发 UDP 流量' },
		{ value: 'off', label: '关闭 UDP 劫持', desc: '不劫持 UDP 流量' }
	],
	dns_mode: [
		{ value: 'fake-ip', label: 'Fake-IP (推荐)', desc: '极速域名响应，零 DNS 泄露，自动过滤 Tailscale 与局域网域名' },
		{ value: 'redir-host', label: 'Redir-Host', desc: '返回真实解析 IP，适合对 Fake-IP 敏感的特殊环境' }
	],
	mode: [
		{ value: 'rule', label: '规则分流 (Rule)', desc: '按配置文件中的规则与 Smart/代理组分流' },
		{ value: 'global', label: '全局代理 (Global)', desc: '所有流量经 GLOBAL 策略组出站' },
		{ value: 'direct', label: '全局直连 (Direct)', desc: '所有流量直连出站' }
	],
	log_level: [
		{ value: 'silent', label: '静默 (silent)', desc: '不输出核心日志' },
		{ value: 'error', label: '仅错误 (error)', desc: '仅记录错误日志' },
		{ value: 'warning', label: '警告 (warning)', desc: '推荐用于路由器日常运行' },
		{ value: 'info', label: '信息 (info)', desc: '记录连接与规则命中详情' },
		{ value: 'debug', label: '调试 (debug)', desc: '排障使用，日志量较大' }
	],
	shunt_apply_mode: [
		{ value: 'prepend', label: '优先插入订阅前 (推荐)', desc: '将下方场景与自定义规则插入到原订阅 rules 最前面，未命中则回落订阅原规则' },
		{ value: 'override', label: '完全接管分流规则', desc: '忽略订阅自带 rules，完全由下方场景分流、白名单、自定义规则和默认兜底决定' }
	],
	lan_acl_mode: [
		{ value: 'all', label: '局域网全部设备走代理', desc: '默认对所有 LAN 客户端生效' },
		{ value: 'bypass', label: '排除以下设备（直连绕过）', desc: '列表中的 IP 或 MAC 跳过透明代理与 DNS 劫持' },
		{ value: 'only', label: '仅以下设备走代理', desc: '只有列表中的 IP 或 MAC 流量会被接管，其余设备全部直连' }
	],
	rule_type: [
		{ value: 'DOMAIN-SUFFIX', label: '域名后缀 (DOMAIN-SUFFIX)', desc: '匹配域名及其全部子域名，如 openai.com' },
		{ value: 'DOMAIN-KEYWORD', label: '域名关键词 (DOMAIN-KEYWORD)', desc: '域名包含指定关键词即命中，如 google' },
		{ value: 'DOMAIN', label: '精确域名 (DOMAIN)', desc: '仅匹配完全一致的主机名' },
		{ value: 'GEOSITE', label: '规则集合 (GEOSITE)', desc: '使用 GeoSite 分类，如 youtube / cn / openai' },
		{ value: 'IP-CIDR', label: 'IPv4 网段 (IP-CIDR)', desc: '如 1.1.1.1/32 或 192.168.10.0/24' },
		{ value: 'IP-CIDR6', label: 'IPv6 网段 (IP-CIDR6)', desc: '如 240e::/16' },
		{ value: 'GEOIP', label: '国家 IP 库 (GEOIP)', desc: '如 CN / US / JP / telegram' },
		{ value: 'DST-PORT', label: '目标端口 (DST-PORT)', desc: '按目标端口分流，如 22 或 443' }
	],
	sub_update_cron: [
		{ value: '30 3 * * *', label: '每天 03:30', desc: '凌晨低峰期每日自动拉取（Cron: 30 3 * * *）' },
		{ value: '0 4 * * *', label: '每天 04:00', desc: '每日凌晨 4 点自动拉取（Cron: 0 4 * * *）' },
		{ value: '0 0 * * *', label: '每天 00:00', desc: '每日零点自动拉取（Cron: 0 0 * * *）' },
		{ value: '0 */12 * * *', label: '每 12 小时', desc: '每半天自动更新一次（Cron: 0 */12 * * *）' },
		{ value: '0 */6 * * *', label: '每 6 小时', desc: '高频订阅适用（Cron: 0 */6 * * *）' },
		{ value: '30 3 * * 1', label: '每周一 03:30', desc: '每周一凌晨更新一次（Cron: 30 3 * * 1）' },
		{ value: '30 3 * * 0', label: '每周日 03:30', desc: '每周日凌晨更新一次（Cron: 30 3 * * 0）' },
		{ value: '__custom__', label: '自定义 Cron 表达式...', desc: '手动输入标准 5 段 Cron（分 时 日 月 周）' }
	],
	profile_mode: [
		{ value: 'pool', label: '多订阅节点池 + 自建策略组（类 PassWall / daed）', desc: '订阅仅用于拉取节点，忽略机场自带策略组与规则；可混编多订阅并自由创建策略组与分流' },
		{ value: 'profile', label: '传统单订阅整包模式', desc: '启用单个订阅或本地 YAML 配置文件，保留其原有策略组与规则（可叠加分流覆写）' }
	],
	group_type: [
		{ value: 'select', label: '手动选择 (select)', desc: '自由切换节点或嵌套其他策略组，支持持久化选中项' },
		{ value: 'url-test', label: '自动测速最快 (url-test)', desc: '按间隔自动探测延迟并选最快节点（类似 PassWall leastPing）' },
		{ value: 'fallback', label: '故障转移 (fallback)', desc: '按先后顺序优先走主节点，不可用时自动切到后续兜底节点' },
		{ value: 'load-balance', label: '负载均衡 (load-balance)', desc: '按哈希或轮询将连接分散至多个节点' }
	],
	lb_strategy: [
		{ value: 'consistent-hashing', label: '一致性哈希 (consistent-hashing)', desc: '同一目标站固定落到同一节点，减少风控与跳 IP' },
		{ value: 'round-robin', label: '轮询 (round-robin)', desc: '按顺序轮流分配连接' }
	],
	core_repo: [
		{ value: 'ackd7/concord', label: 'ackd7/concord（原生支持 Tsubasa v2，默认推荐）', desc: '自维护 Concord Rust 分支，内核原生实现 Tsubasa v2、ML-KEM-768、QUIC 伪装与 tsubasa:// 链接' },
		{ value: 'concord-net/concord', label: 'concord-net/concord（上游官方原版）', desc: '上游官方仓库，Tsubasa 节点会自动回退为 Yamabiko 旁挂运行' }
	],
	tsubasa_engine: [
		{ value: 'auto', label: '自动优先原生核心（推荐）', desc: '检测到核心支持 Tsubasa 时零内存直连运行；遇 FakeTCP / look=tls 或旧核心自动回退 Yamabiko 旁挂' },
		{ value: 'native', label: '强制核心原生直连 (type: tsubasa)', desc: '全部标准 UDP / QUIC 节点由 Concord 内核直接拨号，不启动任何旁挂进程' },
		{ value: 'sidecar', label: '强制 Yamabiko 旁挂模式', desc: '保留独立 Yamabiko 进程（适合需要多出口并发或 FakeTCP 传输的场景）' }
	],
	tsubasa_hello: [
		{ value: '', label: '默认握手', desc: '标准 QUIC 伪装握手参数' },
		{ value: 'browser', label: 'browser（浏览器独立 X25519 密钥共享）', desc: '适用于 Tsubasa 服务端 >= 312.25，拟真浏览器 QUIC ClientHello' }
	],
	tsubasa_storage: [
		{ value: 'tmpfs', label: '内存模式 (/tmp/concord，推荐)', desc: '不占用路由器闪存，约占 17MB 内存，重启后自动拉取或手动上传' },
		{ value: 'persistent', label: '闪存持久化 (/usr/bin)', desc: '永久保存至路由器闪存，需确保 /overlay 可用空间大于 35MB' }
	],
	tsubasa_mode: [
		{ value: 'native_core', label: 'Concord 原生出站（零额外内存，推荐）', desc: '由 ackd7/concord Rust 内核直接承载 type: tsubasa，不占用旁挂内存；旧核心会自动回退 Yamabiko' },
		{ value: 'yamabiko_socks', label: 'Yamabiko 旁挂代理（自动适配）', desc: '支持多出口与 FakeTCP；在自动引擎下若核心支持原生且参数兼容也会优先直连' },
		{ value: 'udp_tunnel', label: '原生 UDP 隧道 (tsubasa-client)', desc: '本地 UDP 端口转发，适合配合 WireGuard / Hysteria2 / TUIC 链路加速' }
	],
	tsubasa_transport: [
		{ value: 'udp', label: 'UDP（标准模式，延迟最低）', desc: '原生多路径 UDP 传输 + FEC 抗丢包' },
		{ value: 'faketcp', label: 'FakeTCP（穿透 UDP 限速/阻断）', desc: '将报文封装为伪 TCP 报文，绕过运营商 UDP QoS' },
		{ value: 'faketcp-auto', label: 'FakeTCP Auto（自动探测回退）', desc: '优先尝试 UDP，遇阻断自动切换 FakeTCP' }
	],
	tsubasa_look: [
		{ value: '', label: '默认 Obfs 混淆（推荐）', desc: '内置流加密混淆，零固定协议指纹' },
		{ value: 'quic', label: 'QUIC / HTTP3 伪装', desc: '将外层报文伪装为标准 QUIC 连接' },
		{ value: 'tls', label: 'TLS 1.3 伪装', desc: '将外层报文伪装为标准 TLS 握手与记录层' }
	],
	tsubasa_paths: [
		{ value: '1', label: '1 条路径', desc: '单路低开销，适合轻度丢包网络' },
		{ value: '2', label: '2 条路径', desc: '双路并发抗抖动，内存与带宽开销均衡' },
		{ value: '4', label: '4 条路径（默认推荐）', desc: '四路并发与动态选路，显著改善晚高峰丢包' },
		{ value: '8', label: '8 条路径', desc: '高并发多路冗余，适合极端弱网环境' }
	],
	tsubasa_max_sub: [
		{ value: '2', label: '最多 2 条并发（低内存 ~40MB）', desc: '适合小内存路由器，仅拉起优先级最高的 2 条订阅 Tsubasa 节点' },
		{ value: '4', label: '最多 4 条并发（推荐 ~80MB）', desc: 'MT7981 489MB 内存推荐默认值，错峰启动防止握手峰值' },
		{ value: '8', label: '最多 8 条并发（大内存推荐）', desc: '适合 1GB+ 内存设备或软路由' },
		{ value: '16', label: '最多 16 条并发（高配软路由）', desc: '不限制常见订阅中的 Tsubasa 节点数量' },
		{ value: '0', label: '关闭订阅自动拉起 (0)', desc: '订阅节点仍转译避免报错，但不自动启动旁挂进程' }
	]
};

function fmtKB(kb) {
	const n = Number(kb) || 0;
	if (n <= 0) return '0 MB';
	if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + ' GB';
	if (n >= 1024) return (n / 1024).toFixed(1) + ' MB';
	return n + ' KB';
}

function fmtBytes(b) {
	const n = Number(b) || 0;
	if (n >= 1048576) return (n / 1048576).toFixed(2) + ' MB';
	if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
	return n + ' B';
}

function fmtUptime(s) {
	const sec = Math.max(0, Math.floor(Number(s) || 0));
	if (sec === 0) return '未运行';
	const d = Math.floor(sec / 86400);
	const h = Math.floor((sec % 86400) / 3600);
	const m = Math.floor((sec % 3600) / 60);
	if (d > 0) return d + '天 ' + h + '小时';
	if (h > 0) return h + '小时 ' + m + '分';
	return m + '分 ' + (sec % 60) + '秒';
}

function injectStyles() {
	const base = (typeof L !== 'undefined' && L.resource) ? L.resource('concord') : '/luci-static/resources/concord';
	const ver = '?v=20261230a';
	if (!document.getElementById('concord-tokens-css')) {
		const l1 = document.createElement('link');
		l1.id = 'concord-tokens-css';
		l1.rel = 'stylesheet';
		l1.href = base + '/tokens.css' + ver;
		document.head.appendChild(l1);
	}
	if (!document.getElementById('concord-app-css')) {
		const l2 = document.createElement('link');
		l2.id = 'concord-app-css';
		l2.rel = 'stylesheet';
		l2.href = base + '/app.css' + ver;
		document.head.appendChild(l2);
	}
}

const BOOLEAN_PROPS = {
	disabled: 'disabled',
	readonly: 'readOnly',
	readOnly: 'readOnly',
	checked: 'checked',
	selected: 'selected',
	hidden: 'hidden'
};

function el(tag, attrs, children) {
	const node = document.createElement(tag);
	if (attrs) {
		for (const [k, v] of Object.entries(attrs)) {
			if (v == null) continue;
			if (k === 'className') node.className = v;
			else if (k === 'innerHTML') node.innerHTML = v;
			else if (k === 'textContent') node.textContent = v;
			else if (k === 'value') node.value = String(v);
			else if (Object.prototype.hasOwnProperty.call(BOOLEAN_PROPS, k)) node[BOOLEAN_PROPS[k]] = !!v;
			else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
			else if (k === 'dataset') Object.assign(node.dataset, v);
			else node.setAttribute(k, v);
		}
	}
	if (children) {
		const arr = Array.isArray(children) ? children : [children];
		for (const c of arr) {
			if (c == null) continue;
			node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
		}
	}
	return node;
}

function optionLabel(listKey, value) {
	const list = PICKER_OPTIONS[listKey] || [];
	const hit = list.find((o) => String(o.value) === String(value));
	return hit ? hit.label : String(value || '未设置');
}

return view.extend({
	handleSaveApply: null,
	handleSave: null,
	handleReset: null,

	load: function() {
		injectStyles();
		return Promise.all([
			uci.load('concord'),
			api.status().catch(() => null),
			api.listProfiles().catch(() => ({ profile_mode: 'profile', active: '', files: [], subscriptions: [] })),
			api.profileGroups().catch(() => ({ groups: [] })),
			api.poolNodes().catch(() => ({ profile_mode: 'profile', sources: [], nodes: [], groups: [], exclude_nodes: [] })),
			api.tsubasaStatus().catch(() => ({ bin_storage: 'tmpfs', auto_download: true, yamabiko: {}, client: {}, tunnels: [] }))
		]);
	},

	render: function(data) {
		const initialStatus = data[1] || {};
		const initialProfiles = data[2] || { profile_mode: 'profile', active: '', files: [], subscriptions: [] };
		const initialGroups = (data[3] && Array.isArray(data[3].groups)) ? data[3].groups : [];
		const initialPool = data[4] || { profile_mode: 'profile', sources: [], nodes: [], groups: [], exclude_nodes: [] };
		const initialTsubasa = data[5] || { bin_storage: 'tmpfs', auto_download: true, yamabiko: {}, client: {}, tunnels: [] };

		const state = {
			tab: this.getInitialTab(),
			theme: localStorage.getItem('concord_theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
			status: initialStatus,
			profileMode: uci.get('concord', 'config', 'profile_mode') || initialProfiles.profile_mode || 'profile',
			profiles: initialProfiles,
			profileGroups: initialGroups,
			pool: initialPool,
			tsubasa: initialTsubasa,
			proxies: null,
			proxiesLoading: false,
			proxiesError: '',
			groupDelayCache: {},
			connections: null,
			connectionsLoading: false,
			connectionsError: '',
			connFilter: '',
			selectedGroup: '',
			logTab: 'app',
			editorKind: 'mixin',
			editorName: '',
			editorDirty: false,
			busy: false
		};

		const refs = {};
		const pickerValueSpans = {};
		const root = el('div', { className: 'concord-app', 'data-theme': state.theme });

		// Toast helper
		const toast = el('div', { className: 'cd-toast', role: 'status', 'aria-live': 'polite' });
		let toastTimer = null;
		const showToast = (msg) => {
			toast.textContent = msg;
			toast.classList.add('is-visible');
			clearTimeout(toastTimer);
			toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2800);
		};

		// Custom Frosted Liquid-Glass Picker Sheet (replaces every native <select>)
		const sheetTitle = el('h3', { className: 'cd-sheet-title' });
		const sheetOptions = el('div', { className: 'cd-sheet-options' });
		let sheetReturnFocus = null;
		const closeSheet = () => {
			const wasOpen = sheetBackdrop.classList.contains('is-open');
			sheetBackdrop.classList.remove('is-open');
			sheetBackdrop.setAttribute('aria-hidden', 'true');
			if (wasOpen && sheetReturnFocus && typeof sheetReturnFocus.focus === 'function') sheetReturnFocus.focus();
			sheetReturnFocus = null;
		};
		const sheetBackdrop = el('div', {
			className: 'cd-sheet-backdrop',
			'aria-hidden': 'true',
			onClick: (ev) => { if (ev.target === sheetBackdrop) closeSheet(); }
		}, [
			el('div', { className: 'cd-sheet', role: 'dialog', 'aria-modal': 'true' }, [
				el('div', { className: 'cd-sheet-head' }, [
					sheetTitle,
					el('button', {
						type: 'button',
						className: 'cd-btn cd-btn-icon',
						'aria-label': '关闭选择器',
						innerHTML: ICONS.close,
						onClick: closeSheet
					})
				]),
				sheetOptions
			])
		]);

		const openPicker = (title, options, currentValue, onSelect) => {
			sheetReturnFocus = document.activeElement || null;
			sheetTitle.textContent = title;
			sheetOptions.innerHTML = '';
			for (const opt of options) {
				const selected = String(opt.value) === String(currentValue);
				const btn = el('button', {
					type: 'button',
					className: 'cd-sheet-opt' + (selected ? ' is-selected' : ''),
					onClick: () => {
						closeSheet();
						onSelect(opt.value, opt.label);
					}
				}, [
					el('span', null, [
						el('span', { className: 'cd-sheet-opt-label', textContent: opt.label }),
						opt.desc ? el('span', { className: 'cd-sheet-opt-desc', textContent: opt.desc }) : null
					]),
					selected ? el('span', { innerHTML: ICONS.check }) : null
				]);
				sheetOptions.appendChild(btn);
			}
			sheetBackdrop.classList.add('is-open');
			sheetBackdrop.setAttribute('aria-hidden', 'false');
			const focusTarget = sheetOptions.querySelector('.cd-sheet-opt.is-selected') || sheetOptions.querySelector('.cd-sheet-opt');
			if (focusTarget) focusTarget.focus();
		};

		let closeGroupModal = () => {};
		let closeTsubasaModal = () => {};
		let closeTsubasaLogModal = () => {};
		const onDocumentKeydown = (ev) => {
			if (sheetBackdrop.classList.contains('is-open')) {
				if (ev.key === 'Escape') {
					ev.preventDefault();
					closeSheet();
					return;
				}
				if (ev.key === 'Tab') {
					const focusables = Array.from(sheetBackdrop.querySelectorAll('button:not([disabled])'));
					if (focusables.length === 0) return;
					const first = focusables[0];
					const last = focusables[focusables.length - 1];
					if (ev.shiftKey && document.activeElement === first) {
						ev.preventDefault();
						last.focus();
					} else if (!ev.shiftKey && document.activeElement === last) {
						ev.preventDefault();
						first.focus();
					}
				}
				return;
			}
			if (ev.key === 'Escape') {
				closeTsubasaLogModal();
				closeTsubasaModal();
				closeGroupModal();
			}
		};
		document.addEventListener('keydown', onDocumentKeydown);

		// Theme toggle button
		const themeBtn = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-icon',
			'aria-label': '切换明暗主题',
			innerHTML: state.theme === 'dark' ? ICONS.sun : ICONS.moon,
			onClick: () => {
				state.theme = state.theme === 'dark' ? 'light' : 'dark';
				root.setAttribute('data-theme', state.theme);
				themeBtn.innerHTML = state.theme === 'dark' ? ICONS.sun : ICONS.moon;
				localStorage.setItem('concord_theme', state.theme);
			}
		});

		// Top bar
		const topbar = el('header', { className: 'cd-topbar' }, [
			el('div', { className: 'cd-brand' }, [
				el('div', { className: 'cd-brand-mark', innerHTML: ICONS.brand }),
				el('div', null, [
					el('h1', { className: 'cd-brand-title', textContent: 'Concord' }),
					el('p', { className: 'cd-brand-sub', textContent: 'Rust 高性能代理核心控制台 (ImmortalWrt 25.12)' })
				])
			]),
			el('div', { className: 'cd-topbar-actions' }, [themeBtn])
		]);

		// Navigation Dock (no dots next to tab labels)
		const navButtons = {};
		const panels = {};
		const switchTab = (tabId) => {
			state.tab = tabId;
			if (window.location.hash !== '#' + tabId) {
				history.replaceState(null, '', '#' + tabId);
			}
			for (const t of TABS) {
				const active = t.id === tabId;
				navButtons[t.id].setAttribute('aria-selected', active ? 'true' : 'false');
				panels[t.id].classList.toggle('is-active', active);
			}
			if (tabId === 'proxies') {
				loadProxies();
				loadConnections(false);
			}
			if (tabId === 'shunt') {
				refreshPoolData();
				refreshProfileGroups();
			}
			if (tabId === 'profiles') {
				refreshProfiles();
				refreshPoolData();
				refreshTsubasa();
			}
			if (tabId === 'logs') refreshLogs();
		};

		const navDock = el('nav', { className: 'cd-nav-dock', role: 'tablist', 'aria-label': 'Concord 功能导航' },
			TABS.map((t) => {
				const btn = el('button', {
					type: 'button',
					role: 'tab',
					className: 'cd-nav-tab',
					'aria-selected': state.tab === t.id ? 'true' : 'false',
					onClick: () => switchTab(t.id)
				}, [
					el('span', { innerHTML: t.icon }),
					el('span', { textContent: t.label })
				]);
				navButtons[t.id] = btn;
				return btn;
			})
		);

		// Conflict notice banner
		refs.conflictBanner = el('div', { className: 'cd-banner', hidden: true });

		// ==================== PANEL 1: OVERVIEW ====================
		refs.heroFigure = el('p', { className: 'cd-hero-figure', textContent: '检测中' });
		refs.heroMeta = el('p', { className: 'cd-hero-meta', textContent: '正在获取 Concord 核心状态' });
		refs.heroPill = el('span', { className: 'cd-hero-pill', textContent: '等待状态' });

		const runService = async (action, label) => {
			if (state.busy) return;
			state.busy = true;
			showToast('正在执行：' + label);
			try {
				if (action === 'start') {
					uci.set('concord', 'config', 'enabled', '1');
					await uci.save();
					await uci.apply();
				} else if (action === 'stop') {
					uci.set('concord', 'config', 'enabled', '0');
					await uci.save();
					await uci.apply();
				}
				const res = await api.serviceAction(action);
				showToast(res && res.ok ? label + '成功' : label + '返回异常，请检查日志');
				await refreshStatus();
			} catch (err) {
				showToast(label + '失败：' + (err.message || err));
			} finally {
				state.busy = false;
			}
		};

		refs.btnStart = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-surface',
			textContent: '启动服务',
			onClick: () => runService('start', '启动服务')
		});
		refs.btnReload = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-surface',
			textContent: '热重载 (SIGHUP)',
			onClick: () => runService('reload', '热重载')
		});
		refs.btnStop = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-danger',
			textContent: '停止服务',
			onClick: () => runService('stop', '停止服务')
		});
		refs.btnTest = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-surface',
			textContent: '校验配置 (-t)',
			onClick: async () => {
				showToast('正在调用 concord -t 校验配置');
				const r = await api.testProfile();
				if (r && r.ok) {
					const warns = (r.result && r.result.warnings) ? r.result.warnings.length : 0;
					showToast('校验通过（提示条目：' + warns + '）');
				} else {
					const msg = (r && r.result && r.result.error) || (r && r.raw) || '校验失败';
					showToast('校验未通过：' + String(msg).slice(0, 80));
				}
			}
		});

		const heroSlab = el('section', { className: 'cd-hero-slab', 'aria-label': '核心运行状态' }, [
			el('div', { className: 'cd-hero-top' }, [
				el('div', { className: 'cd-hero-state-wrap' }, [
					refs.heroFigure,
					refs.heroMeta
				]),
				refs.heroPill
			]),
			el('div', { className: 'cd-hero-divider' }),
			el('div', { className: 'cd-hero-actions' }, [
				refs.btnStart,
				refs.btnReload,
				refs.btnStop,
				refs.btnTest
			])
		]);

		// 4 Real-time stat cards (strictly real values, updated in place)
		refs.statRss = el('p', { className: 'cd-stat-value', textContent: '--' });
		refs.statPid = el('p', { className: 'cd-stat-sub', textContent: 'PID --' });
		refs.statCoreVer = el('p', { className: 'cd-stat-value', textContent: '--' });
		refs.statCorePath = el('p', { className: 'cd-stat-sub', textContent: '--' });
		refs.statOverlay = el('p', { className: 'cd-stat-value', textContent: '--' });
		refs.statTmpfs = el('p', { className: 'cd-stat-sub', textContent: '--' });
		refs.statHijack = el('p', { className: 'cd-stat-value', textContent: '--' });
		refs.statProfile = el('p', { className: 'cd-stat-sub', textContent: '--' });

		const statsGrid = el('section', { className: 'cd-grid-4', 'aria-label': '系统与核心指标' }, [
			el('div', { className: 'cd-card' }, [
				el('p', { className: 'cd-stat-label', textContent: '核心常驻内存' }),
				refs.statRss,
				refs.statPid
			]),
			el('div', { className: 'cd-card' }, [
				el('p', { className: 'cd-stat-label', textContent: 'Concord 核心' }),
				refs.statCoreVer,
				refs.statCorePath
			]),
			el('div', { className: 'cd-card' }, [
				el('p', { className: 'cd-stat-label', textContent: '闪存可用空间' }),
				refs.statOverlay,
				refs.statTmpfs
			]),
			el('div', { className: 'cd-card' }, [
				el('p', { className: 'cd-stat-label', textContent: '流量接管方式' }),
				refs.statHijack,
				refs.statProfile
			])
		]);

		// Core Binary Manager Card
		refs.customCoreUrl = el('input', {
			type: 'url',
			className: 'cd-input',
			placeholder: '留空自动拉取所选仓库最新 Release（默认 ackd7/concord），或填自定义下载链接'
		});
		refs.coreUploadMeta = el('span', { className: 'cd-upload-meta', textContent: '' });
		refs.coreProgressFill = el('div', { className: 'cd-progress-fill' });
		refs.coreProgressBar = el('div', { className: 'cd-progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, [
			refs.coreProgressFill
		]);
		refs.coreUploadStatus = el('div', { className: 'cd-upload-status', hidden: true }, [
			refs.coreUploadMeta,
			refs.coreProgressBar
		]);
		const setUploadProgress = (pct) => {
			const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
			refs.coreProgressFill.style.transform = 'scaleX(' + (clamped / 100) + ')';
			refs.coreProgressBar.setAttribute('aria-valuenow', String(clamped));
		};
		refs.coreFileInput = el('input', {
			type: 'file',
			hidden: true,
			accept: '.gz,.tgz,.bin,application/gzip,application/octet-stream,*',
			onChange: async () => {
				const file = refs.coreFileInput.files && refs.coreFileInput.files[0];
				refs.coreFileInput.value = '';
				if (!file) return;
				if (file.size === 0) {
					showToast('所选文件为空');
					return;
				}
				refs.coreUploadBtn.disabled = true;
				refs.coreDlBtn.disabled = true;
				refs.coreUploadBtn.setAttribute('aria-busy', 'true');
				refs.coreUploadStatus.hidden = false;
				setUploadProgress(0);
				refs.coreUploadMeta.textContent = '准备上传：' + file.name + ' (' + fmtBytes(file.size) + ')';
				try {
					await api.uploadCoreFile(file, (pct, loaded, total) => {
						setUploadProgress(pct);
						refs.coreUploadMeta.textContent = '正在上传 ' + file.name + '：' + pct + '% (' + fmtBytes(loaded) + ' / ' + fmtBytes(total) + ')';
					});
					setUploadProgress(100);
					refs.coreUploadMeta.textContent = '上传完成，正在解压并校验核心架构 (--version)...';
					const res = await api.installUploadedCore(file.name);
					if (res && res.ok) {
						refs.coreUploadMeta.textContent = '本地核心安装成功：' + (res.output || '完成');
						showToast('本地核心就绪：' + (res.output || '完成') + (state.status.running ? '（重启服务后生效）' : ''));
						await refreshStatus(true);
						if (typeof refreshTsubasa === 'function') await refreshTsubasa();
					} else {
						const errTxt = (res && res.output) || '安装失败，请检查文件格式与 CPU 架构';
						refs.coreUploadMeta.textContent = '安装失败：' + errTxt;
						showToast('本地核心安装失败：' + errTxt.slice(0, 90));
					}
				} catch (err) {
					const em = (err && err.message) || String(err);
					refs.coreUploadMeta.textContent = '上传出错：' + em;
					showToast('上传失败：' + em.slice(0, 90));
				} finally {
					refs.coreUploadBtn.disabled = false;
					refs.coreDlBtn.disabled = false;
					refs.coreUploadBtn.removeAttribute('aria-busy');
				}
			}
		});
		refs.coreUploadBtn = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-sand',
			textContent: '本地上传核心',
			onClick: () => refs.coreFileInput.click()
		});
		refs.coreDlBtn = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-primary',
			textContent: '下载或更新核心',
			onClick: async () => {
				refs.coreDlBtn.disabled = true;
				refs.coreUploadBtn.disabled = true;
				refs.coreDlBtn.setAttribute('aria-busy', 'true');
				showToast('正在下载 Concord 核心并校验 SHA256');
				try {
					const res = await api.downloadCore(refs.customCoreUrl.value.trim());
					showToast(res && res.ok ? '核心就绪：' + (res.output || '完成') : '下载失败：' + (res && res.output ? res.output.slice(0, 90) : '请检查网络或镜像'));
					await refreshStatus(true);
					if (typeof refreshTsubasa === 'function') await refreshTsubasa();
				} catch (err) {
					showToast('下载出错：' + (err.message || err));
				} finally {
					refs.coreDlBtn.disabled = false;
					refs.coreUploadBtn.disabled = false;
					refs.coreDlBtn.removeAttribute('aria-busy');
				}
			}
		});

		const coreManagerCard = el('section', { className: 'cd-card' }, [
			el('div', { className: 'cd-card-head' }, [
				el('div', null, [
					el('h2', { className: 'cd-card-title', textContent: '核心二进制管理' }),
					el('p', { className: 'cd-card-desc', textContent: '默认对接 ackd7/concord（原生内置 Tsubasa v2 出站），支持在线拉取或本地上传二进制 / .tar.gz / .gz 包并自动探测协议能力。' })
				]),
				refs.coreCapBadge = el('span', { className: 'cd-badge', textContent: '检测中' })
			]),
			el('div', { className: 'cd-form-inline' }, [
				refs.customCoreUrl,
				el('div', { className: 'cd-chip-row' }, [
					refs.coreDlBtn,
					refs.coreUploadBtn,
					refs.coreFileInput
				])
			]),
			refs.coreUploadStatus
		]);

		panels.overview = el('div', { className: 'cd-panel' + (state.tab === 'overview' ? ' is-active' : '') }, [
			heroSlab,
			statsGrid,
			coreManagerCard
		]);

		// ==================== PANEL 2: PROXIES ====================
		refs.proxyModeChips = el('div', { className: 'cd-chip-row' });
		const modeDefs = [
			{ id: 'rule', label: '规则分流' },
			{ id: 'global', label: '全局代理' },
			{ id: 'direct', label: '全局直连' }
		];
		const modeChipEls = {};
		for (const m of modeDefs) {
			const chip = el('button', {
				type: 'button',
				className: 'cd-chip',
				'aria-pressed': 'false',
				textContent: m.label,
				onClick: async () => {
					const r = await api.clashApi('PATCH', '/configs', '', JSON.stringify({ mode: m.id }));
					if (r && r.ok) {
						syncModeUi(m.id);
						try {
							uci.set('concord', 'core', 'mode', m.id);
							await uci.save();
							await uci.apply();
						} catch (err) {
							showToast('已切换模式，但保存 UCI 失败：' + ((err && err.message) || err));
							return;
						}
						showToast('已切换为' + m.label);
					} else {
						showToast('切换模式失败（HTTP ' + ((r && r.status) || 0) + '），请确认核心正在运行');
					}
				}
			});
			modeChipEls[m.id] = chip;
			refs.proxyModeChips.appendChild(chip);
		}

		refs.groupTabs = el('div', { className: 'cd-chip-row' });
		refs.proxyBody = el('div', { className: 'cd-card-stack' });
		refs.connSection = el('div', { className: 'cd-card-stack' });
		refs.connSummary = el('div', { className: 'cd-chip-row' });
		refs.connFilterInput = el('input', {
			type: 'text',
			className: 'cd-input',
			placeholder: '按主机名、来源 IP、命中规则或出站节点筛选连接',
			onInput: () => {
				state.connFilter = refs.connFilterInput.value.trim().toLowerCase();
				renderConnectionsView();
			}
		});
		refs.connTbody = el('tbody');
		refs.connStateWrap = el('div');

		refs.btnTestGroup = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-sand cd-btn-sm',
			textContent: '测当前组延迟',
			onClick: async () => {
				if (!state.selectedGroup) return;
				const gname = state.selectedGroup;
				refs.btnTestGroup.disabled = true;
				showToast('正在测试代理组延迟：' + gname + '（大分组并发 10 路，请稍候）');
				try {
					const r = await api.clashApi('GET', '/group/' + encodeURIComponent(gname) + '/delay', 'timeout=3000&url=https://www.gstatic.com/generate_204', '');
					if (r && r.ok) {
						const map = (r.data && typeof r.data === 'object') ? r.data : {};
						const all = (state.proxies && state.proxies.proxies) || {};
						const curGrp = all[gname];
						const members = (curGrp && Array.isArray(curGrp.all)) ? curGrp.all : [];
						let okCnt = 0;
						for (const mn of members) {
							const d = Number(map[mn]);
							if (d > 0) {
								state.groupDelayCache[mn] = d;
								okCnt++;
							} else {
								state.groupDelayCache[mn] = 0;
							}
						}
						await loadProxies();
						const failCnt = Math.max(0, members.length - okCnt);
						showToast(gname + ' 测速完成：可用 ' + okCnt + '，超时 ' + failCnt);
					} else {
						const detail = (r && r.data && (r.data.message || r.data.error)) || (r && r.raw) || '';
						showToast('测速失败（HTTP ' + ((r && r.status) || 0) + '）' + (detail ? '：' + String(detail).slice(0, 80) : ''));
					}
				} catch (err) {
					showToast('测速失败：' + ((err && err.message) || err));
				} finally {
					refs.btnTestGroup.disabled = false;
				}
			}
		});

		const renderProxiesView = () => {
			refs.proxyBody.innerHTML = '';
			if (!state.status.running) {
				refs.groupTabs.innerHTML = '';
				refs.proxyBody.appendChild(el('div', { className: 'cd-state-box' }, [
					el('h3', { className: 'cd-state-title', textContent: 'Concord 核心尚未运行' }),
					el('p', { className: 'cd-state-desc', textContent: '启动核心后，这里会通过本机 ubus 安全桥接 Concord Clash REST API，直接展示策略组、Smart 自动选路与实时节点延迟。' }),
					el('button', {
						type: 'button',
						className: 'cd-btn cd-btn-primary',
						textContent: '前往总览启动',
						onClick: () => switchTab('overview')
					})
				]));
				return;
			}
			if (state.proxiesLoading && !state.proxies) {
				refs.proxyBody.appendChild(el('div', { className: 'cd-card-stack' }, [
					el('div', { className: 'cd-skel' }),
					el('div', { className: 'cd-skel' }),
					el('div', { className: 'cd-skel' })
				]));
				return;
			}
			if (state.proxiesError) {
				refs.proxyBody.appendChild(el('div', { className: 'cd-state-box' }, [
					el('h3', { className: 'cd-state-title', textContent: '无法连接到外部控制接口' }),
					el('p', { className: 'cd-state-desc', textContent: state.proxiesError }),
					el('button', {
						type: 'button',
						className: 'cd-btn cd-btn-sand',
						textContent: '重试拉取',
						onClick: loadProxies
					})
				]));
				return;
			}

			const all = (state.proxies && state.proxies.proxies) || {};
			const groupTypes = ['Selector', 'URLTest', 'Fallback', 'LoadBalance', 'Smart', 'Relay'];
			const groups = Object.values(all).filter((p) => p && Array.isArray(p.all) && groupTypes.includes(p.type));
			if (groups.length === 0) {
				refs.proxyBody.appendChild(el('div', { className: 'cd-state-box' }, [
					el('h3', { className: 'cd-state-title', textContent: '当前配置没有策略组' }),
					el('p', { className: 'cd-state-desc', textContent: '请先在“配置订阅”中选择包含 proxy-groups 的配置文件。' })
				]));
				return;
			}

			if (!state.selectedGroup || !all[state.selectedGroup]) {
				state.selectedGroup = groups[0].name;
			}

			refs.groupTabs.innerHTML = '';
			for (const g of groups) {
				const chip = el('button', {
					type: 'button',
					className: 'cd-chip',
					'aria-pressed': g.name === state.selectedGroup ? 'true' : 'false',
					textContent: g.name,
					onClick: () => {
						state.selectedGroup = g.name;
						renderProxiesView();
					}
				});
				refs.groupTabs.appendChild(chip);
			}

			const grp = all[state.selectedGroup];
			const grid = el('div', { className: 'cd-node-grid' });
			for (const memberName of grp.all) {
				const m = all[memberName] || { name: memberName, type: 'Node', history: [] };
				const hist = Array.isArray(m.history) && m.history.length > 0 ? m.history[m.history.length - 1] : null;
				const hasCached = Object.prototype.hasOwnProperty.call(state.groupDelayCache, memberName);
				let delayTxt = '未测';
				if (hist && hist.delay > 0) {
					delayTxt = hist.delay + ' ms';
				} else if (hasCached && state.groupDelayCache[memberName] > 0) {
					delayTxt = state.groupDelayCache[memberName] + ' ms';
				} else if ((hist && hist.delay === 0) || (hasCached && state.groupDelayCache[memberName] === 0)) {
					delayTxt = '超时';
				}
				const selected = grp.now === memberName;
				const canSelect = grp.type === 'Selector' || grp.type === 'Smart';
				const btn = el('button', {
					type: 'button',
					className: 'cd-node-btn' + (selected ? ' is-selected' : ''),
					title: memberName,
					onClick: async () => {
						if (!canSelect) {
							showToast('当前组为自动策略组 (' + grp.type + ')，无需手动切换');
							return;
						}
						const r = await api.clashApi('PUT', '/proxies/' + encodeURIComponent(grp.name), '', JSON.stringify({ name: memberName }));
						if (r && r.ok) {
							grp.now = memberName;
							renderProxiesView();
							showToast(grp.name + ' 已切换至 ' + memberName);
						} else {
							showToast('切换节点失败');
						}
					}
				}, [
					el('span', { className: 'cd-node-name', textContent: memberName }),
					el('span', { className: 'cd-node-meta' }, [
						el('span', { textContent: m.type || 'Node' }),
						el('span', { textContent: delayTxt })
					])
				]);
				grid.appendChild(btn);
			}

			refs.proxyBody.appendChild(el('div', null, [
				el('div', { className: 'cd-card-head' }, [
					el('div', null, [
						el('h3', { className: 'cd-card-title', textContent: grp.name }),
						el('p', { className: 'cd-card-desc', textContent: '策略类型：' + grp.type + '，当前生效：' + (grp.now || '自动') + '，成员数：' + grp.all.length })
					]),
					refs.btnTestGroup
				]),
				grid
			]));
		};

		const loadProxies = async () => {
			if (!state.status.running) {
				renderProxiesView();
				return;
			}
			state.proxiesLoading = true;
			state.proxiesError = '';
			renderProxiesView();
			try {
				const [pr, cf] = await Promise.all([
					api.clashApi('GET', '/proxies', '', ''),
					api.clashApi('GET', '/configs', '', '')
				]);
				if (pr && pr.ok && pr.data) {
					state.proxies = pr.data;
					if (cf && cf.ok && cf.data && cf.data.mode) {
						syncModeUi(cf.data.mode);
					}
				} else {
					state.proxiesError = 'Clash REST API 未响应（HTTP ' + ((pr && pr.status) || 0) + '），请确认外部控制地址与密钥配置正确。';
				}
			} catch (err) {
				state.proxiesError = err.message || '请求失败';
			} finally {
				state.proxiesLoading = false;
				renderProxiesView();
			}
		};

		const renderConnectionsView = () => {
			refs.connStateWrap.innerHTML = '';
			refs.connSummary.innerHTML = '';
			refs.connTbody.innerHTML = '';
			if (!state.status.running) {
				refs.connTableWrap.hidden = true;
				refs.connStateWrap.appendChild(el('div', { className: 'cd-state-box' }, [
					el('h3', { className: 'cd-state-title', textContent: 'Concord 核心尚未运行' }),
					el('p', { className: 'cd-state-desc', textContent: '启动核心后，这里可实时查看活跃连接、命中规则与出站链路，并支持一键断开单条或全部连接。' })
				]));
				return;
			}
			if (state.connectionsLoading && !state.connections) {
				refs.connTableWrap.hidden = true;
				refs.connStateWrap.appendChild(el('div', { className: 'cd-skel' }));
				return;
			}
			if (state.connectionsError) {
				refs.connTableWrap.hidden = true;
				refs.connStateWrap.appendChild(el('div', { className: 'cd-state-box' }, [
					el('h3', { className: 'cd-state-title', textContent: '无法读取实时连接' }),
					el('p', { className: 'cd-state-desc', textContent: state.connectionsError })
				]));
				return;
			}
			refs.connTableWrap.hidden = false;
			const data = state.connections || {};
			const list = Array.isArray(data.connections) ? data.connections : [];
			refs.connSummary.appendChild(el('span', { className: 'cd-badge cd-badge-active', textContent: '活跃连接：' + list.length }));
			refs.connSummary.appendChild(el('span', { className: 'cd-badge cd-num', textContent: '累计下载：' + fmtBytes(data.downloadTotal || 0) }));
			refs.connSummary.appendChild(el('span', { className: 'cd-badge cd-num', textContent: '累计上传：' + fmtBytes(data.uploadTotal || 0) }));

			const q = state.connFilter;
			const filtered = list.filter((c) => {
				if (!q) return true;
				const m = c.metadata || {};
				const host = String(m.host || m.destinationIP || '').toLowerCase();
				const src = String(m.sourceIP || '').toLowerCase();
				const rule = String(c.rule || '') + ' ' + String(c.rulePayload || '');
				const chains = Array.isArray(c.chains) ? c.chains.join(' ').toLowerCase() : '';
				return host.includes(q) || src.includes(q) || rule.toLowerCase().includes(q) || chains.includes(q);
			});
			filtered.sort((a, b) => ((Number(b.download) || 0) + (Number(b.upload) || 0)) - ((Number(a.download) || 0) + (Number(a.upload) || 0)));

			if (filtered.length === 0) {
				refs.connTbody.appendChild(el('tr', null, [
					el('td', { colSpan: '6', textContent: q ? '没有匹配筛选条件的活跃连接。' : '当前没有活跃连接。' })
				]));
				return;
			}
			const visible = filtered.slice(0, 100);
			for (const c of visible) {
				const m = c.metadata || {};
				const host = (m.host || m.destinationIP || '-') + (m.destinationPort ? ':' + m.destinationPort : '');
				const src = (m.sourceIP || '-') + (m.sourcePort ? ':' + m.sourcePort : '');
				const proto = String(m.network || '').toUpperCase();
				const ruleTxt = (c.rule || '-') + (c.rulePayload ? ' (' + c.rulePayload + ')' : '');
				const chainTxt = Array.isArray(c.chains) && c.chains.length > 0 ? c.chains.slice().reverse().join(' → ') : '-';
				const trafficTxt = '↑ ' + fmtBytes(c.upload || 0) + ' / ↓ ' + fmtBytes(c.download || 0);
				refs.connTbody.appendChild(el('tr', null, [
					el('td', null, [
						el('strong', { className: 'cd-num', textContent: host }),
						proto ? el('span', { className: 'cd-badge', textContent: proto, style: 'margin-left:6px' }) : null
					]),
					el('td', { className: 'cd-num', textContent: src }),
					el('td', { textContent: ruleTxt }),
					el('td', null, [el('span', { className: 'cd-badge cd-badge-active', textContent: chainTxt })]),
					el('td', { className: 'cd-num', textContent: trafficTxt }),
					el('td', null, [
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-danger cd-btn-sm',
							textContent: '断开',
							onClick: async () => {
								if (!c.id) return;
								const r = await api.clashApi('DELETE', '/connections/' + encodeURIComponent(c.id), '', '');
								if (r && r.ok) {
									showToast('已断开连接：' + host);
									loadConnections(true);
								} else {
									showToast('断开连接失败');
								}
							}
						})
					])
				]));
			}
			if (filtered.length > 100) {
				refs.connTbody.appendChild(el('tr', null, [
					el('td', { colSpan: '6', textContent: '仅显示流量最高的 100 条连接（共匹配 ' + filtered.length + ' 条），可通过上方搜索框缩小范围。' })
				]));
			}
		};

		const loadConnections = async (silent) => {
			if (!state.status.running) {
				renderConnectionsView();
				return;
			}
			if (!silent) {
				state.connectionsLoading = true;
				state.connectionsError = '';
				renderConnectionsView();
			}
			try {
				const r = await api.clashApi('GET', '/connections', '', '');
				if (r && r.ok && r.data) {
					state.connections = r.data;
					state.connectionsError = '';
				} else {
					state.connectionsError = '读取连接列表失败（HTTP ' + ((r && r.status) || 0) + '）';
				}
			} catch (err) {
				state.connectionsError = (err && err.message) || '请求失败';
			} finally {
				state.connectionsLoading = false;
				renderConnectionsView();
			}
		};

		refs.connSection.appendChild(el('div', { className: 'cd-form-inline' }, [
			refs.connFilterInput,
			el('button', {
				type: 'button',
				className: 'cd-btn cd-btn-sand cd-btn-sm',
				textContent: '刷新连接',
				onClick: () => loadConnections(false)
			}),
			el('button', {
				type: 'button',
				className: 'cd-btn cd-btn-danger cd-btn-sm',
				textContent: '断开全部连接',
				onClick: async () => {
					if (!window.confirm('确定要断开 Concord 当前所有活跃连接吗？')) return;
					const r = await api.clashApi('DELETE', '/connections', '', '');
					if (r && r.ok) {
						showToast('已断开全部连接');
						loadConnections(true);
					} else {
						showToast('断开全部连接失败');
					}
				}
			})
		]));
		refs.connSection.appendChild(refs.connSummary);
		refs.connSection.appendChild(refs.connStateWrap);
		refs.connTableWrap = el('div', { className: 'cd-table-wrap', hidden: true }, [
			el('table', { className: 'cd-table' }, [
				el('thead', null, [
					el('tr', null, [
						el('th', { textContent: '目标主机' }),
						el('th', { textContent: '来源' }),
						el('th', { textContent: '命中规则' }),
						el('th', { textContent: '出站链路' }),
						el('th', { textContent: '流量 (↑ / ↓)' }),
						el('th', { textContent: '操作' })
					])
				]),
				refs.connTbody
			])
		]);
		refs.connSection.appendChild(refs.connTableWrap);

		panels.proxies = el('div', { className: 'cd-panel' + (state.tab === 'proxies' ? ' is-active' : '') }, [
			el('div', { className: 'cd-card-stack' }, [
				el('section', { className: 'cd-card cd-card-stack' }, [
					el('div', { className: 'cd-card-head' }, [
						el('div', null, [
							el('h2', { className: 'cd-card-title', textContent: '策略组与节点' }),
							el('p', { className: 'cd-card-desc', textContent: '经由本机 ubus 安全访问 Concord 控制接口，支持策略组切换与节点延迟测速。' })
						]),
						refs.proxyModeChips
					]),
					refs.groupTabs,
					refs.proxyBody
				]),
				el('section', { className: 'cd-card cd-card-stack' }, [
					el('div', { className: 'cd-card-head', style: 'margin-bottom:0' }, [
						el('div', null, [
							el('h2', { className: 'cd-card-title', textContent: '实时连接监控' }),
							el('p', { className: 'cd-card-desc', textContent: '实时展示活跃连接、命中规则、出站链路与流量统计，支持筛选与一键断连。' })
						])
					]),
					refs.connSection
				])
			])
		]);

		// ==================== CUSTOM GROUPS & NODE POOL EDITOR ====================
		const GROUP_TYPE_SHORT = {
			'select': '手选',
			'url-test': '自动测速',
			'fallback': '故障转移',
			'load-balance': '负载均衡'
		};

		const compileClientMatcher = (expr) => {
			const raw = String(expr || '').trim();
			if (!raw) return null;
			if (raw.length >= 3 && raw.startsWith('/') && raw.endsWith('/')) {
				try {
					const re = new RegExp(raw.slice(1, -1), 'i');
					return (s) => re.test(String(s || ''));
				} catch (e) {}
			}
			const tokens = raw.replace(/[\r\n,]+/g, '|').split('|').map((t) => t.trim().toLowerCase()).filter(Boolean);
			if (tokens.length === 0) return null;
			return (s) => {
				const hay = String(s || '').toLowerCase();
				return tokens.some((t) => hay.indexOf(t) >= 0);
			};
		};

		const computePreviewMatches = (gDraft) => {
			const allNodes = (state.pool && Array.isArray(state.pool.nodes)) ? state.pool.nodes : [];
			const nodeSet = new Set(allNodes.map((n) => n.name));
			const groupSet = new Set(((state.pool && state.pool.groups) || []).map((g) => g.name).filter((n) => n !== gDraft.name));
			const builtins = new Set(['DIRECT', 'REJECT', 'REJECT-DROP', 'PASS']);
			const seen = new Set();
			const exact = [];
			for (const m of (gDraft.members || [])) {
				if (!m || seen.has(m)) continue;
				if (builtins.has(m) || groupSet.has(m) || nodeSet.has(m)) {
					seen.add(m);
					exact.push(m);
				}
			}
			const filtered = [];
			const hasFilter = !!gDraft.include_all || String(gDraft.filter_include || '').trim().length > 0 || (gDraft.filter_subs || []).length > 0;
			if (hasFilter) {
				const inc = compileClientMatcher(gDraft.filter_include);
				const exc = compileClientMatcher(gDraft.filter_exclude);
				const subSet = new Set(gDraft.filter_subs || []);
				const restrict = subSet.size > 0;
				for (const n of allNodes) {
					if (restrict && !subSet.has(n.source_id)) continue;
					if (inc && !inc(n.name)) continue;
					if (exc && exc(n.name)) continue;
					if (seen.has(n.name)) continue;
					seen.add(n.name);
					filtered.push(n.name);
				}
			}
			const all = exact.concat(filtered);
			return { exactCount: exact.length, filterCount: filtered.length, total: all.length, list: all };
		};

		const customGroupsTbody = el('tbody');
		const poolSummaryDesc = el('p', { className: 'cd-card-desc', textContent: '正在读取节点池...' });
		const poolModeNotice = el('div', { className: 'cd-mode-note', hidden: true });
		const shuntApplyModeRow = el('div', { className: 'cd-row' });

		// Group Editor Modal DOM
		const gmTitle = el('h3', { className: 'cd-sheet-title', textContent: '新建策略组' });
		const gmNameInp = el('input', { type: 'text', className: 'cd-input', placeholder: '例如：日常代理、AIGC与流媒体、香港自选' });
		const gmTypeSpan = el('span', { textContent: optionLabel('group_type', 'select') });
		const gmUrlInp = el('input', { type: 'text', className: 'cd-input', value: 'https://www.gstatic.com/generate_204', placeholder: 'https://www.gstatic.com/generate_204' });
		const gmIntervalInp = el('input', { type: 'number', className: 'cd-input', value: '60', min: '10', max: '86400' });
		const gmTolInp = el('input', { type: 'number', className: 'cd-input', value: '50', min: '0', max: '5000' });
		const gmStratSpan = el('span', { textContent: optionLabel('lb_strategy', 'consistent-hashing') });
		const gmProbeBox = el('div', { className: 'cd-grid-2', style: 'margin-bottom:0' });
		const gmTolWrap = el('div', { className: 'cd-field-group' }, [
			el('label', { className: 'cd-field-label', textContent: '切换容差 tolerance (ms)' }),
			gmTolInp
		]);
		const gmStratWrap = el('div', { className: 'cd-field-group' });
		const gmSelectedBar = el('div', { className: 'cd-selected-bar' });
		const gmSearchInp = el('input', { type: 'text', className: 'cd-input', placeholder: '搜索节点名、服务器或协议类型...' });
		const gmSourceChips = el('div', { className: 'cd-chip-row' });
		const gmPickGrid = el('div', { className: 'cd-pick-grid' });
		const gmFilterSubChips = el('div', { className: 'cd-chip-row' });
		const gmFilterIncInp = el('input', { type: 'text', className: 'cd-input', placeholder: '包含关键词（| 分隔多词，如 香港|台湾，或 /正则/）' });
		const gmFilterExcInp = el('input', { type: 'text', className: 'cd-input', placeholder: '排除关键词（如 tuic|剩余流量|套餐到期|重置）' });
		const gmIncludeAllSw = el('button', { type: 'button', role: 'switch', className: 'cd-switch', 'aria-label': '收入所选来源全部节点', 'aria-checked': 'false' });
		const gmPreviewBox = el('div', { className: 'cd-preview-box' });

		let gmDraft = null;
		let gmPickSource = '__all__';
		let gmReturnFocus = null;

		const gmTypeBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => {
				if (!gmDraft) return;
				openPicker('策略组类型', PICKER_OPTIONS.group_type, gmDraft.type, (v, lbl) => {
					gmDraft.type = v;
					gmTypeSpan.textContent = lbl;
					syncGmProbeVisibility();
				});
			}
		}, [gmTypeSpan, el('span', { innerHTML: ICONS.chevron })]);

		const gmStratBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => {
				if (!gmDraft) return;
				openPicker('负载均衡策略', PICKER_OPTIONS.lb_strategy, gmDraft.strategy, (v, lbl) => {
					gmDraft.strategy = v;
					gmStratSpan.textContent = lbl;
				});
			}
		}, [gmStratSpan, el('span', { innerHTML: ICONS.chevron })]);

		gmStratWrap.appendChild(el('label', { className: 'cd-field-label', textContent: '负载均衡策略' }));
		gmStratWrap.appendChild(gmStratBtn);

		gmProbeBox.appendChild(el('div', { className: 'cd-field-group' }, [
			el('label', { className: 'cd-field-label', textContent: '健康检测 URL' }),
			gmUrlInp
		]));
		gmProbeBox.appendChild(el('div', { className: 'cd-field-group' }, [
			el('label', { className: 'cd-field-label', textContent: '检测间隔 (秒)' }),
			gmIntervalInp
		]));
		gmProbeBox.appendChild(gmTolWrap);
		gmProbeBox.appendChild(gmStratWrap);

		const syncGmProbeVisibility = () => {
			const t = (gmDraft && gmDraft.type) || 'select';
			gmProbeBox.hidden = (t === 'select');
			gmTolWrap.hidden = (t !== 'url-test');
			gmStratWrap.hidden = (t !== 'load-balance');
		};

		const renderGmPreview = () => {
			if (!gmDraft) return;
			gmDraft.name = gmNameInp.value.trim();
			gmDraft.filter_include = gmFilterIncInp.value.trim();
			gmDraft.filter_exclude = gmFilterExcInp.value.trim();
			const res = computePreviewMatches(gmDraft);
			gmPreviewBox.innerHTML = '';
			gmPreviewBox.appendChild(el('strong', {
				textContent: '实时匹配结果：精确勾选 ' + res.exactCount + ' 项 + 关键词筛选新增 ' + res.filterCount + ' 项 = 共 ' + res.total + ' 项'
			}));
			if (res.total === 0) {
				gmPreviewBox.appendChild(el('span', { textContent: '当前无匹配成员，运行时将自动兜底为 DIRECT。' }));
			} else {
				const head = res.list.slice(0, 6).join(' 、 ');
				gmPreviewBox.appendChild(el('span', { textContent: '预览：' + head + (res.total > 6 ? (' 等共 ' + res.total + ' 项') : '') }));
			}
		};

		const renderGmSelectedBar = () => {
			if (!gmDraft) return;
			gmSelectedBar.innerHTML = '';
			if (gmDraft.members.length === 0) {
				gmSelectedBar.appendChild(el('span', { className: 'cd-field-hint', textContent: '尚未精确勾选任何节点（可直接在下方点击勾选，或仅使用关键词筛选）' }));
				return;
			}
			gmDraft.members.forEach((m, idx) => {
				const pill = el('span', { className: 'cd-member-pill' }, [
					el('span', { className: 'cd-member-pill-name', textContent: (idx + 1) + '. ' + m, title: m }),
					idx > 0 ? el('button', {
						type: 'button',
						className: 'cd-member-pill-act',
						textContent: '←',
						title: '前移',
						onClick: () => {
							const tmp = gmDraft.members[idx - 1];
							gmDraft.members[idx - 1] = gmDraft.members[idx];
							gmDraft.members[idx] = tmp;
							renderGmSelectedBar();
							renderGmPreview();
						}
					}) : null,
					idx < gmDraft.members.length - 1 ? el('button', {
						type: 'button',
						className: 'cd-member-pill-act',
						textContent: '→',
						title: '后移',
						onClick: () => {
							const tmp = gmDraft.members[idx + 1];
							gmDraft.members[idx + 1] = gmDraft.members[idx];
							gmDraft.members[idx] = tmp;
							renderGmSelectedBar();
							renderGmPreview();
						}
					}) : null,
					el('button', {
						type: 'button',
						className: 'cd-member-pill-act',
						textContent: '×',
						title: '移除',
						onClick: () => {
							gmDraft.members.splice(idx, 1);
							renderGmSelectedBar();
							renderGmPickGrid();
							renderGmPreview();
						}
					})
				]);
				gmSelectedBar.appendChild(pill);
			});
		};

		const renderGmPickGrid = () => {
			if (!gmDraft) return;
			gmPickGrid.innerHTML = '';
			const q = gmSearchInp.value.trim().toLowerCase();
			const selectedSet = new Set(gmDraft.members);
			const items = [];
			const curName = gmNameInp.value.trim() || gmDraft.name;

			if (gmPickSource === '__all__' || gmPickSource === '__groups__') {
				items.push({ name: 'DIRECT', sub: '内置策略', proto: '直连' });
				items.push({ name: 'REJECT', sub: '内置策略', proto: '拦截' });
				for (const g of ((state.pool && state.pool.groups) || [])) {
					if (g.name === curName) continue;
					items.push({ name: g.name, sub: '策略组', proto: GROUP_TYPE_SHORT[g.type] || g.type });
				}
			}
			if (gmPickSource !== '__groups__') {
				for (const n of ((state.pool && state.pool.nodes) || [])) {
					if (gmPickSource !== '__all__' && n.source_id !== gmPickSource) continue;
					items.push({ name: n.name, sub: n.source_name, proto: String(n.type || 'proxy').toUpperCase(), server: n.server || '' });
				}
			}

			const filtered = q
				? items.filter((it) => it.name.toLowerCase().indexOf(q) >= 0 || it.proto.toLowerCase().indexOf(q) >= 0 || (it.server && it.server.toLowerCase().indexOf(q) >= 0))
				: items;

			if (filtered.length === 0) {
				gmPickGrid.appendChild(el('span', { className: 'cd-field-hint', textContent: '未找到匹配节点，请调整搜索词或先在「配置订阅」中拉取订阅。' }));
				return;
			}

			for (const it of filtered.slice(0, 180)) {
				const isSel = selectedSet.has(it.name);
				const btn = el('button', {
					type: 'button',
					className: 'cd-pick-item' + (isSel ? ' is-selected' : ''),
					title: it.name,
					onClick: () => {
						const i = gmDraft.members.indexOf(it.name);
						if (i >= 0) gmDraft.members.splice(i, 1);
						else gmDraft.members.push(it.name);
						renderGmSelectedBar();
						renderGmPickGrid();
						renderGmPreview();
					}
				}, [
					el('span', { className: 'cd-node-name', textContent: it.name }),
					el('span', { className: 'cd-pick-item-meta' }, [
						el('span', { textContent: it.sub }),
						el('span', { textContent: it.proto })
					])
				]);
				gmPickGrid.appendChild(btn);
			}
		};

		const renderGmSourceChips = () => {
			gmSourceChips.innerHTML = '';
			const sources = ((state.pool && state.pool.sources) || []).filter((s) => s.pool_enabled && s.downloaded);
			const chipDefs = [
				{ id: '__all__', label: '全部 (' + (((state.pool && state.pool.nodes) || []).length) + ')' },
				{ id: '__groups__', label: '策略组与内置' }
			];
			for (const s of sources) chipDefs.push({ id: s.id, label: s.name + ' (' + s.count + ')' });

			for (const c of chipDefs) {
				gmSourceChips.appendChild(el('button', {
					type: 'button',
					className: 'cd-chip',
					'aria-pressed': gmPickSource === c.id ? 'true' : 'false',
					textContent: c.label,
					onClick: () => {
						gmPickSource = c.id;
						renderGmSourceChips();
						renderGmPickGrid();
					}
				}));
			}

			gmFilterSubChips.innerHTML = '';
			if (sources.length === 0) {
				gmFilterSubChips.appendChild(el('span', { className: 'cd-field-hint', textContent: '暂无已启用且已拉取的节点池订阅' }));
			} else {
				const activeSet = new Set((gmDraft && gmDraft.filter_subs) || []);
				gmFilterSubChips.appendChild(el('button', {
					type: 'button',
					className: 'cd-chip',
					'aria-pressed': activeSet.size === 0 ? 'true' : 'false',
					textContent: '全部已启用订阅',
					onClick: () => {
						gmDraft.filter_subs = [];
						renderGmSourceChips();
						renderGmPreview();
					}
				}));
				for (const s of sources) {
					const on = activeSet.has(s.id);
					gmFilterSubChips.appendChild(el('button', {
						type: 'button',
						className: 'cd-chip',
						'aria-pressed': on ? 'true' : 'false',
						textContent: s.name + ' (' + s.count + ')',
						onClick: () => {
							const idx = gmDraft.filter_subs.indexOf(s.id);
							if (idx >= 0) gmDraft.filter_subs.splice(idx, 1);
							else gmDraft.filter_subs.push(s.id);
							renderGmSourceChips();
							renderGmPreview();
						}
					}));
				}
			}
		};

		gmIncludeAllSw.addEventListener('click', () => {
			if (!gmDraft) return;
			gmDraft.include_all = !gmDraft.include_all;
			gmIncludeAllSw.setAttribute('aria-checked', gmDraft.include_all ? 'true' : 'false');
			renderGmPreview();
		});
		gmSearchInp.addEventListener('input', renderGmPickGrid);
		gmFilterIncInp.addEventListener('input', renderGmPreview);
		gmFilterExcInp.addEventListener('input', renderGmPreview);
		gmNameInp.addEventListener('input', renderGmPreview);

		const saveGroupModal = async (andReload) => {
			if (!gmDraft) return;
			const name = gmNameInp.value.trim();
			if (!name) {
				showToast('请填写策略组名称');
				gmNameInp.focus();
				return;
			}
			const payload = {
				id: gmDraft.id || '',
				name: name,
				type: gmDraft.type || 'select',
				url: gmUrlInp.value.trim() || 'https://www.gstatic.com/generate_204',
				interval: parseInt(gmIntervalInp.value, 10) || 60,
				tolerance: parseInt(gmTolInp.value, 10) || 50,
				strategy: gmDraft.strategy || 'consistent-hashing',
				members: gmDraft.members.slice(),
				filter_subs: gmDraft.filter_subs.slice(),
				filter_include: gmFilterIncInp.value.trim(),
				filter_exclude: gmFilterExcInp.value.trim(),
				include_all: !!gmDraft.include_all
			};
			const r = await api.saveGroup(payload);
			if (!r || !r.ok) {
				showToast('保存策略组失败：' + ((r && r.error) || '未知错误'));
				return;
			}
			closeGroupModal();
			await refreshPoolData();
			await refreshProfileGroups();
			if (andReload && state.status.running) {
				const rr = await api.serviceAction('reload');
				showToast(rr && rr.ok ? ('策略组「' + name + '」已保存并热重载生效') : '策略组已保存，但热重载失败');
			} else {
				showToast('已保存策略组「' + name + '」');
			}
		};

		const groupModalBackdrop = el('div', {
			className: 'cd-modal-backdrop',
			'aria-hidden': 'true',
			onClick: (ev) => { if (ev.target === groupModalBackdrop) closeGroupModal(); }
		}, [
			el('div', { className: 'cd-modal', role: 'dialog', 'aria-modal': 'true' }, [
				el('div', { className: 'cd-sheet-head', style: 'margin-bottom:0' }, [
					gmTitle,
					el('button', {
						type: 'button',
						className: 'cd-btn cd-btn-icon',
						'aria-label': '关闭策略组编辑器',
						innerHTML: ICONS.close,
						onClick: () => closeGroupModal()
					})
				]),
				el('div', { className: 'cd-modal-body' }, [
					el('div', { className: 'cd-grid-2', style: 'margin-bottom:0' }, [
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: '策略组名称' }),
							gmNameInp
						]),
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: '调度类型' }),
							gmTypeBtn
						])
					]),
					gmProbeBox,
					el('div', { className: 'cd-modal-section' }, [
						el('h4', { className: 'cd-modal-section-title', textContent: '一、精确勾选节点 / 子策略组（按顺序优先）' }),
						gmSelectedBar,
						gmSearchInp,
						gmSourceChips,
						gmPickGrid
					]),
					el('div', { className: 'cd-modal-section' }, [
						el('h4', { className: 'cd-modal-section-title', textContent: '二、关键词与来源自动筛选（可与精确勾选混用）' }),
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: '限定订阅来源（不选则匹配全部启用订阅）' }),
							gmFilterSubChips
						]),
						el('div', { className: 'cd-grid-2', style: 'margin-bottom:0' }, [
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: '包含关键词 / 正则' }),
								gmFilterIncInp
							]),
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: '排除关键词 / 正则' }),
								gmFilterExcInp
							])
						]),
						el('div', { className: 'cd-row', style: 'padding:6px 0' }, [
							el('div', { className: 'cd-row-info' }, [
								el('span', { className: 'cd-row-label', textContent: '收入所选来源全部节点' }),
								el('span', { className: 'cd-row-hint', textContent: '开启后即使不填包含关键词也会自动纳入所选订阅的所有节点（仍会过滤排除词）' })
							]),
							gmIncludeAllSw
						]),
						gmPreviewBox
					])
				]),
				el('div', { className: 'cd-modal-foot' }, [
					el('button', { type: 'button', className: 'cd-btn cd-btn-sand', textContent: '取消', onClick: () => closeGroupModal() }),
					el('button', { type: 'button', className: 'cd-btn cd-btn-sand', textContent: '仅保存', onClick: () => saveGroupModal(false) }),
					el('button', { type: 'button', className: 'cd-btn cd-btn-primary', textContent: '保存并热重载', onClick: () => saveGroupModal(true) })
				])
			])
		]);

		closeGroupModal = () => {
			const wasOpen = groupModalBackdrop.classList.contains('is-open');
			groupModalBackdrop.classList.remove('is-open');
			groupModalBackdrop.setAttribute('aria-hidden', 'true');
			gmDraft = null;
			if (wasOpen && gmReturnFocus && typeof gmReturnFocus.focus === 'function') gmReturnFocus.focus();
			gmReturnFocus = null;
		};

		const openGroupModal = async (existing) => {
			await refreshPoolData();
			gmReturnFocus = document.activeElement || null;
			gmDraft = existing ? {
				id: existing.id,
				name: existing.name || '',
				type: existing.type || 'select',
				url: existing.url || 'https://www.gstatic.com/generate_204',
				interval: existing.interval || 60,
				tolerance: existing.tolerance != null ? existing.tolerance : 50,
				strategy: existing.strategy || 'consistent-hashing',
				members: Array.isArray(existing.members) ? existing.members.slice() : [],
				filter_subs: Array.isArray(existing.filter_subs) ? existing.filter_subs.slice() : [],
				filter_include: existing.filter_include || '',
				filter_exclude: existing.filter_exclude || '',
				include_all: !!existing.include_all
			} : {
				id: '',
				name: '',
				type: 'select',
				url: 'https://www.gstatic.com/generate_204',
				interval: 60,
				tolerance: 50,
				strategy: 'consistent-hashing',
				members: [],
				filter_subs: [],
				filter_include: '',
				filter_exclude: '',
				include_all: false
			};
			gmPickSource = '__all__';
			gmTitle.textContent = existing ? ('编辑策略组：' + existing.name) : '新建策略组';
			gmNameInp.value = gmDraft.name;
			gmTypeSpan.textContent = optionLabel('group_type', gmDraft.type);
			gmUrlInp.value = gmDraft.url;
			gmIntervalInp.value = String(gmDraft.interval);
			gmTolInp.value = String(gmDraft.tolerance);
			gmStratSpan.textContent = optionLabel('lb_strategy', gmDraft.strategy);
			gmSearchInp.value = '';
			gmFilterIncInp.value = gmDraft.filter_include;
			gmFilterExcInp.value = gmDraft.filter_exclude;
			gmIncludeAllSw.setAttribute('aria-checked', gmDraft.include_all ? 'true' : 'false');
			syncGmProbeVisibility();
			renderGmSourceChips();
			renderGmSelectedBar();
			renderGmPickGrid();
			renderGmPreview();
			groupModalBackdrop.classList.add('is-open');
			groupModalBackdrop.setAttribute('aria-hidden', 'false');
			gmNameInp.focus();
		};

		const renderCustomGroupsTable = () => {
			const pool = state.pool || { sources: [], nodes: [], groups: [] };
			const enabledSources = (pool.sources || []).filter((s) => s.pool_enabled && s.downloaded);
			const totalNodes = (pool.nodes || []).length;
			const groups = pool.groups || [];
			poolSummaryDesc.textContent = '节点池当前已合并 ' + enabledSources.length + ' 个订阅，共 ' + totalNodes + ' 个可用节点。订阅仅用于拉取节点，策略组和分流完全由你自主编排。';

			if (state.profileMode !== 'pool') {
				poolModeNotice.hidden = false;
				poolModeNotice.innerHTML = '';
				poolModeNotice.appendChild(el('span', { textContent: '当前处于「传统单订阅整包模式」，下方自建策略组需切换到「多订阅节点池模式」后生效。' }));
				poolModeNotice.appendChild(el('button', {
					type: 'button',
					className: 'cd-btn cd-btn-primary cd-btn-sm',
					textContent: '切换为节点池模式',
					onClick: () => setProfileMode('pool', true)
				}));
				shuntApplyModeRow.hidden = false;
			} else {
				poolModeNotice.hidden = true;
				shuntApplyModeRow.hidden = true;
			}

			customGroupsTbody.innerHTML = '';
			if (groups.length === 0) {
				customGroupsTbody.appendChild(el('tr', null, [
					el('td', { colSpan: '4', textContent: '尚未创建自定义策略组（节点池模式下若未建组，将自动生成一个默认 Proxy 组）。点击右上角「新建策略组」即可自由编排。' })
				]));
				return;
			}
			const sourceNameMap = {};
			for (const s of (pool.sources || [])) sourceNameMap[s.id] = s.name;

			groups.forEach((g, idx) => {
				const filterParts = [];
				if (g.filter_subs && g.filter_subs.length > 0) {
					filterParts.push('来源:' + g.filter_subs.map((id) => sourceNameMap[id] || id).join('/'));
				}
				if (g.filter_include) filterParts.push('含:' + g.filter_include);
				if (g.filter_exclude) filterParts.push('排除:' + g.filter_exclude);
				if (g.include_all) filterParts.push('全部节点');
				const filterSummary = filterParts.length > 0 ? filterParts.join(' / ') : '仅精确勾选';
				const previewText = (g.preview || []).join('、');

				customGroupsTbody.appendChild(el('tr', null, [
					el('td', null, [
						el('strong', { textContent: g.name }),
						el('span', { className: 'cd-badge', textContent: GROUP_TYPE_SHORT[g.type] || g.type, style: 'margin-left:8px' }),
						previewText ? el('div', { className: 'cd-group-preview', textContent: previewText, title: previewText }) : null
					]),
					el('td', { className: 'cd-num', textContent: '共 ' + g.total_count + '（手选 ' + g.exact_count + ' / 筛选 ' + g.filter_count + '）' }),
					el('td', { textContent: filterSummary }),
					el('td', null, [
						el('div', { className: 'cd-chip-row' }, [
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand cd-btn-sm',
								textContent: '上移',
								disabled: idx === 0,
								onClick: async () => {
									await api.reorderGroup(g.id, 'up');
									await refreshPoolData();
									await refreshProfileGroups();
								}
							}),
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand cd-btn-sm',
								textContent: '下移',
								disabled: idx === groups.length - 1,
								onClick: async () => {
									await api.reorderGroup(g.id, 'down');
									await refreshPoolData();
									await refreshProfileGroups();
								}
							}),
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand cd-btn-sm',
								textContent: '编辑',
								onClick: () => openGroupModal(g)
							}),
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-danger cd-btn-sm',
								textContent: '删除',
								onClick: async () => {
									if (!window.confirm('确定要删除策略组「' + g.name + '」吗？')) return;
									const r = await api.deleteGroup(g.id);
									if (r && r.ok) {
										showToast('已删除策略组「' + g.name + '」');
										await refreshPoolData();
										await refreshProfileGroups();
									} else {
										showToast('删除失败：' + ((r && r.error) || '未知错误'));
									}
								}
							})
						])
					])
				]));
			});
		};

		const refreshPoolData = async () => {
			const res = await api.poolNodes().catch(() => null);
			if (res) {
				state.pool = res;
				if (res.profile_mode) state.profileMode = res.profile_mode;
				renderCustomGroupsTable();
				if (typeof renderProfilesTables === 'function') renderProfilesTables();
				if (refs.excludeNodesTa && Array.isArray(res.exclude_nodes) && !refs.excludeNodesDirty) {
					refs.excludeNodesTa.value = res.exclude_nodes.join('\n');
				}
			}
		};

		const setProfileMode = async (modeVal, reloadNow) => {
			uci.set('concord', 'config', 'profile_mode', modeVal);
			await uci.save();
			await uci.apply();
			state.profileMode = modeVal;
			if (refs.profileModeSpan) refs.profileModeSpan.textContent = optionLabel('profile_mode', modeVal);
			await refreshPoolData();
			await refreshProfileGroups();
			renderProfilesTables();
			if (reloadNow && state.status.running) {
				const r = await api.serviceAction('reload');
				showToast(r && r.ok ? ('已切换至' + optionLabel('profile_mode', modeVal) + '并热重载') : '模式已保存，但热重载失败');
			} else {
				showToast('已切换为：' + optionLabel('profile_mode', modeVal));
			}
			await refreshStatus(true);
		};

		// ==================== PANEL 2.5: SHUNT & RULES ====================
		const toArray = (v) => Array.isArray(v) ? v.filter((x) => x != null && String(x).trim() !== '') : (v ? [String(v)] : []);
		const linesToArray = (txt) => String(txt || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

		const shuntDraft = {
			enabled: uci.get('concord', 'shunt', 'enabled') !== '0',
			apply_mode: uci.get('concord', 'shunt', 'apply_mode') || 'prepend',
			route_ads: uci.get('concord', 'shunt', 'route_ads') || 'REJECT',
			route_aigc: uci.get('concord', 'shunt', 'route_aigc') || 'FOLLOW',
			route_streaming: uci.get('concord', 'shunt', 'route_streaming') || 'FOLLOW',
			route_google: uci.get('concord', 'shunt', 'route_google') || 'FOLLOW',
			route_telegram: uci.get('concord', 'shunt', 'route_telegram') || 'FOLLOW',
			route_cn: uci.get('concord', 'shunt', 'route_cn') || 'DIRECT',
			route_default: uci.get('concord', 'shunt', 'route_default') || 'FOLLOW',
			direct_domains: toArray(uci.get('concord', 'shunt', 'direct_domains')),
			direct_ips: toArray(uci.get('concord', 'shunt', 'direct_ips')),
			proxy_domains: toArray(uci.get('concord', 'shunt', 'proxy_domains')),
			custom_rules: toArray(uci.get('concord', 'shunt', 'custom_rule')),
			dns_cn_policy: uci.get('concord', 'mixin', 'dns_cn_policy') !== '0',
			dns_default: toArray(uci.get('concord', 'mixin', 'dns_default')),
			dns_proxy_server: toArray(uci.get('concord', 'mixin', 'dns_proxy_server')),
			dns_nameserver: toArray(uci.get('concord', 'mixin', 'dns_nameserver')),
			dns_fallback: toArray(uci.get('concord', 'mixin', 'dns_fallback')),
			fake_ip_filter: toArray(uci.get('concord', 'mixin', 'fake_ip_filter')),
			lan_acl_mode: uci.get('concord', 'proxy', 'lan_acl_mode') || 'all',
			lan_acl_ips: toArray(uci.get('concord', 'proxy', 'lan_acl_ips')),
			lan_acl_macs: toArray(uci.get('concord', 'proxy', 'lan_acl_macs'))
		};

		const buildTargetOptions = (includeFollow) => {
			const opts = [];
			if (includeFollow) {
				opts.push({ value: 'FOLLOW', label: '跟随原订阅规则 (不覆盖)', desc: '保持当前配置文件/订阅中的原始路由规则' });
			}
			opts.push({ value: 'DIRECT', label: 'DIRECT (直接连接)', desc: '绕过代理直接从 WAN 出站' });
			opts.push({ value: 'REJECT', label: 'REJECT (拦截拒绝)', desc: '直接阻断该分类连接（适合广告拦截）' });
			for (const g of state.profileGroups) {
				opts.push({ value: g, label: '策略组：' + g, desc: '路由至当前配置中的策略组 ' + g });
			}
			return opts;
		};

		const targetDisplay = (val) => {
			if (!val || val === 'FOLLOW') return '跟随原订阅';
			if (val === 'DIRECT') return 'DIRECT (直连)';
			if (val === 'REJECT') return 'REJECT (拦截)';
			return '策略组：' + val;
		};

		const SHUNT_TARGET_LABELS = {
			route_ads: '广告与追踪拦截',
			route_aigc: 'AIGC 智能服务',
			route_streaming: '海外流媒体',
			route_google: 'Google 与 Play 商店',
			route_telegram: 'Telegram',
			route_cn: '中国大陆直连',
			route_default: '默认兜底策略'
		};
		const shuntTargetSpans = {};
		const isKnownTarget = (v) => !v || v === 'FOLLOW' || v === 'DIRECT' || v === 'REJECT' || state.profileGroups.indexOf(v) >= 0;

		const refreshProfileGroups = async () => {
			const r = await api.profileGroups().catch(() => null);
			if (r && Array.isArray(r.groups)) {
				state.profileGroups = r.groups;
				const stale = [];
				for (const key of Object.keys(SHUNT_TARGET_LABELS)) {
					if (!isKnownTarget(shuntDraft[key])) {
						const old = shuntDraft[key];
						shuntDraft[key] = 'FOLLOW';
						if (shuntTargetSpans[key]) shuntTargetSpans[key].textContent = targetDisplay('FOLLOW');
						stale.push((SHUNT_TARGET_LABELS[key] || key) + '「' + old + '」');
					}
				}
				if (stale.length > 0) showToast('策略组已变化，以下目标已回退为「跟随原订阅」：' + stale.join('、'));
				if (!isKnownTarget(newRuleTarget)) {
					const old = newRuleTarget;
					newRuleTarget = state.profileGroups[0] || 'DIRECT';
					if (newRuleTargetLbl) newRuleTargetLbl.textContent = targetDisplay(newRuleTarget);
					showToast('原目标策略组「' + old + '」已不存在，已回退为「' + targetDisplay(newRuleTarget) + '」');
				}
			}
		};

		const makeTargetPickerRow = (label, hint, key) => {
			const valSpan = el('span', { textContent: targetDisplay(shuntDraft[key]) });
			shuntTargetSpans[key] = valSpan;
			const trigger = el('button', {
				type: 'button',
				className: 'cd-picker-trigger',
				onClick: async () => {
					await refreshProfileGroups();
					openPicker(label, buildTargetOptions(true), shuntDraft[key], (v) => {
						shuntDraft[key] = v;
						valSpan.textContent = targetDisplay(v);
					});
				}
			}, [valSpan, el('span', { innerHTML: ICONS.chevron })]);

			return el('div', { className: 'cd-row' }, [
				el('div', { className: 'cd-row-info' }, [
					el('span', { className: 'cd-row-label', textContent: label }),
					el('span', { className: 'cd-row-hint', textContent: hint })
				]),
				trigger
			]);
		};

		const shuntEnableSw = el('button', {
			type: 'button',
			role: 'switch',
			className: 'cd-switch',
			'aria-label': '启用可视化分流规则引擎',
			'aria-checked': shuntDraft.enabled ? 'true' : 'false',
			onClick: () => {
				shuntDraft.enabled = !shuntDraft.enabled;
				shuntEnableSw.setAttribute('aria-checked', shuntDraft.enabled ? 'true' : 'false');
			}
		});

		const applyModeVal = el('span', { textContent: optionLabel('shunt_apply_mode', shuntDraft.apply_mode) });
		const applyModeBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => openPicker('分流规则生效模式', PICKER_OPTIONS.shunt_apply_mode, shuntDraft.apply_mode, (v, lbl) => {
				shuntDraft.apply_mode = v;
				applyModeVal.textContent = lbl;
			})
		}, [applyModeVal, el('span', { innerHTML: ICONS.chevron })]);

		// Whitelist textareas
		const taDirectDomains = el('textarea', {
			className: 'cd-textarea cd-textarea-sm',
			spellcheck: 'false',
			placeholder: '每行一个域名后缀，例如：\nackd7.top\nts.net\ntailscale.com',
			value: shuntDraft.direct_domains.join('\n')
		});
		const taDirectIps = el('textarea', {
			className: 'cd-textarea cd-textarea-sm',
			spellcheck: 'false',
			placeholder: '每行一个 IP 或 CIDR（支持 IPv4/IPv6），例如：\n100.64.0.0/10\n2001:df1:7880:8::374',
			value: shuntDraft.direct_ips.join('\n')
		});
		const taProxyDomains = el('textarea', {
			className: 'cd-textarea cd-textarea-sm',
			spellcheck: 'false',
			placeholder: '每行一个强制走代理的域名后缀，例如：\nopenai.com\ngithub.com',
			value: shuntDraft.proxy_domains.join('\n')
		});

		// Custom rule builder
		let newRuleType = 'DOMAIN-SUFFIX';
		let newRuleTarget = state.profileGroups[0] || 'DIRECT';
		const newRuleTypeLbl = el('span', { textContent: 'DOMAIN-SUFFIX' });
		const newRuleTypeBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => openPicker('选择规则类型', PICKER_OPTIONS.rule_type, newRuleType, (v) => {
				newRuleType = v;
				newRuleTypeLbl.textContent = v;
			})
		}, [newRuleTypeLbl, el('span', { innerHTML: ICONS.chevron })]);

		const newRuleValueInp = el('input', {
			type: 'text',
			className: 'cd-input',
			placeholder: '匹配值，例如 example.com / 1.1.1.1/32 / youtube'
		});

		const newRuleTargetLbl = el('span', { textContent: targetDisplay(newRuleTarget) });
		const newRuleTargetBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: async () => {
				await refreshProfileGroups();
				openPicker('选择目标出站', buildTargetOptions(false), newRuleTarget, (v) => {
					newRuleTarget = v;
					newRuleTargetLbl.textContent = targetDisplay(v);
				});
			}
		}, [newRuleTargetLbl, el('span', { innerHTML: ICONS.chevron })]);

		const customRulesTbody = el('tbody');
		const renderCustomRules = () => {
			customRulesTbody.innerHTML = '';
			if (shuntDraft.custom_rules.length === 0) {
				customRulesTbody.appendChild(el('tr', null, [
					el('td', { colSpan: '4', textContent: '暂无自定义规则，可在上方选择类型、填写匹配值并指定出站策略组。' })
				]));
				return;
			}
			shuntDraft.custom_rules.forEach((ruleStr, idx) => {
				const parts = String(ruleStr).split(',');
				const rType = parts[0] || '';
				const rVal = parts[1] || '';
				const rTgt = parts[2] || '';
				customRulesTbody.appendChild(el('tr', null, [
					el('td', null, [el('span', { className: 'cd-badge', textContent: rType })]),
					el('td', { className: 'cd-num', textContent: rVal }),
					el('td', null, [el('span', { className: 'cd-badge cd-badge-active', textContent: rTgt })]),
					el('td', null, [
						el('div', { className: 'cd-chip-row' }, [
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand cd-btn-sm',
								textContent: '上移',
								disabled: idx === 0,
								onClick: () => {
									const tmp = shuntDraft.custom_rules[idx - 1];
									shuntDraft.custom_rules[idx - 1] = shuntDraft.custom_rules[idx];
									shuntDraft.custom_rules[idx] = tmp;
									renderCustomRules();
								}
							}),
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-danger cd-btn-sm',
								textContent: '删除',
								onClick: () => {
									shuntDraft.custom_rules.splice(idx, 1);
									renderCustomRules();
								}
							})
						])
					])
				]));
			});
		};
		renderCustomRules();

		// DNS split & LAN ACL controls
		const dnsCnPolicySw = el('button', {
			type: 'button',
			role: 'switch',
			className: 'cd-switch',
			'aria-label': '国内域名直连 DNS 策略',
			'aria-checked': shuntDraft.dns_cn_policy ? 'true' : 'false',
			onClick: () => {
				shuntDraft.dns_cn_policy = !shuntDraft.dns_cn_policy;
				dnsCnPolicySw.setAttribute('aria-checked', shuntDraft.dns_cn_policy ? 'true' : 'false');
			}
		});
		const taDnsNameserver = el('textarea', {
			className: 'cd-textarea cd-textarea-sm',
			spellcheck: 'false',
			placeholder: '每行一个国内 DNS / DoH，例如：\nhttps://dns.alidns.com/dns-query\nhttps://doh.pub/dns-query',
			value: shuntDraft.dns_nameserver.join('\n')
		});
		const taDnsDefault = el('textarea', {
			className: 'cd-textarea cd-textarea-sm',
			spellcheck: 'false',
			placeholder: '每行一个国内基础 DNS，例如：\n223.5.5.5\n119.29.29.29',
			value: shuntDraft.dns_default.join('\n')
		});
		const taDnsProxyServer = el('textarea', {
			className: 'cd-textarea cd-textarea-sm',
			spellcheck: 'false',
			placeholder: '用于解析节点自身域名（留空则复用 default-nameserver），例如：\n223.5.5.5\n119.29.29.29',
			value: shuntDraft.dns_proxy_server.join('\n')
		});
		const taDnsFallback = el('textarea', {
			className: 'cd-textarea cd-textarea-sm',
			spellcheck: 'false',
			placeholder: '每行一个海外 DNS / DoH，例如：\nhttps://1.1.1.1/dns-query\nhttps://dns.google/dns-query',
			value: shuntDraft.dns_fallback.join('\n')
		});
		const taFakeIpFilter = el('textarea', {
			className: 'cd-textarea cd-textarea-sm',
			spellcheck: 'false',
			placeholder: '每行一个跳过 Fake-IP 的域名，例如：\n*.lan\n*.ts.net',
			value: shuntDraft.fake_ip_filter.join('\n')
		});

		const lanAclModeVal = el('span', { textContent: optionLabel('lan_acl_mode', shuntDraft.lan_acl_mode) });
		const lanAclModeBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => openPicker('局域网设备代理策略', PICKER_OPTIONS.lan_acl_mode, shuntDraft.lan_acl_mode, (v, lbl) => {
				shuntDraft.lan_acl_mode = v;
				lanAclModeVal.textContent = lbl;
			})
		}, [lanAclModeVal, el('span', { innerHTML: ICONS.chevron })]);

		const taLanIps = el('textarea', {
			className: 'cd-textarea cd-textarea-sm',
			spellcheck: 'false',
			placeholder: '每行一个局域网 IP 或 CIDR，例如：\n192.168.6.50\n192.168.6.100/32',
			value: shuntDraft.lan_acl_ips.join('\n')
		});
		const taLanMacs = el('textarea', {
			className: 'cd-textarea cd-textarea-sm',
			spellcheck: 'false',
			placeholder: '每行一个设备 MAC 地址，例如：\nAA:BB:CC:DD:EE:FF',
			value: shuntDraft.lan_acl_macs.join('\n')
		});

		const saveShuntConfig = async (applyReload) => {
			if (!uci.get('concord', 'shunt')) {
				uci.add('concord', 'shunt', 'shunt');
			}
			uci.set('concord', 'shunt', 'enabled', shuntDraft.enabled ? '1' : '0');
			uci.set('concord', 'shunt', 'apply_mode', shuntDraft.apply_mode);
			uci.set('concord', 'shunt', 'route_ads', shuntDraft.route_ads);
			uci.set('concord', 'shunt', 'route_aigc', shuntDraft.route_aigc);
			uci.set('concord', 'shunt', 'route_streaming', shuntDraft.route_streaming);
			uci.set('concord', 'shunt', 'route_google', shuntDraft.route_google);
			uci.set('concord', 'shunt', 'route_telegram', shuntDraft.route_telegram);
			uci.set('concord', 'shunt', 'route_cn', shuntDraft.route_cn);
			uci.set('concord', 'shunt', 'route_default', shuntDraft.route_default);
			uci.set('concord', 'shunt', 'direct_domains', linesToArray(taDirectDomains.value));
			uci.set('concord', 'shunt', 'direct_ips', linesToArray(taDirectIps.value));
			uci.set('concord', 'shunt', 'proxy_domains', linesToArray(taProxyDomains.value));
			uci.set('concord', 'shunt', 'custom_rule', shuntDraft.custom_rules);

			uci.set('concord', 'mixin', 'dns_cn_policy', shuntDraft.dns_cn_policy ? '1' : '0');
			const ns = linesToArray(taDnsNameserver.value);
			const fb = linesToArray(taDnsFallback.value);
			const dd = linesToArray(taDnsDefault.value);
			const ps = linesToArray(taDnsProxyServer.value);
			const fi = linesToArray(taFakeIpFilter.value);
			uci.set('concord', 'mixin', 'dns_nameserver', ns);
			uci.set('concord', 'mixin', 'dns_fallback', fb);
			uci.set('concord', 'mixin', 'dns_default', dd);
			uci.set('concord', 'mixin', 'dns_proxy_server', ps);
			uci.set('concord', 'mixin', 'fake_ip_filter', fi);

			uci.set('concord', 'proxy', 'lan_acl_mode', shuntDraft.lan_acl_mode);
			uci.set('concord', 'proxy', 'lan_acl_ips', linesToArray(taLanIps.value));
			uci.set('concord', 'proxy', 'lan_acl_macs', linesToArray(taLanMacs.value));

			await uci.save();
			await uci.apply();
			if (applyReload && state.status.running) {
				const r = await api.serviceAction('reload');
				showToast(r && r.ok ? '分流规则已保存并热重载生效' : '分流规则已保存，但热重载失败，请查看日志');
			} else {
				showToast('分流规则已保存至 UCI');
			}
			await refreshStatus();
		};

		shuntApplyModeRow.appendChild(el('div', { className: 'cd-row-info' }, [
			el('span', { className: 'cd-row-label', textContent: '规则生效模式' }),
			el('span', { className: 'cd-row-hint', textContent: '选择插在原订阅规则最前，或完全接管分流规则' })
		]));
		shuntApplyModeRow.appendChild(applyModeBtn);

		panels.shunt = el('div', { className: 'cd-panel' + (state.tab === 'shunt' ? ' is-active' : '') }, [
			el('div', { className: 'cd-card-stack' }, [
				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('div', null, [
							el('h2', { className: 'cd-card-title', textContent: '自定义策略组编排' }),
							poolSummaryDesc
						]),
						el('div', { className: 'cd-chip-row' }, [
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand cd-btn-sm',
								textContent: '刷新节点池',
								onClick: async () => {
									await refreshPoolData();
									showToast('节点池已刷新');
								}
							}),
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-primary cd-btn-sm',
								textContent: '新建策略组',
								onClick: () => openGroupModal(null)
							})
						])
					]),
					poolModeNotice,
					el('div', { className: 'cd-table-wrap', style: 'margin-top:12px' }, [
						el('table', { className: 'cd-table' }, [
							el('thead', null, [
								el('tr', null, [
									el('th', { textContent: '策略组名称与类型' }),
									el('th', { textContent: '成员规模' }),
									el('th', { textContent: '筛选条件' }),
									el('th', { textContent: '操作' })
								])
							]),
							customGroupsTbody
						])
					])
				]),

				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('div', null, [
							el('h2', { className: 'cd-card-title', textContent: '场景分流策略' }),
							el('p', { className: 'cd-card-desc', textContent: '按业务类别直接指定出站策略组（自动读取自建策略组或当前配置中的全部策略组，无需手写 YAML）。' })
						])
					]),
					el('div', { className: 'cd-list' }, [
						el('div', { className: 'cd-row' }, [
							el('div', { className: 'cd-row-info' }, [
								el('span', { className: 'cd-row-label', textContent: '启用可视化分流规则引擎' }),
								el('span', { className: 'cd-row-hint', textContent: '由 mixin.uc 在合成运行时配置时自动注入以下分流规则' })
							]),
							shuntEnableSw
						]),
						shuntApplyModeRow,
						makeTargetPickerRow('AIGC 智能服务', 'OpenAI / ChatGPT / Claude / Gemini / Perplexity', 'route_aigc'),
						makeTargetPickerRow('海外流媒体', 'YouTube / Netflix / Disney+ / TikTok', 'route_streaming'),
						makeTargetPickerRow('Google 与 Play 商店', 'Google / GoogleAPIs / Gstatic / Play', 'route_google'),
						makeTargetPickerRow('Telegram', 'GEOSITE telegram 与 GEOIP telegram', 'route_telegram'),
						makeTargetPickerRow('广告与追踪拦截', 'GEOSITE category-ads-all（建议 REJECT）', 'route_ads'),
						makeTargetPickerRow('中国大陆直连', 'GEOSITE cn + GEOIP private + GEOIP CN', 'route_cn'),
						makeTargetPickerRow('默认兜底策略 (MATCH)', '仅在“完全接管分流规则”模式下作为最终兜底', 'route_default')
					])
				]),

				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('div', null, [
							el('h2', { className: 'cd-card-title', textContent: '直连与代理白名单' }),
							el('p', { className: 'cd-card-desc', textContent: '最高优先级规则，每行一条；直连白名单始终优先于场景分流和订阅规则。' })
						])
					]),
					el('div', { className: 'cd-grid-2', style: 'margin-bottom:0' }, [
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: '直连域名白名单 (DIRECT)' }),
							taDirectDomains
						]),
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: '直连 IP / CIDR 白名单 (IPv4 & IPv6)' }),
							taDirectIps
						])
					]),
					el('div', { className: 'cd-field-group', style: 'margin-top:16px' }, [
						el('label', { className: 'cd-field-label', textContent: '强制走代理的域名后缀' }),
						taProxyDomains
					])
				]),

				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('div', null, [
							el('h2', { className: 'cd-card-title', textContent: '自定义分流规则' }),
							el('p', { className: 'cd-card-desc', textContent: '按从上到下顺序优先匹配，支持任意域名、IP 网段、GeoSite、GeoIP 与目标端口。' })
						])
					]),
					el('div', { className: 'cd-form-inline' }, [
						newRuleTypeBtn,
						newRuleValueInp,
						newRuleTargetBtn,
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-primary',
							textContent: '添加规则',
							onClick: () => {
								const val = newRuleValueInp.value.trim();
								if (!val) {
									showToast('请先输入匹配内容');
									return;
								}
								const isIp = newRuleType === 'IP-CIDR' || newRuleType === 'IP-CIDR6' || newRuleType === 'GEOIP';
								const line = isIp
									? (newRuleType + ',' + val + ',' + newRuleTarget + ',no-resolve')
									: (newRuleType + ',' + val + ',' + newRuleTarget);
								shuntDraft.custom_rules.push(line);
								newRuleValueInp.value = '';
								renderCustomRules();
								showToast('已添加规则：' + line);
							}
						})
					]),
					el('div', { className: 'cd-table-wrap' }, [
						el('table', { className: 'cd-table' }, [
							el('thead', null, [
								el('tr', null, [
									el('th', { textContent: '类型' }),
									el('th', { textContent: '匹配值' }),
									el('th', { textContent: '目标出站' }),
									el('th', { textContent: '操作' })
								])
							]),
							customRulesTbody
						])
					])
				]),

				el('div', { className: 'cd-grid-2', style: 'margin-bottom:0' }, [
					el('section', { className: 'cd-card cd-card-stack' }, [
						el('div', { className: 'cd-card-head', style: 'margin-bottom:0' }, [
							el('h2', { className: 'cd-card-title', textContent: 'DNS 分流策略' })
						]),
						el('div', { className: 'cd-row' }, [
							el('div', { className: 'cd-row-info' }, [
								el('span', { className: 'cd-row-label', textContent: '国内域名优先国内 DNS (geosite:cn)' }),
								el('span', { className: 'cd-row-hint', textContent: '避免国内 CDN 绕路，同时防止海外域名 DNS 污染' })
							]),
							dnsCnPolicySw
						]),
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: '国内 DNS / DoH (nameserver)' }),
							taDnsNameserver
						]),
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: '国内基础 DNS (default-nameserver)' }),
							taDnsDefault
						]),
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: '节点域名专用 DNS (proxy-server-nameserver)' }),
							taDnsProxyServer
						]),
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: '海外防污染 DoH (fallback)' }),
							taDnsFallback
						]),
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: 'Fake-IP 排除域名 (fake-ip-filter)' }),
							taFakeIpFilter
						])
					]),

					el('section', { className: 'cd-card cd-card-stack' }, [
						el('div', { className: 'cd-card-head', style: 'margin-bottom:0' }, [
							el('h2', { className: 'cd-card-title', textContent: '局域网设备访问控制' })
						]),
						el('div', { className: 'cd-row' }, [
							el('div', { className: 'cd-row-info' }, [
								el('span', { className: 'cd-row-label', textContent: '设备代理范围' }),
								el('span', { className: 'cd-row-hint', textContent: '在 nftables 层按源 IP 或 MAC 精确分流' })
							]),
							lanAclModeBtn
						]),
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: '设备 IPv4 地址 / 网段列表' }),
							taLanIps
						]),
						el('div', { className: 'cd-field-group' }, [
							el('label', { className: 'cd-field-label', textContent: '设备 MAC 地址列表' }),
							taLanMacs
						])
					])
				]),

				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head', style: 'margin-bottom:0' }, [
						el('div', null, [
							el('h3', { className: 'cd-card-title', textContent: '保存并应用分流规则' }),
							el('p', { className: 'cd-card-desc', textContent: '保存后会由 ucode 重新合成 runtime.yaml，通过 concord -t 预检并触发 SIGHUP 热重载。' })
						]),
						el('div', { className: 'cd-chip-row' }, [
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand',
								textContent: '仅保存规则',
								onClick: () => saveShuntConfig(false)
							}),
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-primary',
								textContent: '保存并热重载',
								onClick: () => saveShuntConfig(true)
							})
						])
					])
				])
			])
		]);

		// ==================== PANEL 3: PROFILES & SUBSCRIPTIONS ====================
		refs.subNameInput = el('input', { type: 'text', className: 'cd-input', placeholder: '订阅名称（如：自建双栈）' });
		refs.subUrlInput = el('input', { type: 'url', className: 'cd-input', placeholder: '订阅地址 (Clash YAML URL)' });
		refs.subUaInput = el('input', { type: 'text', className: 'cd-input', value: 'clash.meta', placeholder: 'User-Agent' });
		refs.subsTbody = el('tbody');
		refs.filesTbody = el('tbody');
		refs.editorTitle = el('span', { className: 'cd-badge', textContent: 'mixin.yaml' });
		refs.editorTextarea = el('textarea', {
			className: 'cd-textarea',
			spellcheck: 'false',
			placeholder: '选择上方文件或 mixin.yaml 进行编辑',
			onInput: () => { state.editorDirty = true; }
		});

		const activateProfile = async (profileKey) => {
			uci.set('concord', 'config', 'profile', profileKey);
			await uci.save();
			await uci.apply();
			state.profiles.active = profileKey;
			renderProfilesTables();
			showToast('已选定配置：' + profileKey + '（重启或热重载后生效）');
		};

		let editorLoadSeq = 0;
		const loadIntoEditor = async (kind, name, label) => {
			if (state.editorDirty) {
				if (!window.confirm('编辑器中有未保存的更改，确定要放弃并加载其他文件吗？')) return;
			}
			const seq = ++editorLoadSeq;
			state.editorKind = kind;
			state.editorName = name || '';
			refs.editorTitle.textContent = label || name || kind;
			const r = await api.readFile(kind, name || '');
			if (seq !== editorLoadSeq) return;
			if (r && r.ok) {
				refs.editorTextarea.value = r.content || '';
				refs.editorTextarea.readOnly = (kind === 'runtime' || kind === 'subscription');
			} else {
				refs.editorTextarea.value = '';
				showToast('读取失败：' + ((r && r.error) || '文件不存在'));
			}
			state.editorDirty = false;
		};

		const formatSubCronLabel = (expr) => {
			const val = String(expr || '30 3 * * *').trim();
			const hit = (PICKER_OPTIONS.sub_update_cron || []).find((o) => o.value === val);
			return hit ? hit.label : val;
		};

		const renderProfilesTables = () => {
			const isPool = state.profileMode === 'pool';
			const active = state.profiles.active || '';
			const poolCounts = {};
			for (const src of ((state.pool && state.pool.sources) || [])) poolCounts[src.id] = src.count;
			if (refs.subsPoolTh) refs.subsPoolTh.textContent = isPool ? '加入节点池' : '状态';
			refs.subsTbody.innerHTML = '';
			const subs = state.profiles.subscriptions || [];
			if (subs.length === 0) {
				refs.subsTbody.appendChild(el('tr', null, [
					el('td', { colSpan: '6', textContent: '暂无远程订阅，可在上方添加（新增订阅默认关闭自动更新，可按订阅独立开关并自选更新时间）。' })
				]));
			} else {
				for (const s of subs) {
					const key = 'subscription:' + s.id;
					const isAct = !isPool && active === key;
					const poolOn = s.pool_enabled !== false;
					const curCron = s.update_cron || '30 3 * * *';
					const cronLbl = el('span', { textContent: formatSubCronLabel(curCron) });
					const cronBtn = el('button', {
						type: 'button',
						className: 'cd-picker-trigger cd-picker-trigger-sm',
						title: '设置订阅「' + s.name + '」的定时更新时间',
						onClick: () => {
							openPicker('订阅「' + s.name + '」更新时间', PICKER_OPTIONS.sub_update_cron, s.update_cron || '30 3 * * *', async (v) => {
								let nextCron = v;
								if (v === '__custom__') {
									const entered = window.prompt('请输入标准 5 段 Cron 表达式（分 时 日 月 周），例如 30 3 * * *：', s.update_cron || '30 3 * * *');
									if (entered == null) return;
									nextCron = entered.trim();
									if (!/^[0-9*,/-]+(\s+[0-9*,/-]+){4}$/.test(nextCron)) {
										showToast('Cron 格式无效，请输入标准 5 段表达式');
										return;
									}
								}
								cronBtn.disabled = true;
								const r = await api.saveSubscription({
									id: s.id,
									name: s.name,
									url: s.url,
									user_agent: s.user_agent || 'clash.meta',
									auto_update: !!s.auto_update,
									update_cron: nextCron,
									pool_enabled: poolOn
								});
								cronBtn.disabled = false;
								if (r && r.ok) {
									s.update_cron = nextCron;
									cronLbl.textContent = formatSubCronLabel(nextCron);
									showToast('订阅「' + s.name + '」更新时间已设为：' + formatSubCronLabel(nextCron) + (s.auto_update ? '' : '（开启左侧开关后生效）'));
								} else {
									showToast('保存更新时间失败：' + ((r && r.error) || '未知错误'));
								}
							});
						}
					}, [cronLbl, el('span', { innerHTML: ICONS.chevron })]);
					const autoSw = el('button', {
						type: 'button',
						role: 'switch',
						className: 'cd-switch',
						'aria-label': '自动更新 ' + s.name,
						'aria-checked': s.auto_update ? 'true' : 'false',
						onClick: async () => {
							const next = !s.auto_update;
							autoSw.disabled = true;
							const r = await api.saveSubscription({
								id: s.id,
								name: s.name,
								url: s.url,
								user_agent: s.user_agent || 'clash.meta',
								auto_update: next,
								update_cron: s.update_cron || '30 3 * * *',
								pool_enabled: poolOn
							});
							autoSw.disabled = false;
							if (r && r.ok) {
								s.auto_update = next;
								autoSw.setAttribute('aria-checked', next ? 'true' : 'false');
								showToast((next ? '已开启' : '已关闭') + '订阅「' + s.name + '」的定时更新（' + formatSubCronLabel(s.update_cron) + '）');
							} else {
								showToast('更新自动订阅开关失败');
							}
						}
					});
					const poolSw = el('button', {
						type: 'button',
						role: 'switch',
						className: 'cd-switch',
						'aria-label': '加入节点池 ' + s.name,
						'aria-checked': poolOn ? 'true' : 'false',
						onClick: async () => {
							const next = !(s.pool_enabled !== false);
							poolSw.disabled = true;
							const r = await api.saveSubscription({
								id: s.id,
								name: s.name,
								url: s.url,
								user_agent: s.user_agent || 'clash.meta',
								auto_update: !!s.auto_update,
								update_cron: s.update_cron || '30 3 * * *',
								pool_enabled: next
							});
							poolSw.disabled = false;
							if (r && r.ok) {
								s.pool_enabled = next;
								poolSw.setAttribute('aria-checked', next ? 'true' : 'false');
								showToast((next ? '已将「' : '已移出节点池：「') + s.name + '」（热重载后生效）');
								await refreshPoolData();
							} else {
								showToast('更新节点池开关失败');
							}
						}
					});
					const nodeCount = poolCounts[s.id];
					refs.subsTbody.appendChild(el('tr', null, [
						el('td', null, [
							el('strong', { textContent: s.name }),
							isPool && poolOn && s.downloaded && nodeCount != null
								? el('span', { className: 'cd-badge cd-badge-active', textContent: nodeCount + ' 节点', style: 'margin-left:8px' })
								: null,
							isAct ? el('span', { className: 'cd-badge cd-badge-active', textContent: '当前使用', style: 'margin-left:8px' }) : null
						]),
						el('td', { className: 'cd-num', textContent: s.downloaded ? fmtBytes(s.size) : '未拉取' }),
						el('td', { className: 'cd-num', textContent: s.updated_at || '从未更新' }),
						el('td', null, [
							isPool ? poolSw : el('span', { className: 'cd-field-hint', textContent: isAct ? '单订阅启用' : '备用' })
						]),
						el('td', null, [
							el('div', { className: 'cd-sub-schedule' }, [autoSw, cronBtn])
						]),
						el('td', null, [
							el('div', { className: 'cd-chip-row' }, [
								el('button', {
									type: 'button',
									className: 'cd-btn cd-btn-sand cd-btn-sm',
									textContent: '立即拉取',
									onClick: async () => {
										showToast('正在拉取订阅：' + s.name);
										const r = await api.updateSubscription(s.id);
										showToast(r && r.ok ? '订阅更新成功' : '订阅拉取失败');
										await refreshProfiles();
										await refreshPoolData();
									}
								}),
								!isPool ? el('button', {
									type: 'button',
									className: 'cd-btn cd-btn-primary cd-btn-sm',
									textContent: isAct ? '已选定' : '启用',
									disabled: isAct,
									onClick: () => activateProfile(key)
								}) : null,
								el('button', {
									type: 'button',
									className: 'cd-btn cd-btn-sand cd-btn-sm',
									textContent: '查看',
									onClick: () => loadIntoEditor('subscription', s.id, s.name + '.yaml (只读)')
								}),
								el('button', {
									type: 'button',
									className: 'cd-btn cd-btn-danger cd-btn-sm',
									textContent: '删除',
									disabled: isAct,
									title: isAct ? '当前使用中，无法删除' : '删除此订阅',
									onClick: async () => {
										if (isAct) {
											showToast('当前使用中，无法删除该订阅，请先切换到其他配置');
											return;
										}
										if (!window.confirm('确定要删除订阅「' + s.name + '」吗？此操作不可撤销。')) return;
										const r = await api.deleteSubscription(s.id);
										if (r && r.ok) {
											showToast('已删除订阅 ' + s.name);
											await refreshProfiles();
											await refreshPoolData();
										} else {
											showToast('删除失败：' + ((r && r.error) || '删除失败'));
										}
									}
								})
							])
						])
					]));
				}
			}

			refs.filesTbody.innerHTML = '';
			const files = state.profiles.files || [];
			if (files.length === 0) {
				refs.filesTbody.appendChild(el('tr', null, [
					el('td', { colSpan: '3', textContent: '暂无本地配置文件，可点击下方按钮新建 local.yaml。' })
				]));
			} else {
				for (const f of files) {
					const key = 'file:' + f.name;
					const isAct = active === key;
					refs.filesTbody.appendChild(el('tr', null, [
						el('td', null, [
							el('strong', { textContent: f.name }),
							isAct ? el('span', { className: 'cd-badge cd-badge-active', textContent: '当前使用', style: 'margin-left:8px' }) : null
						]),
						el('td', { className: 'cd-num', textContent: fmtBytes(f.size) }),
						el('td', null, [
							el('div', { className: 'cd-chip-row' }, [
								el('button', {
									type: 'button',
									className: 'cd-btn cd-btn-primary cd-btn-sm',
									textContent: isAct ? '已选定' : '启用',
									disabled: isAct,
									onClick: () => activateProfile(key)
								}),
								el('button', {
									type: 'button',
									className: 'cd-btn cd-btn-sand cd-btn-sm',
									textContent: '编辑',
									onClick: () => loadIntoEditor('profile', f.name, f.name)
								}),
								el('button', {
									type: 'button',
									className: 'cd-btn cd-btn-danger cd-btn-sm',
									textContent: '删除',
									disabled: isAct,
									title: isAct ? '当前使用中，无法删除' : '删除此配置文件',
									onClick: async () => {
										if (isAct) {
											showToast('当前使用中，无法删除该配置文件，请先切换到其他配置');
											return;
										}
										if (!window.confirm('确定要删除本地配置「' + f.name + '」吗？此操作不可撤销。')) return;
										const r = await api.deleteProfile(f.name);
										if (r && r.ok) {
											showToast('已删除 ' + f.name);
											await refreshProfiles();
										} else {
											showToast('删除失败：' + ((r && r.error) || '删除失败'));
										}
									}
								})
							])
						])
					]));
				}
			}
		};

		const refreshProfiles = async () => {
			state.profiles = await api.listProfiles().catch(() => state.profiles);
			renderProfilesTables();
		};

		// ==================== TSUBASA / YAMABIKO SIDECAR MANAGER ====================
		refs.tsubasaYamabikoMeta = el('span', { className: 'cd-row-hint' });
		refs.tsubasaClientMeta = el('span', { className: 'cd-row-hint' });
		refs.tsubasaEngineBadge = el('span', { className: 'cd-badge', textContent: '检测核心能力' });
		refs.tsubasaEngineSpan = el('span', { textContent: optionLabel('tsubasa_engine', (state.tsubasa && state.tsubasa.engine) || 'auto') });
		refs.tsubasaStorageSpan = el('span', { textContent: optionLabel('tsubasa_storage', (state.tsubasa && state.tsubasa.bin_storage) || 'tmpfs') });
		refs.tsubasaMaxSubSpan = el('span', { textContent: optionLabel('tsubasa_max_sub', String(state.tsubasa && state.tsubasa.max_sub_tunnels != null ? state.tsubasa.max_sub_tunnels : 4)) });
		refs.tsubasaUploadMeta = el('span', { className: 'cd-row-hint' });
		refs.tsubasaProgressFill = el('div', { className: 'cd-progress-fill' });
		refs.tsubasaProgressBar = el('div', { className: 'cd-progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, [
			refs.tsubasaProgressFill
		]);
		refs.tsubasaUploadStatus = el('div', { className: 'cd-upload-status', hidden: true }, [
			refs.tsubasaUploadMeta,
			refs.tsubasaProgressBar
		]);
		refs.tsubasaTbody = el('tbody');

		const setTsubasaUploadProgress = (pct) => {
			const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
			refs.tsubasaProgressFill.style.transform = 'scaleX(' + (clamped / 100) + ')';
			refs.tsubasaProgressBar.setAttribute('aria-valuenow', String(clamped));
		};

		let tsubasaUploadKind = 'yamabiko';
		refs.tsubasaFileInput = el('input', {
			type: 'file',
			hidden: true,
			accept: '.gz,.tgz,.bin,application/gzip,application/octet-stream,*',
			onChange: async () => {
				const file = refs.tsubasaFileInput.files && refs.tsubasaFileInput.files[0];
				refs.tsubasaFileInput.value = '';
				if (!file) return;
				if (file.size === 0) { showToast('所选文件为空'); return; }
				const kind = tsubasaUploadKind;
				const label = kind === 'client' ? 'tsubasa-client' : 'yamabiko';
				refs.tsubasaUploadStatus.hidden = false;
				setTsubasaUploadProgress(0);
				refs.tsubasaUploadMeta.textContent = '准备上传 ' + label + '：' + file.name + ' (' + fmtBytes(file.size) + ')';
				try {
					await api.uploadCoreFile(file, (pct, loaded, total) => {
						setTsubasaUploadProgress(pct);
						refs.tsubasaUploadMeta.textContent = '正在上传 ' + file.name + '：' + pct + '% (' + fmtBytes(loaded) + ' / ' + fmtBytes(total) + ')';
					});
					setTsubasaUploadProgress(100);
					refs.tsubasaUploadMeta.textContent = '上传完成，正在解压并校验架构 (-version)...';
					const res = await api.tsubasaInstallUploaded(kind, file.name);
					if (res && res.ok) {
						refs.tsubasaUploadMeta.textContent = label + ' 安装成功：' + (res.output || '完成');
						showToast(label + ' 已就绪');
						if (res.status) { state.tsubasa = res.status; renderTsubasaSection(); }
						else await refreshTsubasa();
					} else {
						const errTxt = (res && res.output) || '安装失败，请检查文件格式与架构';
						refs.tsubasaUploadMeta.textContent = '安装失败：' + errTxt;
						showToast(label + ' 安装失败：' + errTxt.slice(0, 80));
					}
				} catch (err) {
					const em = (err && err.message) || String(err);
					refs.tsubasaUploadMeta.textContent = '上传出错：' + em;
					showToast('上传失败：' + em.slice(0, 80));
				}
			}
		});

		const downloadTsubasaBin = async (kind, btn) => {
			const label = kind === 'client' ? 'tsubasa-client' : 'yamabiko';
			btn.disabled = true;
			btn.setAttribute('aria-busy', 'true');
			showToast('正在从 GitHub 下载 ' + label + '（遵循已配置镜像）');
			try {
				const res = await api.tsubasaDownload(kind, '');
				if (res && res.ok) {
					showToast(label + ' 下载就绪：' + (res.output || '完成'));
					if (res.status) { state.tsubasa = res.status; renderTsubasaSection(); }
					else await refreshTsubasa();
				} else {
					showToast(label + ' 下载失败：' + ((res && res.output) ? res.output.slice(0, 90) : '请检查网络或手动上传'));
				}
			} catch (err) {
				showToast('下载出错：' + (err.message || err));
			} finally {
				btn.disabled = false;
				btn.removeAttribute('aria-busy');
			}
		};

		const tsubasaEngineBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => openPicker('Tsubasa 执行引擎', PICKER_OPTIONS.tsubasa_engine, (state.tsubasa && state.tsubasa.engine) || 'auto', async (v, lbl) => {
				const curSt = (state.tsubasa && state.tsubasa.bin_storage) || 'tmpfs';
				const curMax = state.tsubasa && state.tsubasa.max_sub_tunnels != null ? state.tsubasa.max_sub_tunnels : 4;
				const r = await api.saveTsubasaSettings(curSt, state.tsubasa ? state.tsubasa.auto_download !== false : true, curMax, v);
				if (r && r.ok) {
					refs.tsubasaEngineSpan.textContent = lbl;
					if (r.status) state.tsubasa = r.status;
					renderTsubasaSection();
					await refreshPoolData();
					showToast('已切换 Tsubasa 执行引擎（重载服务后生效）');
				}
			})
		}, [refs.tsubasaEngineSpan, el('span', { innerHTML: ICONS.chevron })]);

		const tsubasaStorageBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => openPicker('Tsubasa 程序存放位置', PICKER_OPTIONS.tsubasa_storage, (state.tsubasa && state.tsubasa.bin_storage) || 'tmpfs', async (v, lbl) => {
				const curMax = state.tsubasa && state.tsubasa.max_sub_tunnels != null ? state.tsubasa.max_sub_tunnels : 4;
				const curEng = (state.tsubasa && state.tsubasa.engine) || 'auto';
				const r = await api.saveTsubasaSettings(v, state.tsubasa ? state.tsubasa.auto_download !== false : true, curMax, curEng);
				if (r && r.ok) {
					refs.tsubasaStorageSpan.textContent = lbl;
					if (r.status) state.tsubasa = r.status;
					renderTsubasaSection();
					showToast('已切换 Tsubasa 存储位置');
				}
			})
		}, [refs.tsubasaStorageSpan, el('span', { innerHTML: ICONS.chevron })]);

		const tsubasaMaxSubBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => openPicker('订阅自动转译并发上限', PICKER_OPTIONS.tsubasa_max_sub, String(state.tsubasa && state.tsubasa.max_sub_tunnels != null ? state.tsubasa.max_sub_tunnels : 4), async (v, lbl) => {
				const curSt = (state.tsubasa && state.tsubasa.bin_storage) || 'tmpfs';
				const curEng = (state.tsubasa && state.tsubasa.engine) || 'auto';
				const r = await api.saveTsubasaSettings(curSt, state.tsubasa ? state.tsubasa.auto_download !== false : true, Number(v), curEng);
				if (r && r.ok) {
					refs.tsubasaMaxSubSpan.textContent = lbl;
					if (r.status) state.tsubasa = r.status;
					renderTsubasaSection();
					showToast('已更新订阅 Tsubasa 并发上限（重载服务后生效）');
				}
			})
		}, [refs.tsubasaMaxSubSpan, el('span', { innerHTML: ICONS.chevron })]);

		// Tsubasa Log Modal
		let tsubLogId = '';
		let tsubLogReturnFocus = null;
		const tsubLogTitle = el('h3', { className: 'cd-sheet-title', textContent: 'Tsubasa 隧道日志' });
		const tsubLogPre = el('pre', { className: 'cd-log-pre', textContent: '暂无日志' });
		const loadTsubasaLog = async () => {
			if (!tsubLogId) return;
			const r = await api.tsubasaLog(tsubLogId, 200).catch(() => null);
			tsubLogPre.textContent = (r && r.ok && r.log) ? r.log : '暂无日志输出（请确认隧道已启用并重载服务）';
			tsubLogPre.scrollTop = tsubLogPre.scrollHeight;
		};
		const tsubasaLogBackdrop = el('div', {
			className: 'cd-modal-backdrop',
			'aria-hidden': 'true',
			onClick: (ev) => { if (ev.target === tsubasaLogBackdrop) closeTsubasaLogModal(); }
		}, [
			el('div', { className: 'cd-modal', role: 'dialog', 'aria-modal': 'true' }, [
				el('div', { className: 'cd-sheet-head', style: 'margin-bottom:0' }, [
					tsubLogTitle,
					el('div', { className: 'cd-chip-row' }, [
						el('button', { type: 'button', className: 'cd-btn cd-btn-sand cd-btn-sm', textContent: '刷新', onClick: loadTsubasaLog }),
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-icon',
							'aria-label': '关闭日志窗口',
							innerHTML: ICONS.close,
							onClick: () => closeTsubasaLogModal()
						})
					])
				]),
				el('div', { className: 'cd-modal-body' }, [tsubLogPre])
			])
		]);
		closeTsubasaLogModal = () => {
			const wasOpen = tsubasaLogBackdrop.classList.contains('is-open');
			tsubasaLogBackdrop.classList.remove('is-open');
			tsubasaLogBackdrop.setAttribute('aria-hidden', 'true');
			tsubLogId = '';
			if (wasOpen && tsubLogReturnFocus && typeof tsubLogReturnFocus.focus === 'function') tsubLogReturnFocus.focus();
			tsubLogReturnFocus = null;
		};
		const openTsubasaLogModal = (t) => {
			tsubLogReturnFocus = document.activeElement || null;
			tsubLogId = t.id;
			tsubLogTitle.textContent = '隧道日志：' + (t.name || t.id);
			tsubLogPre.textContent = '加载中...';
			tsubasaLogBackdrop.classList.add('is-open');
			tsubasaLogBackdrop.setAttribute('aria-hidden', 'false');
			loadTsubasaLog();
		};

		// Tsubasa Tunnel Editor Modal
		let tmDraft = null;
		let tmReturnFocus = null;
		const tmTitle = el('h3', { className: 'cd-sheet-title' });
		const tmLinkInp = el('input', { type: 'text', className: 'cd-input', placeholder: '粘贴 tsubasa://password@host:port?...#名称 一键自动填充' });
		const tmNameInp = el('input', { type: 'text', className: 'cd-input', placeholder: '例如：日本抗丢包 / 洛杉矶线路' });
		const tmServerInp = el('input', { type: 'text', className: 'cd-input', placeholder: '例如：1.2.3.4:15300 或 host:15300-15363（逗号分隔多出口）' });
		const tmPortInp = el('input', { type: 'text', className: 'cd-input', placeholder: '10801' });
		const tmPassInp = el('input', { type: 'password', className: 'cd-input', placeholder: '服务端预共享密码（PSK）', autocomplete: 'new-password' });
		const tmTunAddrInp = el('input', { type: 'text', className: 'cd-input', placeholder: '10.9.0.2/24' });
		const tmLookNameInp = el('input', { type: 'text', className: 'cd-input', placeholder: '可选，如 www.cloudflare.com（QUIC/TLS 伪装 SNI）' });
		const tmMtuInp = el('input', { type: 'text', className: 'cd-input', placeholder: '0（默认 1452，QUIC 1250）' });
		const tmKeepaliveInp = el('input', { type: 'text', className: 'cd-input', placeholder: '0（默认 15s，QUIC 27s）' });
		const tmExtraIpsInp = el('input', { type: 'text', className: 'cd-input', placeholder: '可选，附加直连放行 IP 或域名，空格分隔' });

		const tmModeLbl = el('span');
		const tmTransportLbl = el('span');
		const tmLookLbl = el('span');
		const tmHelloLbl = el('span');
		const tmPathsLbl = el('span');

		const tmFecSw = el('button', { type: 'button', role: 'switch', className: 'cd-switch', 'aria-label': '启用 FEC 前向纠错', 'aria-checked': 'true' });
		const tmPqSw = el('button', { type: 'button', role: 'switch', className: 'cd-switch', 'aria-label': '启用 ML-KEM-768 后量子密钥交换', 'aria-checked': 'true' });
		const tmStreamsTcpSw = el('button', { type: 'button', role: 'switch', className: 'cd-switch', 'aria-label': '启用 TCP 代理流', 'aria-checked': 'true' });
		const tmStreamsUdpSw = el('button', { type: 'button', role: 'switch', className: 'cd-switch', 'aria-label': '启用 UDP 代理流', 'aria-checked': 'true' });
		const tmEnabledSw = el('button', { type: 'button', role: 'switch', className: 'cd-switch', 'aria-label': '启用此隧道', 'aria-checked': 'true' });

		const tmYamabikoOnlyBox = el('div', { className: 'cd-list', style: 'margin-top:8px' }, [
			el('div', { className: 'cd-row' }, [
				el('div', { className: 'cd-row-info' }, [
					el('span', { className: 'cd-row-label', textContent: '隧道内部地址 (tun-addr)' }),
					el('span', { className: 'cd-row-hint', textContent: '纯代理模式仅用于隧道协商，不会创建系统虚拟网卡或改写路由' })
				]),
				el('div', { style: 'width:180px' }, [tmTunAddrInp])
			]),
			el('div', { className: 'cd-row' }, [
				el('div', { className: 'cd-row-info' }, [
					el('span', { className: 'cd-row-label', textContent: '启用 TCP 代理流 (streams.tcp)' }),
					el('span', { className: 'cd-row-hint', textContent: '通过 Tsubasa 隧道承载 SOCKS5 TCP 连接（必开）' })
				]),
				tmStreamsTcpSw
			]),
			el('div', { className: 'cd-row' }, [
				el('div', { className: 'cd-row-info' }, [
					el('span', { className: 'cd-row-label', textContent: '启用 UDP 代理流 (streams.udp)' }),
					el('span', { className: 'cd-row-hint', textContent: '需要服务端支持 UDP 流转发；开启后同步打开节点池 UDP 支持' })
				]),
				tmStreamsUdpSw
			])
		]);

		const syncTmForm = () => {
			if (!tmDraft) return;
			tmNameInp.value = tmDraft.name || '';
			tmServerInp.value = tmDraft.server || '';
			tmPortInp.value = String(tmDraft.listen_port || 10801);
			tmPassInp.value = tmDraft.password || '';
			tmPassInp.placeholder = (tmDraft.id && tmDraft.has_password) ? '留空保持原密码不变' : '服务端预共享密码（PSK）';
			tmTunAddrInp.value = tmDraft.tun_addr || '10.9.0.2/24';
			tmLookNameInp.value = tmDraft.look_name || '';
			tmMtuInp.value = tmDraft.mtu ? String(tmDraft.mtu) : '';
			tmKeepaliveInp.value = tmDraft.keepalive ? String(tmDraft.keepalive) : '';
			tmExtraIpsInp.value = tmDraft.extra_ips || '';
			tmModeLbl.textContent = optionLabel('tsubasa_mode', tmDraft.mode);
			tmTransportLbl.textContent = optionLabel('tsubasa_transport', tmDraft.transport);
			tmLookLbl.textContent = optionLabel('tsubasa_look', tmDraft.look);
			tmHelloLbl.textContent = optionLabel('tsubasa_hello', tmDraft.hello || '');
			tmPathsLbl.textContent = optionLabel('tsubasa_paths', String(tmDraft.paths || 4));
			tmFecSw.setAttribute('aria-checked', tmDraft.fec ? 'true' : 'false');
			tmPqSw.setAttribute('aria-checked', tmDraft.pq !== false ? 'true' : 'false');
			tmStreamsTcpSw.setAttribute('aria-checked', tmDraft.streams_tcp ? 'true' : 'false');
			tmStreamsUdpSw.setAttribute('aria-checked', tmDraft.streams_udp ? 'true' : 'false');
			tmEnabledSw.setAttribute('aria-checked', tmDraft.enabled ? 'true' : 'false');
			tmYamabikoOnlyBox.hidden = tmDraft.mode === 'udp_tunnel';
		};

		tmFecSw.addEventListener('click', () => { if (!tmDraft) return; tmDraft.fec = !tmDraft.fec; syncTmForm(); });
		tmPqSw.addEventListener('click', () => { if (!tmDraft) return; tmDraft.pq = tmDraft.pq === false; syncTmForm(); });
		tmStreamsTcpSw.addEventListener('click', () => { if (!tmDraft) return; tmDraft.streams_tcp = !tmDraft.streams_tcp; syncTmForm(); });
		tmStreamsUdpSw.addEventListener('click', () => { if (!tmDraft) return; tmDraft.streams_udp = !tmDraft.streams_udp; syncTmForm(); });
		tmEnabledSw.addEventListener('click', () => { if (!tmDraft) return; tmDraft.enabled = !tmDraft.enabled; syncTmForm(); });
		tmNameInp.addEventListener('input', () => { if (tmDraft) tmDraft.name = tmNameInp.value; });
		tmServerInp.addEventListener('input', () => { if (tmDraft) tmDraft.server = tmServerInp.value; });
		tmPortInp.addEventListener('input', () => { if (tmDraft) tmDraft.listen_port = tmPortInp.value; });
		tmPassInp.addEventListener('input', () => { if (tmDraft) tmDraft.password = tmPassInp.value; });
		tmTunAddrInp.addEventListener('input', () => { if (tmDraft) tmDraft.tun_addr = tmTunAddrInp.value; });
		tmLookNameInp.addEventListener('input', () => { if (tmDraft) tmDraft.look_name = tmLookNameInp.value; });
		tmMtuInp.addEventListener('input', () => { if (tmDraft) tmDraft.mtu = tmMtuInp.value; });
		tmKeepaliveInp.addEventListener('input', () => { if (tmDraft) tmDraft.keepalive = tmKeepaliveInp.value; });
		tmExtraIpsInp.addEventListener('input', () => { if (tmDraft) tmDraft.extra_ips = tmExtraIpsInp.value; });

		const tmHelloBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => tmDraft && openPicker('QUIC Hello 伪装模式 (原生核心)', PICKER_OPTIONS.tsubasa_hello, tmDraft.hello || '', (v) => {
				tmDraft.hello = v;
				syncTmForm();
			})
		}, [tmHelloLbl, el('span', { innerHTML: ICONS.chevron })]);

		const tmModeBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => tmDraft && openPicker('选择隧道工作模式', PICKER_OPTIONS.tsubasa_mode, tmDraft.mode, (v) => {
				tmDraft.mode = v;
				syncTmForm();
			})
		}, [tmModeLbl, el('span', { innerHTML: ICONS.chevron })]);

		const tmTransportBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => tmDraft && openPicker('选择传输层', PICKER_OPTIONS.tsubasa_transport, tmDraft.transport, (v) => {
				tmDraft.transport = v;
				syncTmForm();
			})
		}, [tmTransportLbl, el('span', { innerHTML: ICONS.chevron })]);

		const tmLookBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => tmDraft && openPicker('选择流量伪装模式', PICKER_OPTIONS.tsubasa_look, tmDraft.look, (v) => {
				tmDraft.look = v;
				tmDraft.obfs = !v;
				syncTmForm();
			})
		}, [tmLookLbl, el('span', { innerHTML: ICONS.chevron })]);

		const tmPathsBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => tmDraft && openPicker('选择多路径并发数', PICKER_OPTIONS.tsubasa_paths, String(tmDraft.paths || 4), (v) => {
				tmDraft.paths = Number(v) || 4;
				syncTmForm();
			})
		}, [tmPathsLbl, el('span', { innerHTML: ICONS.chevron })]);

		const saveTsubasaModal = async (andReload) => {
			if (!tmDraft) return;
			const payload = {
				id: tmDraft.id || '',
				enabled: !!tmDraft.enabled,
				name: String(tmNameInp.value || '').trim(),
				mode: tmDraft.mode || 'yamabiko_socks',
				link: '',
				server: String(tmServerInp.value || '').trim(),
				password: String(tmPassInp.value || ''),
				listen_port: Number(String(tmPortInp.value || '').trim()) || 10801,
				tun_addr: String(tmTunAddrInp.value || '').trim() || '10.9.0.2/24',
				transport: tmDraft.transport || 'udp',
				look: tmDraft.look || '',
				look_name: String(tmLookNameInp.value || '').trim(),
				hello: tmDraft.hello || '',
				obfs: !tmDraft.look,
				obfs_prefix: tmDraft.obfs_prefix || '',
				fec: !!tmDraft.fec,
				pq: tmDraft.pq !== false,
				mtu: Number(String(tmMtuInp.value || '').trim()) || 0,
				keepalive: Number(String(tmKeepaliveInp.value || '').trim()) || 0,
				paths: Number(tmDraft.paths) || 4,
				streams_tcp: !!tmDraft.streams_tcp,
				streams_udp: !!tmDraft.streams_udp,
				extra_ips: String(tmExtraIpsInp.value || '').trim()
			};
			if (!payload.name) { showToast('请填写隧道名称'); return; }
			if (!payload.server) { showToast('请填写远端服务器地址'); return; }
			const r = await api.saveTsubasa(payload);
			if (!r || !r.ok) {
				showToast('保存失败：' + ((r && r.error) || '请检查参数'));
				return;
			}
			if (r.status) state.tsubasa = r.status;
			closeTsubasaModal();
			renderTsubasaSection();
			await refreshPoolData();
			if (andReload) {
				showToast('已保存隧道，正在重启旁挂实例并应用配置');
				const rr = await api.serviceAction('reload');
				await refreshTsubasa();
				await refreshStatus(true);
				showToast(rr && rr.ok ? 'Tsubasa 隧道已生效（节点池已同步）' : '已保存，但服务重载失败，请查看日志');
			} else {
				showToast('已保存 Tsubasa 隧道（重载服务后启动生效）');
			}
		};

		const tsubasaModalBackdrop = el('div', {
			className: 'cd-modal-backdrop',
			'aria-hidden': 'true',
			onClick: (ev) => { if (ev.target === tsubasaModalBackdrop) closeTsubasaModal(); }
		}, [
			el('div', { className: 'cd-modal', role: 'dialog', 'aria-modal': 'true' }, [
				el('div', { className: 'cd-sheet-head', style: 'margin-bottom:0' }, [
					tmTitle,
					el('button', {
						type: 'button',
						className: 'cd-btn cd-btn-icon',
						'aria-label': '关闭 Tsubasa 隧道编辑器',
						innerHTML: ICONS.close,
						onClick: () => closeTsubasaModal()
					})
				]),
				el('div', { className: 'cd-modal-body' }, [
					el('div', { className: 'cd-modal-section' }, [
						el('h4', { className: 'cd-modal-section-title', textContent: '一、快速导入 tsubasa:// 链接（可选）' }),
						el('div', { className: 'cd-form-inline' }, [
							tmLinkInp,
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand',
								textContent: '解析链接',
								onClick: async () => {
									const raw = tmLinkInp.value.trim();
									if (!raw) { showToast('请先粘贴 tsubasa:// 分享链接'); return; }
									const r = await api.tsubasaParseLink(raw);
									if (!r || !r.ok || !r.parsed) {
										showToast((r && r.error) || '解析失败，请确认链接格式');
										return;
									}
									const p = r.parsed;
									if (p.name) tmDraft.name = p.name;
									if (p.server) tmDraft.server = p.server;
									if (p.password) tmDraft.password = p.password;
									if (p.tun_addr) tmDraft.tun_addr = p.tun_addr;
									if (p.transport) tmDraft.transport = p.transport;
									tmDraft.look = p.look || '';
									tmDraft.look_name = p.look_name || '';
									tmDraft.hello = p.hello || '';
									tmDraft.obfs = p.obfs !== false;
									tmDraft.obfs_prefix = p.obfs_prefix || '';
									tmDraft.fec = p.fec !== false;
									tmDraft.pq = p.pq !== false;
									tmDraft.mtu = p.mtu || 0;
									tmDraft.keepalive = p.keepalive || 0;
									tmDraft.paths = p.paths || 4;
									tmDraft.streams_udp = p.streams_udp !== false;
									syncTmForm();
									showToast('链接解析成功，已自动填充表单');
								}
							})
						])
					]),
					el('div', { className: 'cd-modal-section' }, [
						el('h4', { className: 'cd-modal-section-title', textContent: '二、基础连接参数' }),
						el('div', { className: 'cd-grid-2', style: 'margin-bottom:0' }, [
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: '隧道名称（节点池显示为 [Tsubasa] 名称）' }),
								tmNameInp
							]),
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: '工作模式' }),
								tmModeBtn
							]),
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: '远端服务端地址 (host:port 或多出口逗号分隔)' }),
								tmServerInp
							]),
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: '本地监听端口 (127.0.0.1)' }),
								tmPortInp
							])
						]),
						el('div', { className: 'cd-field-group', style: 'margin-top:8px' }, [
							el('label', { className: 'cd-field-label', textContent: '预共享密码 (通过环境变量 TSUBASA_PASSWORD 安全注入)' }),
							tmPassInp
						])
					]),
					el('div', { className: 'cd-modal-section' }, [
						el('h4', { className: 'cd-modal-section-title', textContent: '三、抗丢包、伪装与流转发设置' }),
						el('div', { className: 'cd-grid-2', style: 'margin-bottom:0' }, [
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: '传输层协议' }),
								tmTransportBtn
							]),
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: '多路径并发数 (paths)' }),
								tmPathsBtn
							]),
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: '流量伪装 (look / obfs)' }),
								tmLookBtn
							]),
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: '伪装 SNI 域名 (sni / look-name)' }),
								tmLookNameInp
							]),
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: 'QUIC Hello 模式 (原生核心)' }),
								tmHelloBtn
							]),
							el('div', { className: 'cd-field-group' }, [
								el('label', { className: 'cd-field-label', textContent: 'MTU 负载上限 / Keepalive 秒数（可选）' }),
								el('div', { className: 'cd-grid-2', style: 'margin-bottom:0' }, [tmMtuInp, tmKeepaliveInp])
							])
						]),
						el('div', { className: 'cd-list', style: 'margin-top:8px' }, [
							el('div', { className: 'cd-row' }, [
								el('div', { className: 'cd-row-info' }, [
									el('span', { className: 'cd-row-label', textContent: '启用后量子密钥交换 (pq: ML-KEM-768)' }),
									el('span', { className: 'cd-row-hint', textContent: 'ackd7/concord 原生支持，默认开启' })
								]),
								tmPqSw
							]),
							el('div', { className: 'cd-row' }, [
								el('div', { className: 'cd-row-info' }, [
									el('span', { className: 'cd-row-label', textContent: '启用 FEC + HARQ 前向纠错' }),
									el('span', { className: 'cd-row-hint', textContent: '丢包时直接本地重建分组，无需等待重传（Tsubasa 核心特性）' })
								]),
								tmFecSw
							]),
							el('div', { className: 'cd-row' }, [
								el('div', { className: 'cd-row-info' }, [
									el('span', { className: 'cd-row-label', textContent: '启用此隧道' }),
									el('span', { className: 'cd-row-hint', textContent: '启用后随 Concord 启动并自动加入 nogroup 防回环放行' })
								]),
								tmEnabledSw
							])
						]),
						tmYamabikoOnlyBox,
						el('div', { className: 'cd-field-group', style: 'margin-top:8px' }, [
							el('label', { className: 'cd-field-label', textContent: '附加直连放行 IP 或域名（可选，服务端地址已自动放行）' }),
							tmExtraIpsInp
						])
					])
				]),
				el('div', { className: 'cd-modal-foot' }, [
					el('button', { type: 'button', className: 'cd-btn cd-btn-sand', textContent: '取消', onClick: () => closeTsubasaModal() }),
					el('button', { type: 'button', className: 'cd-btn cd-btn-sand', textContent: '仅保存', onClick: () => saveTsubasaModal(false) }),
					el('button', { type: 'button', className: 'cd-btn cd-btn-primary', textContent: '保存并生效', onClick: () => saveTsubasaModal(true) })
				])
			])
		]);

		closeTsubasaModal = () => {
			const wasOpen = tsubasaModalBackdrop.classList.contains('is-open');
			tsubasaModalBackdrop.classList.remove('is-open');
			tsubasaModalBackdrop.setAttribute('aria-hidden', 'true');
			tmDraft = null;
			if (wasOpen && tmReturnFocus && typeof tmReturnFocus.focus === 'function') tmReturnFocus.focus();
			tmReturnFocus = null;
		};

		const nextFreeTsubasaPort = () => {
			const used = new Set((state.tsubasa && state.tsubasa.tunnels || []).map((x) => Number(x.listen_port)));
			let p = 10801;
			while (used.has(p) && p < 10999) p++;
			return p;
		};

		const openTsubasaModal = (existing) => {
			tmReturnFocus = document.activeElement || null;
			tmLinkInp.value = '';
			if (existing) {
				tmTitle.textContent = '编辑 Tsubasa 隧道：' + (existing.name || existing.id);
				tmDraft = Object.assign({}, existing, { password: '' });
			} else {
				tmTitle.textContent = '新建 Tsubasa 抗丢包隧道';
				tmDraft = {
					id: '',
					enabled: true,
					name: '',
					mode: (state.tsubasa && state.tsubasa.core_native) ? 'native_core' : 'yamabiko_socks',
					server: '',
					password: '',
					has_password: false,
					listen_port: nextFreeTsubasaPort(),
					tun_addr: '10.9.0.2/24',
					transport: 'udp',
					look: '',
					look_name: '',
					hello: '',
					obfs: true,
					obfs_prefix: '',
					fec: true,
					pq: true,
					mtu: 0,
					keepalive: 0,
					paths: 4,
					streams_tcp: true,
					streams_udp: true,
					extra_ips: ''
				};
			}
			syncTmForm();
			tsubasaModalBackdrop.classList.add('is-open');
			tsubasaModalBackdrop.setAttribute('aria-hidden', 'false');
			tmNameInp.focus();
		};

		const renderTsubasaSection = () => {
			const ts = state.tsubasa || {};
			const yb = ts.yamabiko || {};
			const cl = ts.client || {};
			refs.tsubasaEngineSpan.textContent = optionLabel('tsubasa_engine', ts.engine || 'auto');
			refs.tsubasaStorageSpan.textContent = optionLabel('tsubasa_storage', ts.bin_storage || 'tmpfs');
			refs.tsubasaMaxSubSpan.textContent = optionLabel('tsubasa_max_sub', String(ts.max_sub_tunnels != null ? ts.max_sub_tunnels : 4));
			refs.tsubasaEngineBadge.className = 'cd-badge' + (ts.core_native ? ' cd-badge-active' : '');
			refs.tsubasaEngineBadge.textContent = ts.core_native
				? (ts.use_native ? '核心原生支持 Tsubasa v2（直连省内存）' : '核心支持原生（当前强制旁挂）')
				: '旧版核心（自动 Yamabiko 旁挂兼容）';
			refs.tsubasaYamabikoMeta.textContent = yb.installed
				? ('已安装 ' + (yb.version || 'yamabiko') + ' (' + fmtKB(yb.size_kb) + ', ' + (yb.path || '') + ')')
				: ('未安装，点击右侧下载或手动上传 arm64/amd64 二进制 (' + (yb.path || '/tmp/concord/yamabiko') + ')');
			refs.tsubasaClientMeta.textContent = cl.installed
				? ('已安装 ' + (cl.version || 'tsubasa-client') + ' (' + fmtKB(cl.size_kb) + ', ' + (cl.path || '') + ')')
				: ('未安装，仅原生 UDP 隧道模式需要 (' + (cl.path || '/tmp/concord/tsubasa-client') + ')');

			refs.tsubasaTbody.innerHTML = '';
			const tunnels = Array.isArray(ts.tunnels) ? ts.tunnels : [];
			const subTunnels = Array.isArray(ts.sub_tunnels) ? ts.sub_tunnels : [];
			if (tunnels.length === 0 && subTunnels.length === 0) {
				refs.tsubasaTbody.appendChild(el('tr', null, [
					el('td', { colSpan: 6, className: 'cd-empty', textContent: '尚未配置 Tsubasa 隧道。支持两种方式：直接订阅含 type: tsubasa 或 tsubasa:// 的链接（自动识别转译），或点击右上角「新建隧道」手动导入。' })
				]));
				return;
			}
			for (const t of tunnels) {
				const sw = el('button', {
					type: 'button',
					role: 'switch',
					className: 'cd-switch',
					'aria-label': '启用隧道 ' + t.name,
					'aria-checked': t.enabled ? 'true' : 'false',
					onClick: async () => {
						const next = !t.enabled;
						const r = await api.saveTsubasa(Object.assign({}, t, { enabled: next, password: '' }));
						if (r && r.ok) {
							if (r.status) state.tsubasa = r.status;
							renderTsubasaSection();
							await refreshPoolData();
							showToast((next ? '已启用' : '已停用') + '隧道「' + t.name + '」（点击热重载生效）');
						} else {
							showToast('切换失败：' + ((r && r.error) || '未知错误'));
						}
					}
				});

				const isNativeRun = t.runtime_mode === 'native';
				const statusBadge = isNativeRun
					? el('span', { className: 'cd-badge' + (t.enabled ? ' cd-badge-active' : ''), textContent: t.enabled ? '核心原生直连 (0 MB 旁挂)' : '已停用' })
					: (t.running
						? el('span', { className: 'cd-badge cd-badge-active', textContent: '旁挂运行 PID ' + t.pid + ' (' + fmtKB(t.rss_kb) + ')' })
						: el('span', { className: 'cd-badge', textContent: t.enabled ? '待启动/未运行' : '已停用' }));

				const modeBadge = el('span', {
					className: 'cd-badge' + (isNativeRun ? ' cd-badge-active' : ''),
					textContent: t.mode === 'udp_tunnel' ? 'UDP 隧道' : (isNativeRun ? '原生 Rust 出站' : 'Yamabiko 旁挂')
				});

				const protoTag = (t.transport || 'udp').toUpperCase() + (t.look ? ('/' + t.look.toUpperCase() + (t.hello === 'browser' ? '/BROWSER' : '')) : '/OBFS') + (t.pq === false ? ' NO-PQ' : ' PQ') + (isNativeRun ? '' : (' x' + (t.paths || 4)));

				refs.tsubasaTbody.appendChild(el('tr', null, [
					el('td', null, [
						el('strong', { textContent: t.name }),
						el('div', { className: 'cd-row-hint', textContent: protoTag })
					]),
					el('td', null, [modeBadge]),
					el('td', null, [
						el('div', { className: 'cd-num', textContent: t.server }),
						el('div', { className: 'cd-row-hint cd-num', textContent: isNativeRun ? 'Concord 内核直连' : ('127.0.0.1:' + t.listen_port) })
					]),
					el('td', null, [statusBadge]),
					el('td', null, [sw]),
					el('td', null, [
						el('div', { className: 'cd-chip-row' }, [
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand cd-btn-sm',
								textContent: '编辑',
								onClick: () => openTsubasaModal(t)
							}),
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand cd-btn-sm',
								textContent: '日志',
								onClick: () => openTsubasaLogModal(t)
							}),
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-danger cd-btn-sm',
								textContent: '删除',
								onClick: async () => {
									if (!window.confirm('确定删除 Tsubasa 隧道「' + t.name + '」吗？')) return;
									const r = await api.deleteTsubasa(t.id);
									if (r && r.ok) {
										if (r.status) state.tsubasa = r.status;
										renderTsubasaSection();
										await refreshPoolData();
										showToast('已删除隧道「' + t.name + '」（重载服务后彻底停止）');
									} else {
										showToast('删除失败：' + ((r && r.error) || '未知错误'));
									}
								}
							})
						])
					])
				]));
			}

			for (const st of subTunnels) {
				const stBadge = st.running
					? el('span', { className: 'cd-badge cd-badge-active', textContent: '运行中 PID ' + st.pid + ' (' + fmtKB(st.rss_kb) + ')' })
					: (st.active
						? el('span', { className: 'cd-badge', textContent: '待启动/未运行' })
						: el('span', { className: 'cd-badge', textContent: st.skipped_reason === 'unreferenced' ? '未入组休眠 (0 MB)' : '达并发上限未启动' }));
				const protoTag = (st.transport || 'udp').toUpperCase() + (st.look ? ('/' + st.look.toUpperCase()) : '/OBFS') + (st.fec ? ' FEC' : '') + ' x' + (st.paths || 4);
				refs.tsubasaTbody.appendChild(el('tr', null, [
					el('td', null, [
						el('strong', { textContent: st.name }),
						el('div', { className: 'cd-row-hint', textContent: protoTag })
					]),
					el('td', null, [
						el('span', { className: 'cd-badge cd-badge-active', textContent: '订阅自动转译' }),
						st.source_name ? el('div', { className: 'cd-row-hint', textContent: '来源 ' + st.source_name }) : null
					]),
					el('td', null, [
						el('div', { className: 'cd-num', textContent: st.server }),
						el('div', { className: 'cd-row-hint cd-num', textContent: '127.0.0.1:' + st.listen_port })
					]),
					el('td', null, [stBadge]),
					el('td', null, [
						el('span', { className: 'cd-row-hint', textContent: st.active ? '自动托管' : '按需休眠' })
					]),
					el('td', null, [
						el('div', { className: 'cd-chip-row' }, [
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand cd-btn-sm',
								textContent: '日志',
								disabled: !st.active && !st.running,
								onClick: () => openTsubasaLogModal(st)
							})
						])
					])
				]));
			}
		};

		const refreshTsubasa = async () => {
			const ts = await api.tsubasaStatus().catch(() => null);
			if (ts) {
				state.tsubasa = ts;
				renderTsubasaSection();
			}
		};

		const dlYamabikoBtn = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-primary cd-btn-sm',
			textContent: '下载 yamabiko',
			onClick: () => downloadTsubasaBin('yamabiko', dlYamabikoBtn)
		});
		const dlClientBtn = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-sand cd-btn-sm',
			textContent: '下载 tsubasa-client',
			onClick: () => downloadTsubasaBin('client', dlClientBtn)
		});

		const tsubasaCard = el('section', { className: 'cd-card' }, [
			el('div', { className: 'cd-card-head' }, [
				el('div', null, [
					el('h2', { className: 'cd-card-title', textContent: 'Tsubasa 抗丢包协议管理（原生核心 / 旁挂兼容）' }),
					el('p', { className: 'cd-card-desc', textContent: '配合 ackd7/concord 内核时自动以原生 Rust type: tsubasa 零内存直连运行；遇到 FakeTCP / look=tls 或旧版内核时自动回退 Yamabiko 旁挂（nogroup 防回环）。' })
				]),
				el('div', { className: 'cd-chip-row' }, [
					refs.tsubasaEngineBadge,
					el('button', {
						type: 'button',
						className: 'cd-btn cd-btn-sand cd-btn-sm',
						textContent: '刷新状态',
						onClick: refreshTsubasa
					}),
					el('button', {
						type: 'button',
						className: 'cd-btn cd-btn-primary cd-btn-sm',
						textContent: '新建隧道',
						onClick: () => openTsubasaModal(null)
					})
				])
			]),
			el('div', { className: 'cd-list', style: 'margin-bottom:12px' }, [
				el('div', { className: 'cd-row' }, [
					el('div', { className: 'cd-row-info' }, [
						el('span', { className: 'cd-row-label', textContent: 'Tsubasa 执行引擎' }),
						el('span', { className: 'cd-row-hint', textContent: '自动模式会检测当前 Concord 核心是否内置 Tsubasa，支持时免旁挂直连' })
					]),
					tsubasaEngineBtn
				]),
				el('div', { className: 'cd-row' }, [
					el('div', { className: 'cd-row-info' }, [
						el('span', { className: 'cd-row-label', textContent: '程序存放模式' }),
						el('span', { className: 'cd-row-hint', textContent: 'MT7981 等小闪存设备推荐使用内存模式 (/tmp/concord)' })
					]),
					tsubasaStorageBtn
				]),
				el('div', { className: 'cd-row' }, [
					el('div', { className: 'cd-row-info' }, [
						el('span', { className: 'cd-row-label', textContent: '订阅自动转译并发上限' }),
						el('span', { className: 'cd-row-hint', textContent: '仅拉起被策略组引用的订阅 Tsubasa 节点，优先保留精确勾选节点，防止小内存设备 OOM' })
					]),
					tsubasaMaxSubBtn
				]),
				el('div', { className: 'cd-row' }, [
					el('div', { className: 'cd-row-info' }, [
						el('span', { className: 'cd-row-label', textContent: 'Yamabiko 代理客户端（推荐）' }),
						refs.tsubasaYamabikoMeta
					]),
					el('div', { className: 'cd-chip-row' }, [
						dlYamabikoBtn,
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-sand cd-btn-sm',
							textContent: '本地上传',
							onClick: () => { tsubasaUploadKind = 'yamabiko'; refs.tsubasaFileInput.click(); }
						})
					])
				]),
				el('div', { className: 'cd-row' }, [
					el('div', { className: 'cd-row-info' }, [
						el('span', { className: 'cd-row-label', textContent: 'Tsubasa-Client 原生 UDP 客户端（可选）' }),
						refs.tsubasaClientMeta
					]),
					el('div', { className: 'cd-chip-row' }, [
						dlClientBtn,
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-sand cd-btn-sm',
							textContent: '本地上传',
							onClick: () => { tsubasaUploadKind = 'client'; refs.tsubasaFileInput.click(); }
						})
					])
				])
			]),
			refs.tsubasaFileInput,
			refs.tsubasaUploadStatus,
			el('div', { className: 'cd-table-wrap', style: 'margin-top:12px' }, [
				el('table', { className: 'cd-table' }, [
					el('thead', null, [
						el('tr', null, [
							el('th', { textContent: '隧道名称' }),
							el('th', { textContent: '工作模式' }),
							el('th', { textContent: '远端与本地端口' }),
							el('th', { textContent: '运行状态' }),
							el('th', { textContent: '启用' }),
							el('th', { textContent: '操作' })
						])
					]),
					refs.tsubasaTbody
				])
			])
		]);

		const newLocalName = el('input', { type: 'text', className: 'cd-input cd-input-compact', placeholder: '新建文件名，如 local.yaml' });
		refs.profileModeSpan = el('span', { textContent: optionLabel('profile_mode', state.profileMode) });
		const profileModeBtn = el('button', {
			type: 'button',
			className: 'cd-picker-trigger',
			onClick: () => openPicker('配置构建模式', PICKER_OPTIONS.profile_mode, state.profileMode, (v) => setProfileMode(v, false))
		}, [refs.profileModeSpan, el('span', { innerHTML: ICONS.chevron })]);

		refs.excludeNodesDirty = false;
		refs.excludeNodesTa = el('textarea', {
			className: 'cd-textarea cd-textarea-sm',
			spellcheck: 'false',
			placeholder: '每行一个全局屏蔽的节点关键词（不区分大小写），例如：\n剩余流量\n套餐到期\n距离下次重置',
			value: toArray(uci.get('concord', 'shunt', 'exclude_nodes')).join('\n'),
			onInput: () => { refs.excludeNodesDirty = true; }
		});
		refs.subsPoolTh = el('th', { textContent: state.profileMode === 'pool' ? '加入节点池' : '状态' });

		panels.profiles = el('div', { className: 'cd-panel' + (state.tab === 'profiles' ? ' is-active' : '') }, [
			el('div', { className: 'cd-card-stack' }, [
				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('div', null, [
							el('h2', { className: 'cd-card-title', textContent: '节点池模式与全局节点屏蔽' }),
							el('p', { className: 'cd-card-desc', textContent: '切换为「多订阅节点池模式」后，订阅只负责拉取节点，可在「分流规则」页自由新建策略组并混编多订阅。' })
						])
					]),
					el('div', { className: 'cd-list' }, [
						el('div', { className: 'cd-row' }, [
							el('div', { className: 'cd-row-info' }, [
								el('span', { className: 'cd-row-label', textContent: '配置构建模式' }),
								el('span', { className: 'cd-row-hint', textContent: '支持在多订阅节点池（类 PassWall / daed）与传统单订阅模式之间随时切换' })
							]),
							el('div', { className: 'cd-chip-row' }, [
								profileModeBtn,
								el('button', {
									type: 'button',
									className: 'cd-btn cd-btn-primary cd-btn-sm',
									textContent: '热重载生效',
									onClick: async () => {
										const r = await api.serviceAction('reload');
										showToast(r && r.ok ? '已重新合成并热重载生效' : '热重载失败，请查看日志');
										await refreshStatus(true);
									}
								})
							])
						])
					]),
					el('div', { className: 'cd-field-group', style: 'margin-top:12px' }, [
						el('label', { className: 'cd-field-label', textContent: '全局节点排除关键词（订阅自动更新后持久生效）' }),
						refs.excludeNodesTa
					]),
					el('div', { className: 'cd-actions-bar' }, [
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-sand cd-btn-sm',
							textContent: '保存排除列表',
							onClick: async () => {
								const list = linesToArray(refs.excludeNodesTa.value);
								uci.set('concord', 'shunt', 'exclude_nodes', list);
								await uci.save();
								await uci.apply();
								refs.excludeNodesDirty = false;
								await refreshPoolData();
								showToast('已保存全局排除关键词（共 ' + list.length + ' 条）');
							}
						}),
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-primary cd-btn-sm',
							textContent: '保存并热重载',
							onClick: async () => {
								const list = linesToArray(refs.excludeNodesTa.value);
								uci.set('concord', 'shunt', 'exclude_nodes', list);
								await uci.save();
								await uci.apply();
								refs.excludeNodesDirty = false;
								await refreshPoolData();
								const r = await api.serviceAction('reload');
								showToast(r && r.ok ? '排除列表已生效并热重载' : '已保存，但热重载失败');
							}
						})
					])
				]),

				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('div', null, [
							el('h2', { className: 'cd-card-title', textContent: '订阅管理' }),
							el('p', { className: 'cd-card-desc', textContent: '新增订阅默认关闭自动更新以兼容限时链接；每条订阅均可独立开关定时更新、自选更新时间并控制是否加入节点池。' })
						])
					]),
					el('div', { className: 'cd-form-inline' }, [
						refs.subNameInput,
						refs.subUrlInput,
						refs.subUaInput,
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-primary',
							textContent: '添加订阅',
							onClick: async () => {
								const name = refs.subNameInput.value.trim();
								const url = refs.subUrlInput.value.trim();
								if (!name || !url) {
									showToast('请填写订阅名称和链接');
									return;
								}
								const r = await api.saveSubscription({
									name: name,
									url: url,
									user_agent: refs.subUaInput.value.trim() || 'clash.meta',
									auto_update: false,
									pool_enabled: true
								});
								if (r && r.ok) {
									refs.subNameInput.value = '';
									refs.subUrlInput.value = '';
									showToast('已添加订阅 ' + name);
									await refreshProfiles();
									await refreshPoolData();
								} else {
									showToast('添加订阅失败：' + ((r && r.error) || '未知错误'));
								}
							}
						})
					]),
					el('div', { className: 'cd-table-wrap' }, [
						el('table', { className: 'cd-table' }, [
							el('thead', null, [
								el('tr', null, [
									el('th', { textContent: '订阅名称' }),
									el('th', { textContent: '大小' }),
									el('th', { textContent: '上次更新' }),
									refs.subsPoolTh,
									el('th', { textContent: '定时更新计划' }),
									el('th', { textContent: '操作' })
								])
							]),
							refs.subsTbody
						])
					])
				]),

				tsubasaCard,

				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('h2', { className: 'cd-card-title', textContent: '本地配置文件' }),
						el('div', { className: 'cd-chip-row' }, [
							newLocalName,
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand cd-btn-sm',
								textContent: '新建并编辑',
								onClick: async () => {
									let n = newLocalName.value.trim() || 'local.yaml';
									if (!/\.ya?ml$/i.test(n)) n += '.yaml';
									const exists = (state.profiles.files || []).some((f) => String((f && f.name) || f).toLowerCase() === n.toLowerCase());
									if (exists && !window.confirm('本地配置「' + n + '」已存在，确定要覆盖吗？')) return;
									const sample = 'proxies: []\nproxy-groups:\n  - name: Proxy\n    type: select\n    proxies:\n      - DIRECT\nrules:\n  - MATCH,Proxy\n';
									const r = await api.writeFile('profile', n, sample);
									if (r && r.ok) {
										newLocalName.value = '';
										await refreshProfiles();
										await loadIntoEditor('profile', n, n);
										showToast('已创建 ' + n);
									} else {
										showToast('创建失败：' + ((r && r.error) || '文件名不合法'));
									}
								}
							})
						])
					]),
					el('div', { className: 'cd-table-wrap' }, [
						el('table', { className: 'cd-table' }, [
							el('thead', null, [
								el('tr', null, [
									el('th', { textContent: '文件名' }),
									el('th', { textContent: '大小' }),
									el('th', { textContent: '操作' })
								])
							]),
							refs.filesTbody
						])
					])
				]),

				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('div', null, [
							el('h2', { className: 'cd-card-title', textContent: 'YAML 编辑器' }),
							el('p', { className: 'cd-card-desc', textContent: '编辑本地配置或 mixin.yaml，也可以只读查看合成后的运行时配置。' })
						]),
						el('div', { className: 'cd-chip-row' }, [
							refs.editorTitle,
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand cd-btn-sm',
								textContent: '打开 mixin.yaml',
								onClick: () => loadIntoEditor('mixin', '', 'mixin.yaml')
							}),
							el('button', {
								type: 'button',
								className: 'cd-btn cd-btn-sand cd-btn-sm',
								textContent: '查看运行时配置',
								onClick: () => loadIntoEditor('runtime', '', '运行时 config.yaml (只读)')
							})
						])
					]),
					refs.editorTextarea,
					el('div', { className: 'cd-actions-bar' }, [
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-primary',
							textContent: '保存编辑器内容',
							onClick: async () => {
								if (refs.editorTextarea.readOnly) {
									showToast('当前视图为只读，无法直接保存');
									return;
								}
								const r = await api.writeFile(state.editorKind, state.editorName, refs.editorTextarea.value);
								if (r && r.ok) {
									state.editorDirty = false;
									showToast('已保存，可点击热重载生效');
								} else {
									showToast('保存失败：' + ((r && r.error) || '保存失败'));
								}
							}
						})
					])
				])
			])
		]);

		// ==================== PANEL 4: ROUTING & SETTINGS (ZERO NATIVE <select>) ====================
		const draft = {
			core_only: uci.get('concord', 'config', 'core_only') || '0',
			core_storage: uci.get('concord', 'config', 'core_storage') || 'tmpfs',
			core_path: uci.get('concord', 'config', 'core_path') || '/tmp/concord/concord',
			core_repo: uci.get('concord', 'config', 'core_repo') || 'ackd7/concord',
			core_mirror: uci.get('concord', 'config', 'core_mirror') || '',
			core_auto_download: uci.get('concord', 'config', 'core_auto_download') === '1',
			fast_reload: uci.get('concord', 'config', 'fast_reload') !== '0',
			tcp_mode: uci.get('concord', 'proxy', 'tcp_mode') || 'redirect',
			udp_mode: uci.get('concord', 'proxy', 'udp_mode') || 'tproxy',
			ipv4_proxy: uci.get('concord', 'proxy', 'ipv4_proxy') !== '0',
			ipv6_proxy: uci.get('concord', 'proxy', 'ipv6_proxy') !== '0',
			ipv4_dns_hijack: uci.get('concord', 'proxy', 'ipv4_dns_hijack') !== '0',
			ipv6_dns_hijack: uci.get('concord', 'proxy', 'ipv6_dns_hijack') !== '0',
			drop_quic_443: uci.get('concord', 'proxy', 'drop_quic_443') !== '0',
			fake_ip_ping_hijack: uci.get('concord', 'proxy', 'fake_ip_ping_hijack') !== '0',
			common_ports_only: uci.get('concord', 'proxy', 'common_ports_only') === '1',
			proxy_tcp_ports: uci.get('concord', 'proxy', 'proxy_tcp_ports') || '21 22 53 80 123 143 194 443 465 587 853 993 995 5222 8080 8443',
			proxy_udp_ports: uci.get('concord', 'proxy', 'proxy_udp_ports') || '53 123 443 853 3478 5222 8443',
			bypass_tailscale: uci.get('concord', 'proxy', 'bypass_tailscale') !== '0',
			bypass_china_ip: uci.get('concord', 'proxy', 'bypass_china_ip') === '1',
			bypass_udp_ports: uci.get('concord', 'proxy', 'bypass_udp_ports') || '41641 3478',
			dns_mode: uci.get('concord', 'core', 'dns_mode') || 'fake-ip',
			dns_port: uci.get('concord', 'core', 'dns_port') || '1053',
			mixed_port: uci.get('concord', 'core', 'mixed_port') || '7890',
			redir_port: uci.get('concord', 'core', 'redir_port') || '7892',
			tproxy_port: uci.get('concord', 'core', 'tproxy_port') || '7893',
			mode: uci.get('concord', 'core', 'mode') || 'rule',
			log_level: uci.get('concord', 'core', 'log_level') || 'warning',
			tcp_concurrent: uci.get('concord', 'core', 'tcp_concurrent') !== '0',
			unified_delay: uci.get('concord', 'core', 'unified_delay') !== '0',
			memory_limit_mb: uci.get('concord', 'core', 'memory_limit_mb') || '192',
			api_lan_access: uci.get('concord', 'core', 'api_lan_access') === '1',
			jemalloc_low_rss: uci.get('concord', 'core', 'jemalloc_low_rss') !== '0',
			mitm_enable: uci.get('concord', 'core', 'mitm_enable') === '1',
			sniffer_enable: uci.get('concord', 'mixin', 'sniffer_enable') !== '0',
			store_selected: uci.get('concord', 'mixin', 'store_selected') !== '0',
			store_fake_ip: uci.get('concord', 'mixin', 'store_fake_ip') !== '0',
			dns_fallback_filter: uci.get('concord', 'mixin', 'dns_fallback_filter') !== '0',
			custom_mixin: uci.get('concord', 'mixin', 'custom_mixin') === '1'
		};

		const syncModeUi = (mode) => {
			const cur = String(mode || '').toLowerCase();
			for (const k of Object.keys(modeChipEls)) modeChipEls[k].setAttribute('aria-pressed', k === cur ? 'true' : 'false');
			draft.mode = cur;
			if (pickerValueSpans.mode) pickerValueSpans.mode.textContent = optionLabel('mode', cur);
		};

		const makePickerRow = (label, hint, optionKey, draftKey, onExtra) => {
			const valSpan = el('span', { textContent: optionLabel(optionKey, draft[draftKey]) });
			pickerValueSpans[draftKey] = valSpan;
			const trigger = el('button', {
				type: 'button',
				className: 'cd-picker-trigger',
				onClick: () => openPicker(label, PICKER_OPTIONS[optionKey], draft[draftKey], (v, lbl) => {
					draft[draftKey] = v;
					valSpan.textContent = lbl;
					if (onExtra) onExtra(v);
				})
			}, [valSpan, el('span', { innerHTML: ICONS.chevron })]);

			return el('div', { className: 'cd-row' }, [
				el('div', { className: 'cd-row-info' }, [
					el('span', { className: 'cd-row-label', textContent: label }),
					el('span', { className: 'cd-row-hint', textContent: hint })
				]),
				trigger
			]);
		};

		const makeSwitchRow = (label, hint, draftKey) => {
			const sw = el('button', {
				type: 'button',
				role: 'switch',
				className: 'cd-switch',
				'aria-label': label,
				'aria-checked': draft[draftKey] ? 'true' : 'false',
				onClick: () => {
					draft[draftKey] = !draft[draftKey];
					sw.setAttribute('aria-checked', draft[draftKey] ? 'true' : 'false');
				}
			});
			return el('div', { className: 'cd-row' }, [
				el('div', { className: 'cd-row-info' }, [
					el('span', { className: 'cd-row-label', textContent: label }),
					el('span', { className: 'cd-row-hint', textContent: hint })
				]),
				sw
			]);
		};

		const makeInputRow = (label, hint, draftKey, placeholder) => {
			const inp = el('input', {
				type: 'text',
				className: 'cd-input cd-input-compact',
				value: draft[draftKey],
				placeholder: placeholder || '',
				onInput: () => { draft[draftKey] = inp.value; }
			});
			return {
				input: inp,
				row: el('div', { className: 'cd-row' }, [
					el('div', { className: 'cd-row-info' }, [
						el('span', { className: 'cd-row-label', textContent: label }),
						el('span', { className: 'cd-row-hint', textContent: hint })
					]),
					inp
				])
			};
		};

		const corePathRow = makeInputRow('核心文件路径', '内存模式默认 /tmp/concord/concord，持久化模式默认 /usr/bin/concord', 'core_path', '/tmp/concord/concord');
		const coreMirrorRow = makeInputRow('GitHub 下载镜像前缀', '可选，例如 https://ghfast.top（留空直连 GitHub）', 'core_mirror', 'https://ghfast.top');
		const bypassUdpRow = makeInputRow('绕行 UDP 端口', '空格分隔，Tailscale 41641 与 STUN 3478 默认放行', 'bypass_udp_ports', '41641 3478');
		const proxyTcpPortsRow = makeInputRow('常见代理 TCP 端口', '仅在开启“仅代理常见端口”时生效，空格分隔', 'proxy_tcp_ports', '21 22 53 80 443 8080 8443');
		const proxyUdpPortsRow = makeInputRow('常见代理 UDP 端口', '仅在开启“仅代理常见端口”时生效，空格分隔', 'proxy_udp_ports', '53 123 443 853 3478 5222 8443');
		const mixedPortRow = makeInputRow('混合代理端口 (HTTP/SOCKS5)', '供局域网设备直接指定代理', 'mixed_port', '7890');
		const dnsPortRow = makeInputRow('Concord DNS 监听端口', 'nftables 将 LAN/路由器 53 端口重定向至此端口', 'dns_port', '1053');
		const memoryLimitRow = makeInputRow('内存看门狗上限 (MB)', '启用 Concord --memory-watchdog 自动内存保护，填 0 关闭（489MB 推荐 192）', 'memory_limit_mb', '192');

		const saveRoutingConfig = async (applyReload) => {
			uci.set('concord', 'config', 'core_only', draft.core_only);
			uci.set('concord', 'config', 'core_storage', draft.core_storage);
			uci.set('concord', 'config', 'core_path', draft.core_path.trim() || '/tmp/concord/concord');
			uci.set('concord', 'config', 'core_repo', draft.core_repo || 'ackd7/concord');
			uci.set('concord', 'config', 'core_mirror', draft.core_mirror.trim());
			uci.set('concord', 'config', 'core_auto_download', draft.core_auto_download ? '1' : '0');
			uci.set('concord', 'config', 'fast_reload', draft.fast_reload ? '1' : '0');

			uci.set('concord', 'proxy', 'tcp_mode', draft.tcp_mode);
			uci.set('concord', 'proxy', 'udp_mode', draft.udp_mode);
			uci.set('concord', 'proxy', 'ipv4_proxy', draft.ipv4_proxy ? '1' : '0');
			uci.set('concord', 'proxy', 'ipv6_proxy', draft.ipv6_proxy ? '1' : '0');
			uci.set('concord', 'proxy', 'ipv4_dns_hijack', draft.ipv4_dns_hijack ? '1' : '0');
			uci.set('concord', 'proxy', 'ipv6_dns_hijack', draft.ipv6_dns_hijack ? '1' : '0');
			uci.set('concord', 'proxy', 'drop_quic_443', draft.drop_quic_443 ? '1' : '0');
			uci.set('concord', 'proxy', 'fake_ip_ping_hijack', draft.fake_ip_ping_hijack ? '1' : '0');
			uci.set('concord', 'proxy', 'common_ports_only', draft.common_ports_only ? '1' : '0');
			uci.set('concord', 'proxy', 'proxy_tcp_ports', draft.proxy_tcp_ports.trim());
			uci.set('concord', 'proxy', 'proxy_udp_ports', draft.proxy_udp_ports.trim());
			uci.set('concord', 'proxy', 'bypass_tailscale', draft.bypass_tailscale ? '1' : '0');
			uci.set('concord', 'proxy', 'bypass_china_ip', draft.bypass_china_ip ? '1' : '0');
			uci.set('concord', 'proxy', 'bypass_china_ip6', draft.bypass_china_ip ? '1' : '0');
			uci.set('concord', 'proxy', 'bypass_udp_ports', draft.bypass_udp_ports.trim());

			uci.set('concord', 'core', 'dns_mode', draft.dns_mode);
			uci.set('concord', 'core', 'dns_port', draft.dns_port.trim() || '1053');
			uci.set('concord', 'core', 'mixed_port', draft.mixed_port.trim() || '7890');
			uci.set('concord', 'core', 'mode', draft.mode);
			uci.set('concord', 'core', 'log_level', draft.log_level);
			uci.set('concord', 'core', 'tcp_concurrent', draft.tcp_concurrent ? '1' : '0');
			uci.set('concord', 'core', 'unified_delay', draft.unified_delay ? '1' : '0');
			let memVal = Math.max(0, parseInt(draft.memory_limit_mb, 10) || 0);
			if (memVal > 0 && memVal < 32) memVal = 32;
			draft.memory_limit_mb = String(memVal);
			memoryLimitRow.input.value = draft.memory_limit_mb;
			uci.set('concord', 'core', 'memory_limit_mb', draft.memory_limit_mb);
			uci.set('concord', 'core', 'api_lan_access', draft.api_lan_access ? '1' : '0');
			uci.set('concord', 'core', 'jemalloc_low_rss', draft.jemalloc_low_rss ? '1' : '0');
			uci.set('concord', 'core', 'mitm_enable', draft.mitm_enable ? '1' : '0');
			uci.set('concord', 'mixin', 'sniffer_enable', draft.sniffer_enable ? '1' : '0');
			uci.set('concord', 'mixin', 'store_selected', draft.store_selected ? '1' : '0');
			uci.set('concord', 'mixin', 'store_fake_ip', draft.store_fake_ip ? '1' : '0');
			uci.set('concord', 'mixin', 'dns_fallback_filter', draft.dns_fallback_filter ? '1' : '0');
			uci.set('concord', 'mixin', 'custom_mixin', draft.custom_mixin ? '1' : '0');

			await uci.save();
			await uci.apply();
			if (applyReload && state.status.running) {
				const r = await api.serviceAction('reload');
				showToast(r && r.ok ? '配置已保存并热重载生效' : '配置已保存，但热重载失败，请查看日志');
			} else {
				showToast('UCI 配置已保存');
			}
			await refreshStatus();
		};

		panels.routing = el('div', { className: 'cd-panel' + (state.tab === 'routing' ? ' is-active' : '') }, [
			el('div', { className: 'cd-grid-2' }, [
				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('h2', { className: 'cd-card-title', textContent: '透明代理与 nftables' })
					]),
					el('div', { className: 'cd-list' }, [
						makePickerRow('运行模式', '支持纯核心测试模式，与 PassWall 和平共存', 'core_only', 'core_only'),
						makePickerRow('TCP 代理方式', 'MT7981 推荐 Redirect 以降低 CPU 开销', 'tcp_mode', 'tcp_mode'),
						makePickerRow('UDP 代理方式', '推荐 TProxy 支持全双工 UDP 转发', 'udp_mode', 'udp_mode'),
						makePickerRow('DNS 增强模式', 'Fake-IP 响应最快，且内置 Tailscale 排除', 'dns_mode', 'dns_mode'),
						makeSwitchRow('IPv4 透明代理', '接管局域网及路由器本机 IPv4 流量', 'ipv4_proxy'),
						makeSwitchRow('IPv6 透明代理', '接管双栈 IPv6 流量', 'ipv6_proxy'),
						makeSwitchRow('IPv4 DNS 劫持', '将 IPv4 53 端口查询重定向至 Concord DNS', 'ipv4_dns_hijack'),
						makeSwitchRow('IPv6 DNS 劫持', '将 IPv6 53 端口查询重定向至 Concord DNS', 'ipv6_dns_hijack'),
						makeSwitchRow('拦截 QUIC (UDP 443)', '引导浏览器回退到 HTTP/2 TCP，提升流媒体稳定性', 'drop_quic_443'),
						makeSwitchRow('Fake-IP Ping 劫持', '在 nftables 层响应 Fake-IP ICMP/ICMPv6 探测，避免 ping 返回不可达', 'fake_ip_ping_hijack'),
						makeSwitchRow('仅代理常见端口（绕过 BT/PT）', '高端口 P2P/BT 流量直接绕过代理，降低路由器 CPU 与内存占用', 'common_ports_only'),
						proxyTcpPortsRow.row,
						proxyUdpPortsRow.row,
						makeSwitchRow('自动放行 Tailscale', '绕过 100.64.0.0/10 及 UDP 41641、3478', 'bypass_tailscale'),
						makeSwitchRow('nftables 绕过国内 IP', '在内核层直接跳过 China IPv4/IPv6 集合', 'bypass_china_ip'),
						bypassUdpRow.row
					])
				]),

				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('h2', { className: 'cd-card-title', textContent: '核心存储与 Mihomo 特性调优' })
					]),
					el('div', { className: 'cd-list' }, [
						makePickerRow('核心下载仓库', '默认 ackd7/concord（原生支持 Tsubasa v2），可随时切回上游官方源', 'core_repo', 'core_repo'),
						makePickerRow('核心存储位置', '33MB 小闪存强烈建议 tmpfs 内存运行', 'core_storage', 'core_storage', (v) => {
							draft.core_path = v === 'persistent' ? '/usr/bin/concord' : '/tmp/concord/concord';
							corePathRow.input.value = draft.core_path;
						}),
						corePathRow.row,
						makeSwitchRow('开机缺失核心时自动下载', 'tmpfs 模式重启后自动拉取并校验核心', 'core_auto_download'),
						coreMirrorRow.row,
						makePickerRow('默认分流模式', '启动时写入运行时配置', 'mode', 'mode'),
						makePickerRow('核心日志级别', '日常建议 warning 以减少写入', 'log_level', 'log_level'),
						mixedPortRow.row,
						dnsPortRow.row,
						memoryLimitRow.row,
						makeSwitchRow('TCP 并发建连 (tcp-concurrent)', '并发尝试解析出的多个 IP，自动采用最快握手连接', 'tcp_concurrent'),
						makeSwitchRow('统一延迟测速 (unified-delay)', '消除握手开销差异，准确衡量节点真实响应延迟', 'unified_delay'),
						makeSwitchRow('域名嗅探 (Sniffer HTTP/TLS/QUIC)', '从纯 IP 流量中嗅探真实域名，提升分流与流媒体解锁命中率', 'sniffer_enable'),
						makeSwitchRow('记忆节点选择 (store-selected)', '重启后自动恢复各策略组上次手动选择的节点', 'store_selected'),
						makeSwitchRow('持久化 Fake-IP 缓存 (store-fake-ip)', '重启后保留 Fake-IP 映射，防止长连接中断', 'store_fake_ip'),
						makeSwitchRow('DNS 防污染回落过滤 (fallback-filter)', '结合 GeoIP CN 自动辨别国内解析，仅海外域名走 fallback DoH', 'dns_fallback_filter'),
						makeSwitchRow('允许局域网外部面板访问 (0.0.0.0:9090)', '开启后可用 Zashboard / MetaCubeXD 等外部 Web 面板直连控制', 'api_lan_access'),
						makeSwitchRow('jemalloc 低内存回收', '设置 _RJEM_MALLOC_CONF 及时归还空闲内存页', 'jemalloc_low_rss'),
						makeSwitchRow('启用 SIGHUP 热重载', '更新规则或切换配置时不中断现有连接', 'fast_reload'),
						makeSwitchRow('启用自定义 mixin.yaml', '自动合并 rules-prepend 直连/分流白名单', 'custom_mixin'),
						makeSwitchRow('启用轻量 MITM 限制', '为 489MB 内存路由器限定 32MB QuickJS 堆上限', 'mitm_enable')
					])
				])
			]),
			el('section', { className: 'cd-card' }, [
				el('div', { className: 'cd-card-head', style: 'margin-bottom:0' }, [
					el('div', null, [
						el('h3', { className: 'cd-card-title', textContent: '规则数据与保存' }),
						el('p', { className: 'cd-card-desc', textContent: '更新 China IP nftables 集合或 GeoSite/Country.mmdb 后即可保存并热重载。' })
					]),
					el('div', { className: 'cd-chip-row' }, [
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-sand',
							textContent: '复制外部面板凭据',
							onClick: async () => {
								const listen = (state.status && state.status.api_listen) || '127.0.0.1:9090';
								const port = (listen.split(':')[1]) || '9090';
								const sec = (state.status && state.status.api_secret) || '';
								const info = 'API: http://' + window.location.hostname + ':' + port + (sec ? (' | Secret: ' + sec) : '');
								if (navigator.clipboard && navigator.clipboard.writeText) {
									try {
										await navigator.clipboard.writeText(info);
										showToast((draft.api_lan_access ? '已复制外部面板凭据：' : '已复制（请先开启局域网访问开关）：') + info);
										return;
									} catch (e) {}
								}
								showToast(info);
							}
						}),
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-sand',
							textContent: '更新国内 IP 与 GeoData',
							onClick: async () => {
								showToast('正在后台下载国内 IP 集合与 GeoData');
								const r = await api.updateGeodata('all');
								showToast(r && r.ok ? '规则数据更新完成' : '规则数据更新失败，请查看日志');
							}
						}),
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-sand',
							textContent: '仅保存配置',
							onClick: () => saveRoutingConfig(false)
						}),
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-primary',
							textContent: '保存并热重载',
							onClick: () => saveRoutingConfig(true)
						})
					])
				])
			])
		]);

		// ==================== PANEL 5: LOGS & DIAGNOSTICS ====================
		refs.logPre = el('pre', { className: 'cd-log-box', textContent: '点击刷新或切换日志分类查看内容。' });
		const logTabBtns = {};
		const refreshLogs = async () => {
			if (state.logTab === 'debug') {
				refs.logPre.textContent = '正在采集脱敏诊断快照...';
				const r = await api.debugReport();
				refs.logPre.textContent = (r && r.report) || '采集诊断信息失败。';
				return;
			}
			const r = await api.logs(250);
			if (!r) {
				refs.logPre.textContent = '读取日志失败。';
				return;
			}
			const text = state.logTab === 'app' ? r.app : r.core;
			refs.logPre.textContent = text && text.trim() ? text : '暂无日志输出。';
		};

		const logSwitcher = el('div', { className: 'cd-chip-row' }, [
			{ id: 'app', label: '应用日志' },
			{ id: 'core', label: '核心日志' },
			{ id: 'debug', label: '脱敏诊断报告' }
		].map((lt) => {
			const b = el('button', {
				type: 'button',
				className: 'cd-chip',
				'aria-pressed': state.logTab === lt.id ? 'true' : 'false',
				textContent: lt.label,
				onClick: () => {
					state.logTab = lt.id;
					for (const k of Object.keys(logTabBtns)) {
						logTabBtns[k].setAttribute('aria-pressed', k === lt.id ? 'true' : 'false');
					}
					refreshLogs();
				}
			});
			logTabBtns[lt.id] = b;
			return b;
		}));

		panels.logs = el('div', { className: 'cd-panel' + (state.tab === 'logs' ? ' is-active' : '') }, [
			el('section', { className: 'cd-card cd-card-stack' }, [
				el('div', { className: 'cd-card-head' }, [
					logSwitcher,
					el('div', { className: 'cd-chip-row' }, [
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-sand cd-btn-sm',
							textContent: '刷新',
							onClick: refreshLogs
						}),
						el('button', {
							type: 'button',
							className: 'cd-btn cd-btn-danger cd-btn-sm',
							textContent: '清空日志',
							onClick: async () => {
								await api.clearLogs();
								showToast('日志已清空');
								await refreshLogs();
							}
						})
					])
				]),
				refs.logPre
			])
		]);

		// In-place diff updater (ZERO DOM rebuild, ZERO flicker)
		const applyStatusToDom = (st) => {
			if (!st) return;
			const wasRunning = !!state.status && !!state.status.running;
			state.status = st;
			const running = !!st.running;
			refs.heroFigure.textContent = running ? '运行中' : '已停止';
			refs.heroMeta.textContent = running
				? ('运行时长 ' + fmtUptime(st.uptime_s) + '，当前模式 ' + String(st.mode || 'rule').toUpperCase())
				: (st.core && st.core.installed ? '核心已就绪，选定配置后即可一键启动' : '尚未检测到 Concord 二进制，请先在下方下载核心');
			refs.heroPill.textContent = running
				? (st.core_only ? '仅核心模式' : (st.hijacked ? '透明代理生效中' : '透明代理未生效（请查日志）'))
				: (st.core_storage === 'tmpfs' ? '内存模式就绪' : '闪存模式就绪');

			refs.statRss.textContent = running ? fmtKB(st.rss_kb) : '0 MB';
			refs.statPid.textContent = running ? ('PID ' + st.pid) : '进程未启动';

			const core = st.core || {};
			refs.statCoreVer.textContent = core.installed ? (core.version || '已安装') : '未下载';
			refs.statCorePath.textContent = (core.path || '/tmp/concord/concord') + (core.native_tsubasa ? ' (原生 Tsubasa)' : '');
			if (refs.coreCapBadge) {
				refs.coreCapBadge.className = 'cd-badge' + (core.native_tsubasa ? ' cd-badge-active' : '');
				refs.coreCapBadge.textContent = core.installed
					? (core.native_tsubasa ? ('原生支持 Tsubasa v2 (' + (core.repo || 'ackd7/concord') + ')') : ('标准内核 (' + (core.repo || 'ackd7/concord') + ')'))
					: ('下载源 ' + (core.repo || 'ackd7/concord'));
			}

			refs.statOverlay.textContent = fmtKB(core.overlay_free_kb);
			refs.statTmpfs.textContent = 'tmpfs 可用 ' + fmtKB(core.tmp_free_kb);

			refs.statHijack.textContent = st.core_only
				? 'Core-Only'
				: ('TCP ' + (st.tcp_mode || 'redirect') + ' / UDP ' + (st.udp_mode || 'tproxy'));
			refs.statProfile.textContent = (st.profile_mode === 'pool')
				? '多订阅节点池（自建策略组）'
				: (st.profile ? ('配置 ' + st.profile) : '尚未选定配置文件');

			if (st.passwall_active && !st.core_only) {
				refs.conflictBanner.hidden = false;
				refs.conflictBanner.textContent = '检测到路由器当前存在活跃的 PassWall nftables 规则表。建议先将 Concord 切换为“仅核心模式 (Core-Only)”完成验证，或在确认切换后再停用 PassWall，以免双透明代理规则冲突。';
			} else {
				refs.conflictBanner.hidden = true;
			}

			if (wasRunning !== running && state.tab === 'proxies') {
				loadProxies();
				loadConnections(false);
			}
		};

		let pollInFlight = false;
		const refreshStatus = async (force) => {
			if (pollInFlight) return;
			if (!force && document.hidden) return;
			pollInFlight = true;
			try {
				const st = await api.status().catch(() => null);
				if (st) {
					applyStatusToDom(st);
					if (state.tab === 'proxies' && st.running) {
						loadConnections(true);
					}
				}
			} finally {
				pollInFlight = false;
			}
		};

		const onVisibilityChange = () => {
			if (!document.hidden) refreshStatus(true);
		};
		document.addEventListener('visibilitychange', onVisibilityChange);

		// Assemble root
		root.appendChild(topbar);
		root.appendChild(navDock);
		root.appendChild(refs.conflictBanner);
		for (const t of TABS) root.appendChild(panels[t.id]);
		root.appendChild(groupModalBackdrop);
		root.appendChild(tsubasaModalBackdrop);
		root.appendChild(tsubasaLogBackdrop);
		root.appendChild(sheetBackdrop);
		root.appendChild(toast);

		// Hydrate initial view in-place
		syncModeUi(draft.mode);
		applyStatusToDom(initialStatus);
		renderCustomGroupsTable();
		renderProfilesTables();
		renderTsubasaSection();
		loadIntoEditor('mixin', '', 'mixin.yaml');
		if (state.tab === 'proxies') {
			loadProxies();
			loadConnections(false);
		}
		if (state.tab === 'logs') refreshLogs();

		// Periodic in-place polling (paused when browser tab is hidden)
		const pollTick = () => refreshStatus(false);
		poll.add(pollTick, 4);

		this._concordCleanup = () => {
			poll.remove(pollTick);
			document.removeEventListener('visibilitychange', onVisibilityChange);
			document.removeEventListener('keydown', onDocumentKeydown);
			clearTimeout(toastTimer);
		};

		return root;
	},

	getInitialTab: function() {
		const h = (window.location.hash || '').replace(/^#/, '');
		return TABS.some((t) => t.id === h) ? h : 'overview';
	},

	remove: function() {
		if (this._concordCleanup) {
			this._concordCleanup();
			this._concordCleanup = null;
		}
	}
});
