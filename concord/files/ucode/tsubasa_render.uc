// Tsubasa / Yamabiko TOML config renderer, tsubasa:// URL parser, and bypass helper
// Used by /etc/init.d/concord, /etc/concord/ucode/mixin.uc, /etc/concord/ucode/hijack.ut,
// /etc/concord/ucode/pool.uc, and /usr/share/rpcd/ucode/luci.concord

'use strict';

import { writefile, chmod } from 'fs';
import { sha256 } from 'digest';
import { cursor } from 'uci';
import { uci_bool, uci_int } from '/etc/concord/ucode/include.uc';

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
	} else if (obfsParam == '0' || lc(obfsParam) == 'false' || lc(obfsParam) == 'off') {
		obfs = false;
	} else if (lc(obfsParam) == 'tls' || lc(obfsParam) == 'none') {
		obfs = true;
		obfs_prefix = lc(obfsParam);
	}

	return {
		name: trim(frag),
		server: join(',', servers),
		password: password,
		tun_addr: params['tun-addr'] || params.tun_addr || '',
		transport: params.transport || 'udp',
		look: look,
		look_name: params['look-name'] || params.look_name || '',
		obfs: obfs,
		obfs_prefix: obfs_prefix,
		fec: params.fec == null ? true : (params.fec != '0' && lc(params.fec) != 'false'),
		paths: int(params.paths) || 4
	};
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

export function load_tsubasa_tunnels(uci) {
	const out = [];
	uci.foreach('concord', 'tsubasa', (s) => {
		const tid = s['.name'];
		const linkStr = trim('' + (s.link || ''));
		const parsed = length(linkStr) > 0 ? parse_tsubasa_link(linkStr) : null;
		const serverRaw = trim('' + (s.server || '')) || (parsed ? parsed.server : '');
		const name = trim('' + (s.name || '')) || (parsed && length(parsed.name) > 0 ? parsed.name : tid);
		const mode = (s.mode == 'udp_tunnel') ? 'udp_tunnel' : 'yamabiko_socks';
		const port = max(1024, min(65535, uci_int(s.listen_port, 10801)));
		const transport = index(['udp', 'faketcp', 'faketcp-auto'], s.transport) >= 0
			? s.transport
			: (parsed && index(['udp', 'faketcp', 'faketcp-auto'], parsed.transport) >= 0 ? parsed.transport : 'udp');
		const look = trim('' + (s.look ?? (parsed ? parsed.look : '')));
		const look_name = trim('' + (s.look_name ?? (parsed ? parsed.look_name : '')));
		const obfs = s.obfs != null ? uci_bool(s.obfs, true) : (parsed ? parsed.obfs : (length(look) == 0));
		const obfs_prefix = trim('' + (s.obfs_prefix ?? (parsed ? parsed.obfs_prefix : '')));
		const fec = s.fec != null ? uci_bool(s.fec, true) : (parsed ? parsed.fec : true);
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
			obfs: obfs,
			obfs_prefix: obfs_prefix,
			fec: fec,
			paths: paths,
			streams_tcp: uci_bool(s.streams_tcp, true),
			streams_udp: uci_bool(s.streams_udp, false),
			extra_ips: trim('' + (s.extra_ips || ''))
		});
	});
	return out;
};

// Collect all enabled Tsubasa server IPs and domains for automatic direct bypass
export function collect_tsubasa_bypass(uci) {
	const ips4 = [];
	const ips6 = [];
	const domains = [];
	const seen4 = {};
	const seen6 = {};
	const seenDom = {};
	const tunnels = load_tsubasa_tunnels(uci);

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

	for (let i = 0; i < length(tunnels); i++) {
		const t = tunnels[i];
		if (!t.enabled) continue;
		for (let ep in split(t.server, ',')) {
			addHost(extract_endpoint_host(ep));
		}
		if (length(t.extra_ips) > 0) {
			for (let ep in split(replace(t.extra_ips, /[\r\n,]+/g, ' '), ' ')) {
				const clean = replace(trim(ep), /\/[0-9]+$/, '');
				addHost(clean);
			}
		}
	}
	return { ips4: ips4, ips6: ips6, domains: domains, has_enabled: length(filter(tunnels, (x) => x.enabled)) > 0 };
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

// Return a deterministic signature of all Tsubasa settings + enabled tunnels
// so concord.init reload_service triggers a full restart whenever sidecars change.
export function get_tsubasa_signature(uci) {
	const storage = uci.get('concord', 'tsubasa', 'bin_storage') || 'tmpfs';
	const ypath = uci.get('concord', 'tsubasa', 'yamabiko_path') || '';
	const cpath = uci.get('concord', 'tsubasa', 'client_path') || '';
	const tunnels = load_tsubasa_tunnels(uci);
	const parts = [ `${storage}:${ypath}:${cpath}` ];
	for (let i = 0; i < length(tunnels); i++) {
		const t = tunnels[i];
		if (!t.enabled) continue;
		const pwHash = length(t.password) > 0 ? substr(sha256(t.password) || '', 0, 12) : '';
		push(parts, join(',', [
			t.id, t.mode, t.server, '' + t.listen_port, t.tun_addr,
			t.transport, t.look, t.look_name, t.obfs ? '1' : '0', t.obfs_prefix,
			t.fec ? '1' : '0', '' + t.paths, t.streams_tcp ? '1' : '0', t.streams_udp ? '1' : '0',
			t.extra_ips, pwHash
		]));
	}
	return join(';', parts);
};
