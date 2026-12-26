'use strict';

import { readfile, popen, access } from 'fs';

export function shellquote(s) {
	return `'${replace('' + (s ?? ''), "'", "'\\''")}'`;
};

export function uci_bool(v, def) {
	if (v == null || v == '') return !!def;
	return v == '1' || v == 'true' || v === true;
};

export function uci_int(v, def) {
	if (v == null || v == '') return def;
	const n = int(v);
	return n == null ? def : n;
};

export function uci_array(v) {
	if (v == null) return [];
	if (type(v) == 'array') return uniq(filter(v, (x) => x != null && x != ''));
	if (v == '') return [];
	return [v];
};

export function yaml_quote(s) {
	const str = '' + (s ?? '');
	let out = '';
	for (let i = 0; i < length(str); i++) {
		const c = substr(str, i, 1);
		const o = ord(c);
		if (c == '\\') out += '\\\\';
		else if (c == '"') out += '\\"';
		else if (c == '\r') out += '\\r';
		else if (c == '\n') out += '\\n';
		else if (c == '\t') out += '\\t';
		else if (o < 0x20 || o == 0x7f) out += sprintf('\\x%02x', o);
		else out += c;
	}
	return '"' + out + '"';
};

export function get_cgroups_version() {
	return system('mount | grep -q -w "^cgroup"') == 0 ? 1 : 2;
};

export function read_lines_safe(path) {
	if (!access(path, 'r')) return [];
	const content = readfile(path);
	if (!content) return [];
	return split(content, '\n');
};

export function get_process_rss_kb(pid) {
	if (!pid) return 0;
	const status = readfile(`/proc/${pid}/status`);
	if (!status) return 0;
	const m = match(status, /VmRSS:[ \t]+([0-9]+)[ \t]+kB/);
	return m ? int(m[1]) : 0;
};

export function read_tail(path, maxLines) {
	if (!access(path, 'r')) return '';
	const p = popen(`tail -n ${int(maxLines || 200)} ${shellquote(path)} 2>/dev/null`);
	if (!p) return '';
	const out = p.read('all') || '';
	p.close();
	return out;
};
