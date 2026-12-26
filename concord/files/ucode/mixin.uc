#!/usr/bin/ucode
// Zero-yq pure ucode YAML runtime synthesizer for Concord
// Preserves proxies, proxy-groups, providers, rules and comments intact while
// injecting OpenWrt UCI runtime overrides safely.

'use strict';

import { readfile, writefile, access } from 'fs';
import { cursor } from 'uci';
import { uci_bool, uci_int, uci_array, yaml_quote } from '/etc/concord/ucode/include.uc';

const srcPath = ARGV[0];
const dstPath = ARGV[1];

if (!srcPath || !dstPath) {
	warn("Usage: mixin.uc <src.yaml> <dst.yaml>\n");
	exit(1);
}

const raw = readfile(srcPath);
if (raw == null) {
	warn(`Cannot read profile: ${srcPath}\n`);
	exit(1);
}

const uci = cursor();
uci.load('concord');

const core_only = uci_bool(uci.get('concord', 'config', 'core_only'), false);
const mixin_enabled = uci_bool(uci.get('concord', 'mixin', 'enabled'), true);

// If mixin is disabled or core_only wants raw profile untouched, just copy
if (!mixin_enabled) {
	writefile(dstPath, raw);
	exit(0);
}

const log_level = uci.get('concord', 'core', 'log_level') || 'warning';
const mode = uci.get('concord', 'core', 'mode') || 'rule';
const ipv6 = uci_bool(uci.get('concord', 'core', 'ipv6'), true);
const allow_lan = uci_bool(uci.get('concord', 'core', 'allow_lan'), true);
const mixed_port = uci_int(uci.get('concord', 'core', 'mixed_port'), 7890);
const redir_port = uci_int(uci.get('concord', 'core', 'redir_port'), 7892);
const tproxy_port = uci_int(uci.get('concord', 'core', 'tproxy_port'), 7893);
const dns_port = uci_int(uci.get('concord', 'core', 'dns_port'), 1053);
const dns_mode = uci.get('concord', 'core', 'dns_mode') || 'fake-ip';
const api_listen = uci.get('concord', 'core', 'api_listen') || '127.0.0.1:9090';
const api_secret = uci.get('concord', 'core', 'api_secret') || '';
const routing_mark = uci_int(uci.get('concord', 'core', 'routing_mark'), 354);
const tun_device = uci.get('concord', 'core', 'tun_device') || 'concord0';
const tun_mtu = uci_int(uci.get('concord', 'core', 'tun_mtu'), 1500);
const mitm_enable = uci_bool(uci.get('concord', 'core', 'mitm_enable'), false);
const mitm_script_memory_mb = uci_int(uci.get('concord', 'core', 'mitm_script_memory_mb'), 32);

const proxy_enabled = uci_bool(uci.get('concord', 'proxy', 'enabled'), true);
const tcp_mode = uci.get('concord', 'proxy', 'tcp_mode') || 'redirect';
const udp_mode = uci.get('concord', 'proxy', 'udp_mode') || 'tproxy';

const overwrite_dns = uci_bool(uci.get('concord', 'mixin', 'overwrite_dns'), true);
const custom_mixin = uci_bool(uci.get('concord', 'mixin', 'custom_mixin'), false);
const fake_ip_range = uci.get('concord', 'mixin', 'fake_ip_range') || '198.18.0.1/16';
const fake_ip6_range = uci.get('concord', 'mixin', 'fake_ip6_range') || 'fc00::/18';
const dns_default = uci_array(uci.get('concord', 'mixin', 'dns_default'));
const dns_nameserver = uci_array(uci.get('concord', 'mixin', 'dns_nameserver'));
const dns_fallback = uci_array(uci.get('concord', 'mixin', 'dns_fallback'));
const fake_ip_filter = uci_array(uci.get('concord', 'mixin', 'fake_ip_filter'));

const use_redirect = !core_only && proxy_enabled && tcp_mode == 'redirect';
const use_tproxy = !core_only && proxy_enabled && (tcp_mode == 'tproxy' || udp_mode == 'tproxy');
const use_tun = !core_only && proxy_enabled && (tcp_mode == 'tun' || udp_mode == 'tun');

// Keys we replace at top level
const replaceKeys = {
	'mixed-port': true,
	'redir-port': true,
	'tproxy-port': true,
	'allow-lan': true,
	'bind-address': true,
	'mode': true,
	'log-level': true,
	'ipv6': true,
	'external-controller': true,
	'secret': true,
	'routing-mark': true,
	'tun': true
};

if (overwrite_dns) {
	replaceKeys['dns'] = true;
}

// Parse optional custom_mixin rules-prepend from /etc/concord/mixin.yaml
const prependRules = [];
if (custom_mixin && access('/etc/concord/mixin.yaml', 'r')) {
	const mraw = readfile('/etc/concord/mixin.yaml') || '';
	let inPrepend = false;
	for (let line in split(mraw, '\n')) {
		const clean = replace(line, /\r$/, '');
		if (match(clean, /^rules-prepend:\s*$/)) {
			inPrepend = true;
			continue;
		}
		if (inPrepend) {
			if (match(clean, /^\s*-\s+(.+)$/)) {
				const m = match(clean, /^\s*-\s+(.+)$/);
				push(prependRules, trim(m[1]));
			} else if (match(clean, /^[a-zA-Z0-9_-]+:/)) {
				inPrepend = false;
			}
		}
	}
}

// Strip replaced top-level YAML blocks while preserving every other section verbatim
const lines = split(replace(raw, /\r\n/g, '\n'), '\n');
const kept = [];
let skipping = false;
let insertedRules = false;

for (let i = 0; i < length(lines); i++) {
	const line = lines[i];
	// Detect top-level key (starts at column 0, not comment, not list item, not empty)
	const km = match(line, /^([A-Za-z0-9_-]+)\s*:/);
	if (km) {
		const k = km[1];
		if (replaceKeys[k]) {
			skipping = true;
			continue;
		}
		skipping = false;
		push(kept, line);
		if (k == 'rules' && length(prependRules) > 0 && !insertedRules) {
			for (let r in prependRules) {
				push(kept, `  - ${r}`);
			}
			insertedRules = true;
		}
		continue;
	}
	if (skipping) {
		// Still inside a skipped block if indented, empty, or YAML list under key
		if (line == '' || match(line, /^[\s#-]/) || match(line, /^\s*$/)) {
			continue;
		}
		skipping = false;
	}
	push(kept, line);
}

// Build OpenWrt runtime override header
const hdr = [];
push(hdr, '# Auto-generated by OpenWrt Concord ucode mixin');
push(hdr, `mixed-port: ${mixed_port}`);
push(hdr, `redir-port: ${use_redirect ? redir_port : 0}`);
push(hdr, `tproxy-port: ${use_tproxy ? tproxy_port : 0}`);
push(hdr, `allow-lan: ${allow_lan ? 'true' : 'false'}`);
push(hdr, `bind-address: ${allow_lan ? '"*"' : '"127.0.0.1"'}`);
push(hdr, `mode: ${mode}`);
push(hdr, `log-level: ${log_level}`);
push(hdr, `ipv6: ${ipv6 ? 'true' : 'false'}`);
push(hdr, `external-controller: ${yaml_quote(api_listen)}`);
if (length(api_secret) > 0) {
	push(hdr, `secret: ${yaml_quote(api_secret)}`);
}
if (!core_only && proxy_enabled && routing_mark > 0) {
	push(hdr, `routing-mark: ${routing_mark}`);
}

if (use_tun) {
	push(hdr, 'tun:');
	push(hdr, '  enable: true');
	push(hdr, `  device: ${yaml_quote(tun_device)}`);
	push(hdr, `  mtu: ${tun_mtu}`);
	push(hdr, '  auto-route: false');
	push(hdr, '  auto-redirect: false');
	push(hdr, '  auto-detect-interface: false');
	push(hdr, '  dns-hijack:');
	push(hdr, '    - any:53');
} else {
	push(hdr, 'tun:');
	push(hdr, '  enable: false');
}

if (overwrite_dns) {
	push(hdr, 'dns:');
	push(hdr, '  enable: true');
	push(hdr, `  ipv6: ${ipv6 ? 'true' : 'false'}`);
	push(hdr, `  listen: "0.0.0.0:${dns_port}"`);
	push(hdr, `  enhanced-mode: ${dns_mode}`);
	if (dns_mode == 'fake-ip') {
		push(hdr, `  fake-ip-range: ${yaml_quote(fake_ip_range)}`);
		if (ipv6 && length(fake_ip6_range) > 0) {
			push(hdr, `  fake-ip-range6: ${yaml_quote(fake_ip6_range)}`);
		}
		if (length(fake_ip_filter) > 0) {
			push(hdr, '  fake-ip-filter:');
			for (let f in fake_ip_filter) {
				push(hdr, `    - ${yaml_quote(f)}`);
			}
		}
	}
	if (length(dns_default) > 0) {
		push(hdr, '  default-nameserver:');
		for (let d in dns_default) {
			push(hdr, `    - ${yaml_quote(d)}`);
		}
	}
	if (length(dns_nameserver) > 0) {
		push(hdr, '  nameserver:');
		for (let n in dns_nameserver) {
			push(hdr, `    - ${yaml_quote(n)}`);
		}
	}
	if (length(dns_fallback) > 0) {
		push(hdr, '  fallback:');
		for (let fb in dns_fallback) {
			push(hdr, `    - ${yaml_quote(fb)}`);
		}
	}
}

if (mitm_enable) {
	push(hdr, 'mitm:');
	push(hdr, '  enable: true');
	push(hdr, '  limits:');
	push(hdr, '    script-concurrency: 2');
	push(hdr, '    max-body-size: 2097152');
	push(hdr, '    body-buffer: 8388608');
	push(hdr, `    script-memory: ${mitm_script_memory_mb * 1048576}`);
	push(hdr, '    capture-entries: 200');
	push(hdr, '    capture-bytes: 4194304');
}

const finalYaml = join('\n', hdr) + '\n\n' + join('\n', kept) + '\n';
if (!writefile(dstPath, finalYaml)) {
	warn(`Failed to write runtime profile: ${dstPath}\n`);
	exit(1);
}
