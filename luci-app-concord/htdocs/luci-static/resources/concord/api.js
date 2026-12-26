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
	params: ['id', 'name', 'url', 'user_agent', 'auto_update']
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

return baseclass.extend({
	status: () => callStatus(),
	serviceAction: (action) => callServiceAction(action),
	downloadCore: (url) => callDownloadCore(url || ''),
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
		!!sub.auto_update
	),
	deleteSubscription: (id) => callDeleteSubscription(id),
	updateSubscription: (id) => callUpdateSubscription(id),
	updateGeodata: (target) => callUpdateGeodata(target || 'all'),
	profileGroups: () => callProfileGroups(),
	clashApi: (method, path, query, body) => callClashApi(method || 'GET', path || '/', query || '', body || ''),
	logs: (lines) => callLogs(lines || 200),
	clearLogs: () => callClearLogs(),
	debugReport: () => callDebugReport()
});
