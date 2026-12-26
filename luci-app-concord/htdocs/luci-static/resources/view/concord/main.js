'use strict';
'require view';
'require uci';
'require poll';
'require concord.api as api';

const ICONS = {
	brand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5"/><path d="M12 12v9"/><path d="M12 12L4 7.5"/></svg>',
	overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>',
	proxies: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="12" cy="18" r="3"/><path d="M8.5 7.5L11 15.5"/><path d="M15.5 7.5L13 15.5"/></svg>',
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
	if (!document.getElementById('concord-tokens-css')) {
		const l1 = document.createElement('link');
		l1.id = 'concord-tokens-css';
		l1.rel = 'stylesheet';
		l1.href = base + '/tokens.css';
		document.head.appendChild(l1);
	}
	if (!document.getElementById('concord-app-css')) {
		const l2 = document.createElement('link');
		l2.id = 'concord-app-css';
		l2.rel = 'stylesheet';
		l2.href = base + '/app.css';
		document.head.appendChild(l2);
	}
}

function el(tag, attrs, children) {
	const node = document.createElement(tag);
	if (attrs) {
		for (const [k, v] of Object.entries(attrs)) {
			if (v == null) continue;
			if (k === 'className') node.className = v;
			else if (k === 'innerHTML') node.innerHTML = v;
			else if (k === 'textContent') node.textContent = v;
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
			api.listProfiles().catch(() => ({ active: '', files: [], subscriptions: [] }))
		]);
	},

	render: function(data) {
		const initialStatus = data[1] || {};
		const initialProfiles = data[2] || { active: '', files: [], subscriptions: [] };

		const state = {
			tab: this.getInitialTab(),
			theme: localStorage.getItem('concord_theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
			status: initialStatus,
			profiles: initialProfiles,
			proxies: null,
			proxiesLoading: false,
			proxiesError: '',
			selectedGroup: '',
			logTab: 'app',
			editorKind: 'mixin',
			editorName: '',
			busy: false
		};

		const refs = {};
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
		const closeSheet = () => {
			sheetBackdrop.classList.remove('is-open');
			sheetBackdrop.setAttribute('aria-hidden', 'true');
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
		};

		document.addEventListener('keydown', (ev) => {
			if (ev.key === 'Escape' && sheetBackdrop.classList.contains('is-open')) closeSheet();
		});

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
			if (tabId === 'proxies') loadProxies();
			if (tabId === 'profiles') refreshProfiles();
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
			placeholder: '留空自动拉取 concord-net/concord 最新 Release，或填自定义下载链接'
		});
		refs.coreDlBtn = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-primary',
			textContent: '下载或更新核心',
			onClick: async () => {
				refs.coreDlBtn.disabled = true;
				refs.coreDlBtn.setAttribute('aria-busy', 'true');
				showToast('正在下载 Concord 核心并校验 SHA256');
				try {
					const res = await api.downloadCore(refs.customCoreUrl.value.trim());
					showToast(res && res.ok ? '核心就绪：' + (res.output || '完成') : '下载失败：' + (res && res.output ? res.output.slice(0, 90) : '请检查网络或镜像'));
					await refreshStatus();
				} catch (err) {
					showToast('下载出错：' + (err.message || err));
				} finally {
					refs.coreDlBtn.disabled = false;
					refs.coreDlBtn.removeAttribute('aria-busy');
				}
			}
		});

		const coreManagerCard = el('section', { className: 'cd-card' }, [
			el('div', { className: 'cd-card-head' }, [
				el('div', null, [
					el('h2', { className: 'cd-card-title', textContent: '核心二进制管理' }),
					el('p', { className: 'cd-card-desc', textContent: '官方 linux-musl 核心自带 jemalloc 低内存回收。33MB 小闪存路由器推荐使用 tmpfs 内存模式，避免挤占 /overlay。' })
				])
			]),
			el('div', { className: 'cd-form-inline' }, [
				refs.customCoreUrl,
				refs.coreDlBtn
			])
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
						showToast('已切换为' + m.label);
						for (const k of Object.keys(modeChipEls)) {
							modeChipEls[k].setAttribute('aria-pressed', k === m.id ? 'true' : 'false');
						}
					} else {
						showToast('切换模式失败，请确认核心正在运行');
					}
				}
			});
			modeChipEls[m.id] = chip;
			refs.proxyModeChips.appendChild(chip);
		}

		refs.groupTabs = el('div', { className: 'cd-chip-row' });
		refs.proxyBody = el('div', { className: 'cd-card-stack' });
		refs.btnTestGroup = el('button', {
			type: 'button',
			className: 'cd-btn cd-btn-sand cd-btn-sm',
			textContent: '测当前组延迟',
			onClick: async () => {
				if (!state.selectedGroup) return;
				refs.btnTestGroup.disabled = true;
				showToast('正在测试代理组延迟：' + state.selectedGroup);
				try {
					await api.clashApi('GET', '/group/' + encodeURIComponent(state.selectedGroup) + '/delay', 'timeout=5000&url=https://www.gstatic.com/generate_204', '');
					await loadProxies();
					showToast('测速完成');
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
				const delayTxt = hist && hist.delay > 0 ? hist.delay + ' ms' : '未测';
				const selected = grp.now === memberName;
				const canSelect = grp.type === 'Selector' || grp.type === 'Smart';
				const btn = el('button', {
					type: 'button',
					className: 'cd-node-btn' + (selected ? ' is-selected' : ''),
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
						const cur = String(cf.data.mode).toLowerCase();
						for (const k of Object.keys(modeChipEls)) {
							modeChipEls[k].setAttribute('aria-pressed', k === cur ? 'true' : 'false');
						}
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

		panels.proxies = el('div', { className: 'cd-panel' + (state.tab === 'proxies' ? ' is-active' : '') }, [
			el('section', { className: 'cd-card cd-card-stack' }, [
				el('div', { className: 'cd-card-head' }, [
					el('div', null, [
						el('h2', { className: 'cd-card-title', textContent: '策略组与实时节点' }),
						el('p', { className: 'cd-card-desc', textContent: '经由本机 ubus 安全访问 Concord 控制接口，不向局域网暴露密钥。' })
					]),
					refs.proxyModeChips
				]),
				refs.groupTabs,
				refs.proxyBody
			])
		]);

		// ==================== PANEL 3: PROFILES & SUBSCRIPTIONS ====================
		refs.subNameInput = el('input', { type: 'text', className: 'cd-input', placeholder: '订阅名称（如：自建双栈）' });
		refs.subUrlInput = el('input', { type: 'url', className: 'cd-input', placeholder: '订阅地址 (Clash YAML URL)' });
		refs.subUaInput = el('input', { type: 'text', className: 'cd-input', value: 'clash.meta', placeholder: 'User-Agent' });
		refs.subsTbody = el('tbody');
		refs.filesTbody = el('tbody');
		refs.editorTitle = el('span', { className: 'cd-badge', textContent: 'mixin.yaml' });
		refs.editorTextarea = el('textarea', { className: 'cd-textarea', spellcheck: 'false', placeholder: '选择上方文件或 mixin.yaml 进行编辑' });

		const activateProfile = async (profileKey) => {
			uci.set('concord', 'config', 'profile', profileKey);
			await uci.save();
			await uci.apply();
			state.profiles.active = profileKey;
			renderProfilesTables();
			showToast('已选定配置：' + profileKey + '（重启或热重载后生效）');
		};

		const loadIntoEditor = async (kind, name, label) => {
			state.editorKind = kind;
			state.editorName = name || '';
			refs.editorTitle.textContent = label || name || kind;
			const r = await api.readFile(kind, name || '');
			if (r && r.ok) {
				refs.editorTextarea.value = r.content || '';
				refs.editorTextarea.readOnly = (kind === 'runtime' || kind === 'subscription');
			} else {
				refs.editorTextarea.value = '';
				showToast('读取失败：' + ((r && r.error) || '文件不存在'));
			}
		};

		const renderProfilesTables = () => {
			const active = state.profiles.active || '';
			refs.subsTbody.innerHTML = '';
			const subs = state.profiles.subscriptions || [];
			if (subs.length === 0) {
				refs.subsTbody.appendChild(el('tr', null, [
					el('td', { colSpan: '4', textContent: '暂无远程订阅，可在上方添加（支持按需手动更新，默认关闭自动更新）。' })
				]));
			} else {
				for (const s of subs) {
					const key = 'subscription:' + s.id;
					const isAct = active === key;
					refs.subsTbody.appendChild(el('tr', null, [
						el('td', null, [
							el('strong', { textContent: s.name }),
							isAct ? el('span', { className: 'cd-badge cd-badge-active', textContent: '当前使用', style: 'margin-left:8px' }) : null
						]),
						el('td', { className: 'cd-num', textContent: s.downloaded ? fmtBytes(s.size) : '未拉取' }),
						el('td', { className: 'cd-num', textContent: s.updated_at || '从未更新' }),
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
									}
								}),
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
									textContent: '查看',
									onClick: () => loadIntoEditor('subscription', s.id, s.name + '.yaml (只读)')
								}),
								el('button', {
									type: 'button',
									className: 'cd-btn cd-btn-danger cd-btn-sm',
									textContent: '删除',
									onClick: async () => {
										await api.deleteSubscription(s.id);
										showToast('已删除订阅 ' + s.name);
										await refreshProfiles();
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
									onClick: async () => {
										await api.deleteProfile(f.name);
										showToast('已删除 ' + f.name);
										await refreshProfiles();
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

		const newLocalName = el('input', { type: 'text', className: 'cd-input cd-input-compact', placeholder: '新建文件名，如 local.yaml' });

		panels.profiles = el('div', { className: 'cd-panel' + (state.tab === 'profiles' ? ' is-active' : '') }, [
			el('div', { className: 'cd-card-stack' }, [
				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('div', null, [
							el('h2', { className: 'cd-card-title', textContent: '订阅管理' }),
							el('p', { className: 'cd-card-desc', textContent: '支持所有 Clash YAML 订阅，默认不自动更新以兼容限时订阅链接，需要时可手动一键拉取。' })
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
								await api.saveSubscription({
									name: name,
									url: url,
									user_agent: refs.subUaInput.value.trim() || 'clash.meta',
									auto_update: false
								});
								refs.subNameInput.value = '';
								refs.subUrlInput.value = '';
								showToast('已添加订阅 ' + name);
								await refreshProfiles();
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
									el('th', { textContent: '操作' })
								])
							]),
							refs.subsTbody
						])
					])
				]),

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
								showToast(r && r.ok ? '已保存，可点击热重载生效' : '保存失败');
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
			jemalloc_low_rss: uci.get('concord', 'core', 'jemalloc_low_rss') !== '0',
			mitm_enable: uci.get('concord', 'core', 'mitm_enable') === '1',
			custom_mixin: uci.get('concord', 'mixin', 'custom_mixin') === '1'
		};

		const makePickerRow = (label, hint, optionKey, draftKey, onExtra) => {
			const valSpan = el('span', { textContent: optionLabel(optionKey, draft[draftKey]) });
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
		const mixedPortRow = makeInputRow('混合代理端口 (HTTP/SOCKS5)', '供局域网设备直接指定代理', 'mixed_port', '7890');
		const dnsPortRow = makeInputRow('Concord DNS 监听端口', 'nftables 将 LAN/路由器 53 端口重定向至此端口', 'dns_port', '1053');

		const saveRoutingConfig = async (applyReload) => {
			uci.set('concord', 'config', 'core_only', draft.core_only);
			uci.set('concord', 'config', 'core_storage', draft.core_storage);
			uci.set('concord', 'config', 'core_path', draft.core_path.trim() || '/tmp/concord/concord');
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
			uci.set('concord', 'proxy', 'bypass_tailscale', draft.bypass_tailscale ? '1' : '0');
			uci.set('concord', 'proxy', 'bypass_china_ip', draft.bypass_china_ip ? '1' : '0');
			uci.set('concord', 'proxy', 'bypass_china_ip6', draft.bypass_china_ip ? '1' : '0');
			uci.set('concord', 'proxy', 'bypass_udp_ports', draft.bypass_udp_ports.trim());

			uci.set('concord', 'core', 'dns_mode', draft.dns_mode);
			uci.set('concord', 'core', 'dns_port', draft.dns_port.trim() || '1053');
			uci.set('concord', 'core', 'mixed_port', draft.mixed_port.trim() || '7890');
			uci.set('concord', 'core', 'mode', draft.mode);
			uci.set('concord', 'core', 'log_level', draft.log_level);
			uci.set('concord', 'core', 'jemalloc_low_rss', draft.jemalloc_low_rss ? '1' : '0');
			uci.set('concord', 'core', 'mitm_enable', draft.mitm_enable ? '1' : '0');
			uci.set('concord', 'mixin', 'custom_mixin', draft.custom_mixin ? '1' : '0');

			await uci.save();
			await uci.apply();
			if (applyReload && state.status.running) {
				await api.serviceAction('reload');
				showToast('配置已保存并热重载生效');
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
						makeSwitchRow('IPv4 / IPv6 DNS 劫持', '将 53 端口查询重定向至 Concord DNS', 'ipv4_dns_hijack'),
						makeSwitchRow('拦截 QUIC (UDP 443)', '引导浏览器回退到 HTTP/2 TCP，提升流媒体稳定性', 'drop_quic_443'),
						makeSwitchRow('自动放行 Tailscale', '绕过 100.64.0.0/10 及 UDP 41641、3478', 'bypass_tailscale'),
						makeSwitchRow('nftables 绕过国内 IP', '在内核层直接跳过 China IPv4/IPv6 集合', 'bypass_china_ip'),
						bypassUdpRow.row
					])
				]),

				el('section', { className: 'cd-card' }, [
					el('div', { className: 'cd-card-head' }, [
						el('h2', { className: 'cd-card-title', textContent: '核心存储与内存调优' })
					]),
					el('div', { className: 'cd-list' }, [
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
			state.status = st;
			const running = !!st.running;
			refs.heroFigure.textContent = running ? '运行中' : '已停止';
			refs.heroMeta.textContent = running
				? ('运行时长 ' + fmtUptime(st.uptime_s) + '，当前模式 ' + String(st.mode || 'rule').toUpperCase())
				: (st.core && st.core.installed ? '核心已就绪，选定配置后即可一键启动' : '尚未检测到 Concord 二进制，请先在下方下载核心');
			refs.heroPill.textContent = running
				? (st.hijacked ? '透明代理生效中' : '仅核心模式')
				: (st.core_storage === 'tmpfs' ? '内存模式就绪' : '闪存模式就绪');

			refs.statRss.textContent = running ? fmtKB(st.rss_kb) : '0 MB';
			refs.statPid.textContent = running ? ('PID ' + st.pid) : '进程未启动';

			const core = st.core || {};
			refs.statCoreVer.textContent = core.installed ? (core.version || '已安装') : '未下载';
			refs.statCorePath.textContent = core.path || '/tmp/concord/concord';

			refs.statOverlay.textContent = fmtKB(core.overlay_free_kb);
			refs.statTmpfs.textContent = 'tmpfs 可用 ' + fmtKB(core.tmp_free_kb);

			refs.statHijack.textContent = st.core_only
				? 'Core-Only'
				: ('TCP ' + (st.tcp_mode || 'redirect') + ' / UDP ' + (st.udp_mode || 'tproxy'));
			refs.statProfile.textContent = st.profile ? ('配置 ' + st.profile) : '尚未选定配置文件';

			if (st.passwall_active && !st.core_only) {
				refs.conflictBanner.hidden = false;
				refs.conflictBanner.textContent = '检测到路由器当前存在活跃的 PassWall nftables 规则表。建议先将 Concord 切换为“仅核心模式 (Core-Only)”完成验证，或在确认切换后再停用 PassWall，以免双透明代理规则冲突。';
			} else {
				refs.conflictBanner.hidden = true;
			}
		};

		const refreshStatus = async () => {
			const st = await api.status().catch(() => null);
			if (st) applyStatusToDom(st);
		};

		// Assemble root
		root.appendChild(topbar);
		root.appendChild(navDock);
		root.appendChild(refs.conflictBanner);
		for (const t of TABS) root.appendChild(panels[t.id]);
		root.appendChild(sheetBackdrop);
		root.appendChild(toast);

		// Hydrate initial view in-place
		applyStatusToDom(initialStatus);
		renderProfilesTables();
		loadIntoEditor('mixin', '', 'mixin.yaml');
		if (state.tab === 'proxies') loadProxies();
		if (state.tab === 'logs') refreshLogs();

		// Periodic in-place polling
		poll.add(refreshStatus, 4);

		return root;
	},

	getInitialTab: function() {
		const h = (window.location.hash || '').replace(/^#/, '');
		return TABS.some((t) => t.id === h) ? h : 'overview';
	}
});
