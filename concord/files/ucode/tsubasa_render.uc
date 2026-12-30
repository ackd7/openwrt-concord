// Tsubasa / Yamabiko TOML config renderer, tsubasa:// URL parser, and bypass helper
// Used by /etc/init.d/concord, /etc/concord/ucode/mixin.uc, /etc/concord/ucode/hijack.ut,
// /etc/concord/ucode/pool.uc, and /usr/share/rpcd/ucode/luci.concord

'use strict';

import { readfile, writefile, chmod, mkdir, access, stat, popen, unlink } from 'fs';
import { sha256 } from 'digest';
import { cursor } from 'uci';
import { uci_bool, uci_int, shellquote, yaml_quote } from '/etc/concord/ucode/include.uc';

export const SUB_TUNNELS_MANIFEST = '/var/run/concord/tsubasa/sub_tunnels.json';
const CORE_CAPS_CACHE = '/var/run/concord/core_caps.json';

export function is_tsubasa_type(t) {
	const k = lc(trim('' + (t ?? '')));
	return k == 'tsubasa' || k == 'yamabiko';
};

export function b64_decode_safe(raw) {
	const compact = replace('' + (raw ?? ''), /[\r\n\t ]+/g, '');
	if (length(compact) < 8 || !match(compact, /^[A-Za-z0-9+_\/=-]+$/)) return null;
	let norm = replace(replace(compact, /-/g, '+'), /_/g, '/');
	const rem = length(norm) % 4;
	if (rem == 2) norm += '==';
	else if (rem == 3) norm += '=';
	else if (rem == 1) return null;
	try {
		return b64dec(norm);
	} catch (e) {
		return null;
	}
};

export function toml_quote(s) {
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
		else if (o < 0x20 || o == 0x7f) out += sprintf('\\u%04x', o);
		else out += c;
	}
	return '"' + out + '"';
};

function pct_decode(s) {
	const str = '' + (s ?? '');
	let out = '';
	for (let i = 0; i < length(str); i++) {
		const ch = substr(str, i, 1);
		if (ch == '%' && i + 2 < length(str)) {
			const h = substr(str, i + 1, 2);
			if (match(h, /^[0-9A-Fa-f]{2}$/)) {
				out += chr(hex(h));
				i += 2;
				continue;
			}
		} else if (ch == '+') {
			out += ' ';
			continue;
		}
		out += ch;
	}
	return out;
}

// Parse a tsubasa://password@host:port?obfs=...&look=...&also=...#name link
export function parse_tsubasa_link(raw) {
	const s = trim('' + (raw ?? ''));
	if (index(lc(s), 'tsubasa://') != 0) return null;
	let rest = substr(s, 10);
	let frag = '';
	const hashPos = index(rest, '#');
	if (hashPos >= 0) {
		frag = pct_decode(substr(rest, hashPos + 1));
		rest = substr(rest, 0, hashPos);
	}
	let query = '';
	const qPos = index(rest, '?');
	if (qPos >= 0) {
		query = substr(rest, qPos + 1);
		rest = substr(rest, 0, qPos);
	}
	let password = '';
	let authority = rest;
	const atPos = rindex(rest, '@');
	if (atPos >= 0) {
		password = pct_decode(substr(rest, 0, atPos));
		authority = substr(rest, atPos + 1);
	}
	const slashPos = index(authority, '/');
	if (slashPos >= 0) authority = substr(authority, 0, slashPos);

	const params = {};
	if (length(query) > 0) {
		const pairs = split(query, '&');
		for (let i = 0; i < length(pairs); i++) {
			const eq = index(pairs[i], '=');
			if (eq > 0) {
				const k = lc(pct_decode(substr(pairs[i], 0, eq)));
				const v = pct_decode(substr(pairs[i], eq + 1));
				params[k] = v;
			}
		}
	}

	const servers = [];
	if (length(trim(authority)) > 0) push(servers, trim(authority));
	if (params.also && length(trim(params.also)) > 0) {
		for (let a in split(params.also, ',')) {
			const ca = trim(a);
			if (length(ca) > 0) push(servers, ca);
		}
	}

	const look = params.look || '';
	const obfsParam = params.obfs || '';
	let obfs = true;
	let obfs_prefix = '';
	if (length(look) > 0) {
		obfs = false;
	} else if (obfsParam == '0' || lc(obfsParam) == 'false' || lc(obfsParam) == 'off' || lc(obfsParam) == 'none') {
		obfs = false;
	} else if (lc(obfsParam) == 'tls') {
		obfs = true;
		obfs_prefix = 'tls';
	} else if (lc(obfsParam) == 'plain') {
		obfs = true;
		obfs_prefix = '';
	}

	const helloRaw = lc(trim(params.hello || ''));
	return {
		name: trim(frag),
		server: join(',', servers),
		password: password,
		tun_addr: params['tun-addr'] || params.tun_addr || '10.9.0.2/24',
		transport: params.transport || 'udp',
		look: look,
		look_name: params.sni || params['look-name'] || params.look_name || '',
		hello: helloRaw == 'browser' ? 'browser' : '',
		obfs: obfs,
		obfs_prefix: obfs_prefix,
		fec: params.fec == null ? true : (params.fec != '0' && lc(params.fec) != 'false'),
		pq: params.pq == null ? true : (params.pq != '0' && lc(params.pq) != 'false'),
		mtu: max(0, min(9000, int(params.mtu) || 0)),
		keepalive: max(0, min(3600, int(params.keepalive) || 0)),
		paths: max(1, min(8, int(params.paths) || 4)),
		via: trim(params.via || ''),
		streams_tcp: true,
		streams_udp: params.udp == null ? true : (params.udp == '1' || lc(params.udp || '') == 'true')
	};
};

// Split a single endpoint "host:port" or "[ipv6]:port" into { host, port } (port=0 if invalid or range)
export function split_endpoint_host_port(ep) {
	const s = trim('' + (ep ?? ''));
	if (length(s) == 0) return { host: '', port: 0 };
	let host = '';
	let portStr = '';
	if (substr(s, 0, 1) == '[') {
		const rb = index(s, ']');
		if (rb <= 1) return { host: '', port: 0 };
		host = substr(s, 1, rb - 1);
		if (rb + 1 < length(s) && substr(s, rb + 1, 1) == ':') {
			portStr = substr(s, rb + 2);
		}
	} else {
		const colon = rindex(s, ':');
		if (colon > 0 && index(s, ':') == colon) {
			host = trim(substr(s, 0, colon));
			portStr = trim(substr(s, colon + 1));
		} else {
			host = s;
		}
	}
	if (!match(portStr, /^[0-9]{1,5}$/)) return { host: host, port: 0 };
	const p = int(portStr);
	if (p < 1 || p > 65535) return { host: host, port: 0 };
	return { host: host, port: p };
};

// Check whether a Tsubasa tunnel spec can run natively inside ackd7/concord Rust core.
export function can_use_native_tsubasa(spec) {
	if (!spec) return false;
	if (length(trim('' + (spec.password || ''))) == 0) return false;
	const tr = lc(trim('' + (spec.transport || 'udp')));
	if (tr != '' && tr != 'udp') return false;
	const lk = lc(trim('' + (spec.look || '')));
	if (lk != '' && lk != 'none' && lk != 'quic') return false;
	if (length(trim('' + (spec.via || ''))) > 0) return false;
	const firstEp = trim(split('' + (spec.server || ''), ',')[0] || '');
	const hp = split_endpoint_host_port(firstEp);
	return length(hp.host) > 0 && hp.port > 0;
};

// Probe installed Concord binary (cached by path|mtime|size) for native `type: tsubasa` support.
export function detect_core_native_tsubasa(uci) {
	const storage = uci.get('concord', 'config', 'core_storage') || 'tmpfs';
	let bin = uci.get('concord', 'config', 'core_path') || '';
	if (!bin) bin = storage == 'persistent' ? '/usr/bin/concord' : '/tmp/concord/concord';
	if (!access(bin, 'x')) return false;
	const st = stat(bin);
	if (!st || st.type != 'file') return false;
	const key = `${bin}|${st.mtime || 0}|${st.size || 0}`;

	if (access(CORE_CAPS_CACHE, 'r')) {
		try {
			const cached = json(readfile(CORE_CAPS_CACHE) || '');
			if (cached && cached.key == key && type(cached.native_tsubasa) == 'bool') {
				return cached.native_tsubasa;
			}
		} catch (e) {}
	}

	mkdir('/tmp/concord');
	const probePath = '/tmp/concord/cap_tsubasa_probe.yaml';
	const probeYaml = 'proxies:\n  - name: tsubasa-cap\n    type: tsubasa\n    server: 127.0.0.1\n    port: 15300\n    password: cap\nproxy-groups:\n  - name: Proxy\n    type: select\n    proxies:\n      - tsubasa-cap\nrules:\n  - MATCH,Proxy\n';
	let supported = false;
	if (writefile(probePath, probeYaml) != null) {
		const dir = replace(bin, /\/[^\/]+$/, '') || '/';
		const p = popen(`LD_LIBRARY_PATH=${shellquote(dir + ':/usr/lib:/lib')} ${shellquote(bin)} -t -c ${shellquote(probePath)} </dev/null 2>&1`);
		if (p) {
			const out = trim(p.read('all') || '');
			const rc = p.close();
			if (rc == 0) {
				try {
					const parsed = json(out);
					supported = parsed != null && (!parsed.warnings || length(parsed.warnings) == 0);
				} catch (e) {
					supported = index(lc(out), 'tsubasa') < 0 && index(lc(out), 'error') < 0;
				}
			}
		}
		unlink(probePath);
	}

	mkdir('/var/run/concord');
	writefile(CORE_CAPS_CACHE, sprintf('%J\n', { key: key, native_tsubasa: supported }));
	return supported;
};

export function resolve_tsubasa_engine(uci) {
	const raw = lc(trim('' + (uci.get('concord', 'tsubasa', 'engine') || 'auto')));
	const engine = index(['auto', 'native', 'sidecar'], raw) >= 0 ? raw : 'auto';
	const coreNative = detect_core_native_tsubasa(uci);
	const useNative = engine == 'native' ? true : (engine == 'sidecar' ? false : coreNative);
	return { engine: engine, core_native: coreNative, use_native: useNative };
};

export function is_manual_tunnel_native(t, eng) {
	if (!t || t.mode == 'udp_tunnel') return false;
	if (!can_use_native_tsubasa(t)) return false;
	if (t.mode == 'native_core') return eng.core_native || eng.engine == 'native';
	return eng.use_native;
};

// Render a native ackd7/concord `type: tsubasa` YAML proxy block matching crates/config/src/proxy/parse/tsubasa.rs.
export function render_native_tsubasa_yaml(finalName, spec) {
	const firstEp = trim(split('' + (spec.server || ''), ',')[0] || '');
	const hp = split_endpoint_host_port(firstEp);
	const lines = [
		`  - name: ${yaml_quote(finalName)}`,
		'    type: tsubasa',
		`    server: ${yaml_quote(hp.host)}`,
		`    port: ${hp.port}`,
		`    password: ${yaml_quote(spec.password || '')}`,
		`    udp: ${spec.streams_udp ? 'true' : 'false'}`,
		'    transport: udp'
	];
	const lk = lc(trim('' + (spec.look || '')));
	if (lk == 'quic') {
		push(lines, '    look: quic');
		const sni = trim('' + (spec.look_name || ''));
		if (length(sni) > 0) push(lines, `    sni: ${yaml_quote(sni)}`);
		if (lc(trim('' + (spec.hello || ''))) == 'browser') push(lines, '    hello: browser');
	} else if (spec.obfs) {
		const pref = lc(trim('' + (spec.obfs_prefix || '')));
		push(lines, `    obfs: ${pref == 'tls' ? 'tls' : 'plain'}`);
	} else {
		push(lines, '    obfs: none');
	}
	const ka = int(spec.keepalive) || 0;
	if (ka > 0) push(lines, `    keepalive: ${ka}`);
	const mtu = int(spec.mtu) || 0;
	if (mtu > 0) push(lines, `    mtu: ${mtu}`);
	if (spec.pq === false) push(lines, '    pq: false');
	return lines;
};

// Extract host (IP or domain) from an endpoint string like "1.2.3.4:15300", "[2001:db8::1]:15300", "host:15300-15363"
export function extract_endpoint_host(ep) {
	const s = trim('' + (ep ?? ''));
	if (length(s) == 0) return '';
	if (substr(s, 0, 1) == '[') {
		const rb = index(s, ']');
		return rb > 1 ? substr(s, 1, rb - 1) : '';
	}
	const colon = rindex(s, ':');
	if (colon > 0 && index(s, ':') == colon) {
		return trim(substr(s, 0, colon));
	}
	return s;
};

export function is_ipv4_literal(h) {
	return match('' + (h ?? ''), /^[0-9]{1,3}(\.[0-9]{1,3}){3}$/) != null;
};

export function is_ipv6_literal(h) {
	return index('' + (h ?? ''), ':') >= 0 && match('' + (h ?? ''), /^[0-9A-Fa-f:]+$/) != null;
};

// Extract tsubasa:// links from plain-text or Base64-encoded subscription content.
export function extract_tsubasa_links_from_text(raw) {
	const text = '' + (raw ?? '');
	if (length(trim(text)) == 0) return [];
	let scan = text;
	if (index(lc(scan), 'tsubasa://') < 0) {
		const dec = b64_decode_safe(scan);
		if (!dec || index(lc(dec), 'tsubasa://') < 0) return [];
		scan = dec;
	}
	const out = [];
	const lines = split(replace(scan, /\r\n/g, '\n'), '\n');
	for (let i = 0; i < length(lines); i++) {
		const ln = trim(lines[i]);
		if (index(lc(ln), 'tsubasa://') != 0) continue;
		const p = parse_tsubasa_link(ln);
		if (!p || length(p.server) == 0) continue;
		if (length(p.name) == 0) p.name = extract_endpoint_host(split(p.server, ',')[0]) || `tsubasa-${i + 1}`;
		push(out, p);
	}
	return out;
};

function parse_bool_val(v, def) {
	if (v == null || v === '') return def;
	const s = lc(trim('' + v));
	if (s == '1' || s == 'true' || s == 'yes' || s == 'on') return true;
	if (s == '0' || s == 'false' || s == 'no' || s == 'off') return false;
	return def;
}

function combine_host_port(server, port) {
	const s = trim('' + (server ?? ''));
	const p = trim('' + (port ?? ''));
	if (length(s) == 0) return '';
	if (length(p) == 0) return s;
	if (index(s, ',') >= 0) return s;
	if (substr(s, 0, 1) == '[') {
		const rb = index(s, ']');
		if (rb > 0 && rb + 1 < length(s) && substr(s, rb + 1, 1) == ':') return s;
		return `${s}:${p}`;
	}
	if (is_ipv6_literal(s)) return `[${s}]:${p}`;
	if (index(s, ':') >= 0) return s;
	return `${s}:${p}`;
}

// Normalize a Clash/Mihomo YAML proxy field map (type: tsubasa | yamabiko) into a tunnel spec.
export function normalize_tsubasa_yaml_fields(fields) {
	if (!fields) return null;
	const linkStr = trim('' + (fields.link || fields.uri || fields.url || ''));
	const parsed = length(linkStr) > 0 ? parse_tsubasa_link(linkStr) : null;

	const rawSrv = trim('' + (fields.server || ''));
	const rawPort = trim('' + (fields.ports || fields.port || ''));
	const primaryEp = length(rawSrv) > 0 ? combine_host_port(rawSrv, rawPort) : (parsed ? parsed.server : '');
	const eps = [];
	if (length(primaryEp) > 0) {
		for (let ep in split(primaryEp, ',')) {
			const c = trim(ep);
			if (length(c) > 0) push(eps, c);
		}
	}
	const extraEpStr = trim('' + (fields.also || fields.exits || ''));
	if (length(extraEpStr) > 0) {
		for (let ep in split(extraEpStr, ',')) {
			const c = trim(ep);
			if (length(c) > 0 && index(eps, c) < 0) push(eps, c);
		}
	}
	if (length(eps) == 0) return null;

	const transportRaw = lc(trim('' + (fields.transport || (parsed ? parsed.transport : 'udp'))));
	const transport = index(['udp', 'faketcp', 'faketcp-auto'], transportRaw) >= 0 ? transportRaw : 'udp';
	const lookRaw = lc(trim('' + (fields.look ?? (parsed ? parsed.look : ''))));
	const look = index(['', 'quic', 'tls'], lookRaw) >= 0 ? lookRaw : '';
	const lookName = trim('' + (fields.sni || fields['look-name'] || fields.look_name || fields.servername || (parsed ? parsed.look_name : '')));
	const helloRaw = lc(trim('' + (fields.hello ?? (parsed ? parsed.hello : ''))));
	const hello = helloRaw == 'browser' ? 'browser' : '';
	const obfsRaw = fields.obfs;
	let obfs = length(look) == 0;
	let obfsPrefix = trim('' + (fields['obfs-prefix'] || fields.obfs_prefix || (parsed ? parsed.obfs_prefix : '')));
	if (length(look) > 0) {
		obfs = false;
	} else if (obfsRaw != null && obfsRaw !== '') {
		const ol = lc(trim('' + obfsRaw));
		if (ol == 'tls') {
			obfs = true;
			obfsPrefix = 'tls';
		} else if (ol == 'plain') {
			obfs = true;
			obfsPrefix = '';
		} else if (ol == 'none' || ol == 'false' || ol == '0' || ol == 'off') {
			obfs = false;
			obfsPrefix = '';
		} else {
			obfs = parse_bool_val(obfsRaw, true);
		}
	} else if (parsed) {
		obfs = parsed.obfs;
	}

	const password = '' + (fields.password ?? fields.psk ?? (parsed ? parsed.password : ''));
	const tunAddr = trim('' + (fields['tun-addr'] || fields.tun_addr || (parsed ? parsed.tun_addr : '') || '10.9.0.2/24'));
	const fec = parse_bool_val(fields.fec, parsed ? parsed.fec : true);
	const pq = parse_bool_val(fields.pq, parsed ? parsed.pq !== false : true);
	const mtu = max(0, min(9000, int(fields.mtu) || (parsed ? (parsed.mtu || 0) : 0)));
	const keepalive = max(0, min(3600, int(fields.keepalive) || (parsed ? (parsed.keepalive || 0) : 0)));
	const paths = max(1, min(8, int(fields.paths) || (parsed ? parsed.paths : 4)));
	const streamsUdp = parse_bool_val(fields['streams-udp'] ?? fields.streams_udp ?? fields.udp, parsed ? !!parsed.streams_udp : true);
	const extraIps = trim('' + (fields['extra-ips'] || fields.extra_ips || ''));
	const via = trim('' + (fields.via || (parsed ? (parsed.via || '') : '')));

	return {
		name: trim('' + (fields.name || (parsed ? parsed.name : '') || extract_endpoint_host(eps[0]))),
		server: join(',', eps),
		password: password,
		tun_addr: tunAddr,
		transport: transport,
		look: look,
		look_name: lookName,
		hello: hello,
		obfs: obfs,
		obfs_prefix: obfsPrefix,
		fec: fec,
		pq: pq,
		mtu: mtu,
		keepalive: keepalive,
		paths: paths,
		via: via,
		streams_tcp: true,
		streams_udp: streamsUdp,
		extra_ips: extraIps
	};
};

export function make_sub_tunnel_id(sourceId, nodeName, server) {
	const h = sha256(`${sourceId || ''}|${nodeName || ''}|${server || ''}`) || '00000000';
	return 'subt_' + substr(h, 0, 8);
};

export function build_reserved_tsubasa_ports(uci) {
	const used = {};
	const coreKeys = [ ['mixed_port', 7890], ['redir_port', 7892], ['tproxy_port', 7893], ['dns_port', 1053] ];
	for (let i = 0; i < length(coreKeys); i++) {
		const p = uci_int(uci.get('concord', 'core', coreKeys[i][0]), coreKeys[i][1]);
		if (p > 0) used['' + p] = true;
	}
	uci.foreach('concord', 'tsubasa', (s) => {
		const p = uci_int(s.listen_port, 10801);
		if (p > 0) used['' + p] = true;
	});
	return used;
};

export function read_sub_tunnels_manifest() {
	if (!access(SUB_TUNNELS_MANIFEST, 'r')) return [];
	const raw = readfile(SUB_TUNNELS_MANIFEST) || '';
	if (length(trim(raw)) == 0) return [];
	try {
		const parsed = json(raw);
		return type(parsed) == 'array' ? parsed : [];
	} catch (e) {
		return [];
	}
};

export function write_sub_tunnels_manifest(list) {
	mkdir('/var/run/concord');
	mkdir('/var/run/concord/tsubasa');
	const payload = sprintf('%J\n', type(list) == 'array' ? list : []);
	if (writefile(SUB_TUNNELS_MANIFEST, payload) == null) return false;
	chmod(SUB_TUNNELS_MANIFEST, 0o600);
	return true;
};

export function get_sub_tunnels_signature() {
	const list = read_sub_tunnels_manifest();
	const parts = [];
	for (let i = 0; i < length(list); i++) {
		const t = list[i];
		if (!t.active) continue;
		const pwHash = length(t.password || '') > 0 ? substr(sha256(t.password) || '', 0, 12) : '';
		push(parts, join(',', [
			t.id || '', t.server || '', '' + (t.listen_port || 0), t.tun_addr || '',
			t.transport || '', t.look || '', t.look_name || '', t.obfs ? '1' : '0',
			t.obfs_prefix || '', t.fec ? '1' : '0', '' + (t.paths || 4),
			t.streams_tcp ? '1' : '0', t.streams_udp ? '1' : '0', t.extra_ips || '', pwHash
		]));
	}
	return join(';', parts);
};

export function load_tsubasa_tunnels(uci) {
	const out = [];
	uci.foreach('concord', 'tsubasa', (s) => {
		const tid = s['.name'];
		const linkStr = trim('' + (s.link || ''));
		const parsed = length(linkStr) > 0 ? parse_tsubasa_link(linkStr) : null;
		const serverRaw = trim('' + (s.server || '')) || (parsed ? parsed.server : '');
		const name = trim('' + (s.name || '')) || (parsed && length(parsed.name) > 0 ? parsed.name : tid);
		const mode = index(['native_core', 'yamabiko_socks', 'udp_tunnel'], s.mode) >= 0 ? s.mode : 'yamabiko_socks';
		const port = max(1024, min(65535, uci_int(s.listen_port, 10801)));
		const transport = index(['udp', 'faketcp', 'faketcp-auto'], s.transport) >= 0
			? s.transport
			: (parsed && index(['udp', 'faketcp', 'faketcp-auto'], parsed.transport) >= 0 ? parsed.transport : 'udp');
		const look = trim('' + (s.look ?? (parsed ? parsed.look : '')));
		const look_name = trim('' + (s.look_name ?? (parsed ? parsed.look_name : '')));
		const helloRaw = lc(trim('' + (s.hello ?? (parsed ? parsed.hello : ''))));
		const hello = helloRaw == 'browser' ? 'browser' : '';
		const obfs = s.obfs != null ? uci_bool(s.obfs, true) : (parsed ? parsed.obfs : (length(look) == 0));
		const obfs_prefix = trim('' + (s.obfs_prefix ?? (parsed ? parsed.obfs_prefix : '')));
		const fec = s.fec != null ? uci_bool(s.fec, true) : (parsed ? parsed.fec : true);
		const pq = s.pq != null ? uci_bool(s.pq, true) : (parsed ? parsed.pq !== false : true);
		const mtu = max(0, min(9000, uci_int(s.mtu, parsed ? (parsed.mtu || 0) : 0)));
		const keepalive = max(0, min(3600, uci_int(s.keepalive, parsed ? (parsed.keepalive || 0) : 0)));
		const paths = max(1, min(8, uci_int(s.paths, parsed ? parsed.paths : 4)));
		const tun_addr = trim('' + (s.tun_addr || '')) || (parsed && length(parsed.tun_addr) > 0 ? parsed.tun_addr : '10.9.0.2/24');
		const password = trim('' + (s.password || '')) || (parsed ? parsed.password : '');

		push(out, {
			id: tid,
			enabled: uci_bool(s.enabled, false),
			name: name,
			mode: mode,
			link: linkStr,
			server: serverRaw,
			password: password,
			listen_port: port,
			tun_addr: tun_addr,
			transport: transport,
			look: look,
			look_name: look_name,
			hello: hello,
			obfs: obfs,
			obfs_prefix: obfs_prefix,
			fec: fec,
			pq: pq,
			mtu: mtu,
			keepalive: keepalive,
			paths: paths,
			streams_tcp: uci_bool(s.streams_tcp, true),
			streams_udp: uci_bool(s.streams_udp, false),
			extra_ips: trim('' + (s.extra_ips || ''))
		});
	});
	return out;
};

// Collect all enabled Tsubasa server IPs and domains for automatic direct bypass
// Includes both manual UCI tsubasa tunnels and active subscription-imported tunnels.
export function collect_tsubasa_bypass(uci, extraSubTunnels) {
	const ips4 = [];
	const ips6 = [];
	const domains = [];
	const seen4 = {};
	const seen6 = {};
	const seenDom = {};
	const tunnels = load_tsubasa_tunnels(uci);
	const subTunnels = extraSubTunnels != null ? extraSubTunnels : read_sub_tunnels_manifest();

	const addHost = (h) => {
		const ch = trim('' + (h ?? ''));
		if (length(ch) == 0) return;
		if (is_ipv4_literal(ch)) {
			if (!seen4[ch]) { seen4[ch] = true; push(ips4, ch); }
		} else if (is_ipv6_literal(ch)) {
			if (!seen6[ch]) { seen6[ch] = true; push(ips6, ch); }
		} else if (match(ch, /^[A-Za-z0-9.-]+$/)) {
			const lcH = lc(ch);
			if (!seenDom[lcH]) { seenDom[lcH] = true; push(domains, lcH); }
		}
	};

	const addTunnelHosts = (t) => {
		for (let ep in split(t.server || '', ',')) {
			addHost(extract_endpoint_host(ep));
		}
		if (length(t.extra_ips || '') > 0) {
			for (let ep in split(replace(t.extra_ips, /[\r\n,]+/g, ' '), ' ')) {
				const clean = replace(trim(ep), /\/[0-9]+$/, '');
				addHost(clean);
			}
		}
	};

	let enabledCount = 0;
	for (let i = 0; i < length(tunnels); i++) {
		const t = tunnels[i];
		if (!t.enabled) continue;
		enabledCount++;
		addTunnelHosts(t);
	}
	for (let i = 0; i < length(subTunnels); i++) {
		const st = subTunnels[i];
		if (!st.active) continue;
		enabledCount++;
		addTunnelHosts(st);
	}
	return { ips4: ips4, ips6: ips6, domains: domains, has_enabled: enabledCount > 0 };
};

// Render one yamabiko pure proxy-mode TOML config file (no TUN, no route takeover, no DNS hijack).
export function render_yamabiko_toml(t) {
	const lines = [];
	push(lines, '# Auto-generated by OpenWrt Concord Tsubasa sidecar');
	push(lines, '# Password is supplied via TSUBASA_PASSWORD environment variable.');
	const eps = filter(map(split(t.server, ','), (x) => trim(x)), (x) => length(x) > 0);
	if (length(eps) == 1) {
		push(lines, `server = ${toml_quote(eps[0])}`);
	} else if (length(eps) > 1) {
		const exits = [];
		for (let i = 0; i < length(eps); i++) {
			push(exits, toml_quote(`exit${i + 1}=${eps[i]}`));
		}
		push(lines, `exits = [${join(', ', exits)}]`);
		push(lines, 'active = "exit1"');
	}
	push(lines, 'mode = "proxy"');
	push(lines, `socks-listen = ${toml_quote('127.0.0.1:' + t.listen_port)}`);
	push(lines, `tun-addr = ${toml_quote(t.tun_addr || '10.9.0.2/24')}`);
	push(lines, `transport = ${toml_quote(t.transport || 'udp')}`);
	if (length(t.look) > 0) {
		push(lines, `look = ${toml_quote(t.look)}`);
		if (length(t.look_name) > 0) {
			push(lines, `look-name = ${toml_quote(t.look_name)}`);
		}
	}
	push(lines, `paths = ${t.paths || 4}`);
	push(lines, 'window = "auto"');
	push(lines, 'policy = "auto"');
	push(lines, 'calibrate = true');
	push(lines, 'pmtu = true');
	push(lines, 'reorder = true');
	push(lines, 'keepalive = "15s"');
	push(lines, 'control = ""');
	push(lines, '');
	push(lines, '[fec]');
	push(lines, `enabled = ${t.fec ? 'true' : 'false'}`);
	push(lines, 'harq = true');
	push(lines, '');
	push(lines, '[obfs]');
	const obfsEnabled = length(t.look) > 0 ? false : !!t.obfs;
	push(lines, `enabled = ${obfsEnabled ? 'true' : 'false'}`);
	if (obfsEnabled && length(t.obfs_prefix) > 0) {
		push(lines, `prefix = ${toml_quote(t.obfs_prefix)}`);
	}
	push(lines, '');
	push(lines, '[streams]');
	push(lines, `tcp = ${t.streams_tcp ? 'true' : 'false'}`);
	push(lines, `udp = ${t.streams_udp ? 'true' : 'false'}`);
	return join('\n', lines) + '\n';
};

// Render and write a tunnel's yamabiko TOML file (mode 0600, without password).
export function render_tunnel_file(tid, dst) {
	const uci = cursor();
	uci.load('concord');
	const tunnels = load_tsubasa_tunnels(uci);
	let hit = null;
	for (let i = 0; i < length(tunnels); i++) {
		if (tunnels[i].id == tid) { hit = tunnels[i]; break; }
	}
	if (!hit || length(hit.server) == 0) return null;
	const content = render_yamabiko_toml(hit);
	if (writefile(dst, content) == null) return null;
	chmod(dst, 0o600);
	return hit;
};

export function render_sub_tunnel_file(tid, dst) {
	const list = read_sub_tunnels_manifest();
	let hit = null;
	for (let i = 0; i < length(list); i++) {
		if (list[i].id == tid) { hit = list[i]; break; }
	}
	if (!hit || length(hit.server || '') == 0) return null;
	const content = render_yamabiko_toml(hit);
	if (writefile(dst, content) == null) return null;
	chmod(dst, 0o600);
	return hit;
};

// Return a deterministic signature of all Tsubasa settings + enabled tunnels
// so concord.init reload_service triggers a full restart whenever sidecars change.
export function get_tsubasa_signature(uci) {
	const eng = resolve_tsubasa_engine(uci);
	const storage = uci.get('concord', 'tsubasa', 'bin_storage') || 'tmpfs';
	const ypath = uci.get('concord', 'tsubasa', 'yamabiko_path') || '';
	const cpath = uci.get('concord', 'tsubasa', 'client_path') || '';
	const maxSub = '' + uci_int(uci.get('concord', 'tsubasa', 'max_sub_tunnels'), 4);
	const tunnels = load_tsubasa_tunnels(uci);
	const parts = [ `${eng.engine}:${eng.core_native ? '1' : '0'}:${storage}:${ypath}:${cpath}:${maxSub}` ];
	for (let i = 0; i < length(tunnels); i++) {
		const t = tunnels[i];
		if (!t.enabled) continue;
		const pwHash = length(t.password) > 0 ? substr(sha256(t.password) || '', 0, 12) : '';
		push(parts, join(',', [
			t.id, t.mode, t.server, '' + t.listen_port, t.tun_addr,
			t.transport, t.look, t.look_name, t.hello, t.obfs ? '1' : '0', t.obfs_prefix,
			t.fec ? '1' : '0', t.pq ? '1' : '0', '' + t.mtu, '' + t.keepalive,
			'' + t.paths, t.streams_tcp ? '1' : '0', t.streams_udp ? '1' : '0',
			t.extra_ips, pwHash
		]));
	}
	return join(';', parts);
};
