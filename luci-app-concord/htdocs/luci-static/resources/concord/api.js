'use strict';
'require baseclass';
'require rpc';

const callStatus = rpc.declare({
	object: 'luci.concord',
	method: 'status'
});

const callServiceAction = rpc.declare({
	object: 'luci.concord',
	method: 'service_action',
	params: ['action']
});

const callDownloadCore = rpc.declare({
	object: 'luci.concord',
	method: 'download_core',
	params: ['url']
});

const callInstallUploadedCore = rpc.declare({
	object: 'luci.concord',
	method: 'install_uploaded_core',
	params: ['filename']
});

const callTestProfile = rpc.declare({
	object: 'luci.concord',
	method: 'test_profile'
});

const callListProfiles = rpc.declare({
	object: 'luci.concord',
	method: 'list_profiles'
});

const callReadFile = rpc.declare({
	object: 'luci.concord',
	method: 'read_file',
	params: ['kind', 'name']
});

const callWriteFile = rpc.declare({
	object: 'luci.concord',
	method: 'write_file',
	params: ['kind', 'name', 'content']
});

const callDeleteProfile = rpc.declare({
	object: 'luci.concord',
	method: 'delete_profile',
	params: ['name']
});

const callSaveSubscription = rpc.declare({
	object: 'luci.concord',
	method: 'save_subscription',
	params: ['id', 'name', 'url', 'user_agent', 'auto_update', 'update_cron', 'pool_enabled']
});

const callDeleteSubscription = rpc.declare({
	object: 'luci.concord',
	method: 'delete_subscription',
	params: ['id']
});

const callUpdateSubscription = rpc.declare({
	object: 'luci.concord',
	method: 'update_subscription',
	params: ['id']
});

const callUpdateGeodata = rpc.declare({
	object: 'luci.concord',
	method: 'update_geodata',
	params: ['target']
});

const callProfileGroups = rpc.declare({
	object: 'luci.concord',
	method: 'profile_groups'
});

const callPoolNodes = rpc.declare({
	object: 'luci.concord',
	method: 'pool_nodes'
});

const callSaveGroup = rpc.declare({
	object: 'luci.concord',
	method: 'save_group',
	params: ['id', 'name', 'type', 'url', 'interval', 'tolerance', 'strategy', 'members', 'filter_subs', 'filter_include', 'filter_exclude', 'include_all']
});

const callDeleteGroup = rpc.declare({
	object: 'luci.concord',
	method: 'delete_group',
	params: ['id']
});

const callReorderGroup = rpc.declare({
	object: 'luci.concord',
	method: 'reorder_group',
	params: ['id', 'direction']
});

const callClashApi = rpc.declare({
	object: 'luci.concord',
	method: 'api',
	params: ['method', 'path', 'query', 'body']
});

const callLogs = rpc.declare({
	object: 'luci.concord',
	method: 'logs',
	params: ['lines']
});

const callClearLogs = rpc.declare({
	object: 'luci.concord',
	method: 'clear_logs'
});

const callDebugReport = rpc.declare({
	object: 'luci.concord',
	method: 'debug_report'
});

const callTsubasaStatus = rpc.declare({
	object: 'luci.concord',
	method: 'tsubasa_status'
});

const callSaveTsubasaSettings = rpc.declare({
	object: 'luci.concord',
	method: 'save_tsubasa_settings',
	params: ['bin_storage', 'auto_download', 'max_sub_tunnels', 'engine']
});

const callTsubasaDownload = rpc.declare({
	object: 'luci.concord',
	method: 'tsubasa_download',
	params: ['kind', 'url']
});

const callTsubasaInstallUploaded = rpc.declare({
	object: 'luci.concord',
	method: 'tsubasa_install_uploaded',
	params: ['kind', 'filename']
});

const callTsubasaParseLink = rpc.declare({
	object: 'luci.concord',
	method: 'tsubasa_parse_link',
	params: ['link']
});

const callSaveTsubasa = rpc.declare({
	object: 'luci.concord',
	method: 'save_tsubasa',
	params: ['id', 'enabled', 'name', 'mode', 'link', 'server', 'password', 'listen_port', 'tun_addr', 'transport', 'look', 'look_name', 'hello', 'obfs', 'obfs_prefix', 'fec', 'pq', 'mtu', 'keepalive', 'paths', 'streams_tcp', 'streams_udp', 'extra_ips']
});

const callDeleteTsubasa = rpc.declare({
	object: 'luci.concord',
	method: 'delete_tsubasa',
	params: ['id']
});

const callTsubasaLog = rpc.declare({
	object: 'luci.concord',
	method: 'tsubasa_log',
	params: ['id', 'lines']
});

return baseclass.extend({
	status: () => callStatus(),
	serviceAction: (action) => callServiceAction(action),
	downloadCore: (url) => callDownloadCore(url || ''),
	installUploadedCore: (filename) => callInstallUploadedCore(filename || ''),
	uploadCoreFile: (file, onProgress) => new Promise((resolve, reject) => {
		const cgiBase = (typeof L !== 'undefined' && L.env && L.env.cgi_base) ? L.env.cgi_base : '/cgi-bin';
		const sid = rpc.getSessionID();
		const form = new FormData();
		form.append('sessionid', sid);
		form.append('filename', '/tmp/concord-upload.bin');
		form.append('filemode', '0644');
		form.append('filedata', file);

		const xhr = new XMLHttpRequest();
		xhr.open('POST', cgiBase + '/cgi-upload', true);
		xhr.timeout = 0;
		xhr.upload.onprogress = (ev) => {
			if (ev.lengthComputable && typeof onProgress === 'function') {
				onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)), ev.loaded, ev.total);
			}
		};
		xhr.onload = () => {
			let reply = null;
			try { reply = JSON.parse(xhr.responseText || '{}'); } catch (e) {}
			if (xhr.status >= 200 && xhr.status < 300 && !(reply && reply.failure)) {
				resolve(reply || { ok: true });
			} else {
				const msg = (reply && (reply.message || reply.failure)) || ('HTTP ' + xhr.status);
				reject(new Error(msg));
			}
		};
		xhr.onerror = () => reject(new Error('网络传输中断'));
		xhr.onabort = () => reject(new Error('上传已取消'));
		xhr.send(form);
	}),
	testProfile: () => callTestProfile(),
	listProfiles: () => callListProfiles(),
	readFile: (kind, name) => callReadFile(kind, name || ''),
	writeFile: (kind, name, content) => callWriteFile(kind, name || '', content || ''),
	deleteProfile: (name) => callDeleteProfile(name),
	saveSubscription: (sub) => callSaveSubscription(
		sub.id || '',
		sub.name || '',
		sub.url || '',
		sub.user_agent || 'clash.meta',
		!!sub.auto_update,
		sub.update_cron || '',
		sub.pool_enabled !== false
	),
	deleteSubscription: (id) => callDeleteSubscription(id),
	updateSubscription: (id) => callUpdateSubscription(id),
	updateGeodata: (target) => callUpdateGeodata(target || 'all'),
	profileGroups: () => callProfileGroups(),
	poolNodes: () => callPoolNodes(),
	saveGroup: (g) => callSaveGroup(
		g.id || '',
		g.name || '',
		g.type || 'select',
		g.url || 'https://www.gstatic.com/generate_204',
		g.interval || 60,
		g.tolerance != null ? g.tolerance : 50,
		g.strategy || 'consistent-hashing',
		Array.isArray(g.members) ? g.members : [],
		Array.isArray(g.filter_subs) ? g.filter_subs : [],
		g.filter_include || '',
		g.filter_exclude || '',
		!!g.include_all
	),
	deleteGroup: (id) => callDeleteGroup(id),
	reorderGroup: (id, direction) => callReorderGroup(id, direction),
	clashApi: (method, path, query, body) => callClashApi(method || 'GET', path || '/', query || '', body || ''),
	logs: (lines) => callLogs(lines || 200),
	clearLogs: () => callClearLogs(),
	debugReport: () => callDebugReport(),
	tsubasaStatus: () => callTsubasaStatus(),
	saveTsubasaSettings: (bin_storage, auto_download, max_sub_tunnels, engine) => callSaveTsubasaSettings(
		bin_storage || 'tmpfs',
		auto_download !== false,
		max_sub_tunnels != null ? Number(max_sub_tunnels) : 4,
		engine || 'auto'
	),
	tsubasaDownload: (kind, url) => callTsubasaDownload(kind || 'yamabiko', url || ''),
	tsubasaInstallUploaded: (kind, filename) => callTsubasaInstallUploaded(kind || 'yamabiko', filename || ''),
	tsubasaParseLink: (link) => callTsubasaParseLink(link || ''),
	saveTsubasa: (t) => callSaveTsubasa(
		t.id || '',
		t.enabled !== false,
		t.name || '',
		t.mode || 'native_core',
		t.link || '',
		t.server || '',
		t.password || '',
		Number(t.listen_port) || 10801,
		t.tun_addr || '10.9.0.2/24',
		t.transport || 'udp',
		t.look || '',
		t.look_name || '',
		t.hello || '',
		t.obfs !== false,
		t.obfs_prefix || '',
		t.fec !== false,
		t.pq !== false,
		Number(t.mtu) || 0,
		Number(t.keepalive) || 0,
		Number(t.paths) || 4,
		t.streams_tcp !== false,
		!!t.streams_udp,
		t.extra_ips || ''
	),
	deleteTsubasa: (id) => callDeleteTsubasa(id),
	tsubasaLog: (id, lines) => callTsubasaLog(id, lines || 150)
});
