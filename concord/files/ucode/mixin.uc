#!/usr/bin/ucode
// Zero-yq pure ucode YAML runtime synthesizer for Concord
// Preserves proxies, proxy-groups, providers, rules and comments intact while
// injecting OpenWrt UCI runtime overrides, visual shunt rules, and DNS split policy.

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
const dns_cn_policy = uci_bool(uci.get('concord', 'mixin', 'dns_cn_policy'), true);
const custom_mixin = uci_bool(uci.get('concord', 'mixin', 'custom_mixin'), false);
const fake_ip_range = uci.get('concord', 'mixin', 'fake_ip_range') || '198.18.0.1/16';
const fake_ip6_range = uci.get('concord', 'mixin', 'fake_ip6_range') || 'fc00::/18';
const dns_default = uci_array(uci.get('concord', 'mixin', 'dns_default'));
const dns_nameserver = uci_array(uci.get('concord', 'mixin', 'dns_nameserver'));
const dns_fallback = uci_array(uci.get('concord', 'mixin', 'dns_fallback'));
const fake_ip_filter = uci_array(uci.get('concord', 'mixin', 'fake_ip_filter'));

// Shunt visual rules configuration
const shunt_enabled = uci_bool(uci.get('concord', 'shunt', 'enabled'), true);
const shunt_apply_mode = uci.get('concord', 'shunt', 'apply_mode') || 'prepend';
const route_ads = uci.get('concord', 'shunt', 'route_ads') || 'FOLLOW';
const route_aigc = uci.get('concord', 'shunt', 'route_aigc') || 'FOLLOW';
const route_streaming = uci.get('concord', 'shunt', 'route_streaming') || 'FOLLOW';
const route_google = uci.get('concord', 'shunt', 'route_google') || 'FOLLOW';
const route_telegram = uci.get('concord', 'shunt', 'route_telegram') || 'FOLLOW';
const route_cn = uci.get('concord', 'shunt', 'route_cn') || 'FOLLOW';
const route_default = uci.get('concord', 'shunt', 'route_default') || 'FOLLOW';
const direct_domains = uci_array(uci.get('concord', 'shunt', 'direct_domains'));
const direct_ips = uci_array(uci.get('concord', 'shunt', 'direct_ips'));
const proxy_domains = uci_array(uci.get('concord', 'shunt', 'proxy_domains'));
const custom_rules = uci_array(uci.get('concord', 'shunt', 'custom_rule'));

const use_redirect = !core_only && proxy_enabled && tcp_mode == 'redirect';
const use_tproxy = !core_only && proxy_enabled && (tcp_mode == 'tproxy' || udp_mode == 'tproxy');
const use_tun = !core_only && proxy_enabled && (tcp_mode == 'tun' || udp_mode == 'tun');

// Extract proxy-groups defined in the source YAML so we never emit a rule targeting a non-existent group
const lines = split(replace(raw, /\r\n/g, '\n'), '\n');
const validTargets = { 'DIRECT': true, 'REJECT': true, 'PASS': true };
let firstGroup = '';
let inGroups = false;
for (let i = 0; i < length(lines); i++) {
	const ln = lines[i];
	if (match(ln, /^proxy-groups[ \t]*:/)) {
		inGroups = true;
		continue;
	}
	if (inGroups) {
		if (match(ln, /^[A-Za-z0-9_-]+[ \t]*:/)) {
			inGroups = false;
			continue;
		}
		const gm = match(ln, /^[ \t]*-[ \t]*name[ \t]*:[ \t]*(.+)$/)
			|| match(ln, /^[ \t]+name[ \t]*:[ \t]*(.+)$/)
			|| match(ln, /^[ \t]*-[ \t]*\{[^}]*name[ \t]*:[ \t]*([^,}]+)/);
		if (gm) {
			let gname = trim(gm[1]);
			gname = replace(gname, /^['"]|['"]$/g, '');
			if (length(gname) > 0) {
				validTargets[gname] = true;
				if (firstGroup == '') firstGroup = gname;
			}
		}
	}
}

function resolveTarget(t) {
	if (!t || t == 'FOLLOW' || t == 'OFF') return null;
	if (validTargets[t]) return t;
	return firstGroup != '' ? firstGroup : 'DIRECT';
}

// Build shunt rules list
const generatedPrepend = [];
const generatedTail = [];

if (shunt_enabled) {
	// 1. User direct domain whitelist (highest priority)
	for (let d in direct_domains) {
		const cd = trim(d);
		if (length(cd) == 0) continue;
		if (index(cd, ',') >= 0) {
			push(generatedPrepend, cd);
		} else {
			push(generatedPrepend, `DOMAIN-SUFFIX,${cd},DIRECT`);
		}
	}

	// 2. User direct IP/CIDR whitelist
	for (let ip in direct_ips) {
		const cip = trim(ip);
		if (length(cip) == 0) continue;
		const isV6 = index(cip, ':') >= 0;
		const hasMask = index(cip, '/') >= 0;
		const cidr = hasMask ? cip : (isV6 ? `${cip}/128` : `${cip}/32`);
		push(generatedPrepend, `${isV6 ? 'IP-CIDR6' : 'IP-CIDR'},${cidr},DIRECT,no-resolve`);
	}

	// 3. User custom rules (format: TYPE,VALUE,TARGET)
	for (let cr in custom_rules) {
		const c = trim(cr);
		if (length(c) == 0) continue;
		const parts = split(c, ',');
		if (length(parts) >= 3) {
			const tgt = resolveTarget(trim(parts[2]));
			if (tgt) {
				parts[2] = tgt;
				push(generatedPrepend, join(',', parts));
			}
		}
	}

	// 4. User forced proxy domains
	const proxyTarget = resolveTarget(route_default) || (firstGroup != '' ? firstGroup : 'DIRECT');
	for (let pd in proxy_domains) {
		const cpd = trim(pd);
		if (length(cpd) == 0) continue;
		push(generatedPrepend, `DOMAIN-SUFFIX,${cpd},${proxyTarget}`);
	}

	// 5. Scene presets
	const tAds = resolveTarget(route_ads);
	if (tAds) {
		push(generatedPrepend, `GEOSITE,category-ads-all,${tAds}`);
	}

	const tAigc = resolveTarget(route_aigc);
	if (tAigc) {
		push(generatedPrepend, `GEOSITE,openai,${tAigc}`);
		push(generatedPrepend, `GEOSITE,anthropic,${tAigc}`);
		push(generatedPrepend, `GEOSITE,google-gemini,${tAigc}`);
		push(generatedPrepend, `DOMAIN-SUFFIX,chatgpt.com,${tAigc}`);
		push(generatedPrepend, `DOMAIN-SUFFIX,claude.ai,${tAigc}`);
		push(generatedPrepend, `DOMAIN-SUFFIX,perplexity.ai,${tAigc}`);
	}

	const tStream = resolveTarget(route_streaming);
	if (tStream) {
		push(generatedPrepend, `GEOSITE,youtube,${tStream}`);
		push(generatedPrepend, `GEOSITE,netflix,${tStream}`);
		push(generatedPrepend, `GEOSITE,disney,${tStream}`);
		push(generatedPrepend, `GEOSITE,tiktok,${tStream}`);
	}

	const tGoogle = resolveTarget(route_google);
	if (tGoogle) {
		push(generatedPrepend, `GEOSITE,google,${tGoogle}`);
		push(generatedPrepend, `DOMAIN-SUFFIX,googleapis.com,${tGoogle}`);
		push(generatedPrepend, `DOMAIN-SUFFIX,gstatic.com,${tGoogle}`);
	}

	const tTg = resolveTarget(route_telegram);
	if (tTg) {
		push(generatedPrepend, `GEOSITE,telegram,${tTg}`);
		push(generatedPrepend, `GEOIP,telegram,${tTg},no-resolve`);
	}

	const tCn = resolveTarget(route_cn);
	if (tCn) {
		if (shunt_apply_mode == 'override') {
			push(generatedTail, `GEOSITE,cn,${tCn}`);
			push(generatedTail, `GEOIP,private,${tCn},no-resolve`);
			push(generatedTail, `GEOIP,CN,${tCn},no-resolve`);
		} else {
			push(generatedPrepend, `GEOIP,private,${tCn},no-resolve`);
			push(generatedPrepend, `GEOSITE,cn,${tCn}`);
			push(generatedPrepend, `GEOIP,CN,${tCn},no-resolve`);
		}
	}

	if (shunt_apply_mode == 'override') {
		const tDef = resolveTarget(route_default) || (firstGroup != '' ? firstGroup : 'DIRECT');
		push(generatedTail, `MATCH,${tDef}`);
	}
}

// Parse optional custom_mixin rules-prepend from /etc/concord/mixin.yaml
const mixinPrepend = [];
if (custom_mixin && access('/etc/concord/mixin.yaml', 'r')) {
	const mraw = readfile('/etc/concord/mixin.yaml') || '';
	let inPrepend = false;
	for (let line in split(mraw, '\n')) {
		const clean = replace(line, /\r$/, '');
		if (match(clean, /^rules-prepend:[ \t]*$/)) {
			inPrepend = true;
			continue;
		}
		if (inPrepend) {
			const m = match(clean, /^[ \t]*-[ \t]+(.+)$/);
			if (m) {
				push(mixinPrepend, trim(m[1]));
			} else if (match(clean, /^[a-zA-Z0-9_-]+:/)) {
				inPrepend = false;
			}
		}
	}
}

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

const overrideAllRules = shunt_enabled && shunt_apply_mode == 'override';
if (overrideAllRules) {
	replaceKeys['rules'] = true;
}

const kept = [];
let skipping = false;
let insertedRules = false;

for (let i = 0; i < length(lines); i++) {
	const line = lines[i];
	const km = match(line, /^([A-Za-z0-9_-]+)[ \t]*:/);
	if (km) {
		const k = km[1];
		if (replaceKeys[k]) {
			skipping = true;
			continue;
		}
		skipping = false;
		push(kept, line);
		if (k == 'rules' && !overrideAllRules && !insertedRules) {
			// Detect existing sequence indentation under rules: (e.g. 0 spaces from PyYAML vs 2 spaces)
			let ruleIndent = '  ';
			for (let j = i + 1; j < length(lines); j++) {
				const nl = lines[j];
				if (nl == '' || match(nl, /^[ \t]*#/) || match(nl, /^[ \t]*$/)) continue;
				const im = match(nl, /^([ \t]*)-/);
				if (im) ruleIndent = im[1];
				break;
			}
			for (let r in mixinPrepend) push(kept, `${ruleIndent}- ${r}`);
			for (let r in generatedPrepend) push(kept, `${ruleIndent}- ${r}`);
			insertedRules = true;
		}
		continue;
	}
	if (skipping) {
		if (line == '' || match(line, /^[ \t#-]/) || match(line, /^[ \t]*$/)) {
			continue;
		}
		skipping = false;
	}
	push(kept, line);
}

// If overrideAllRules or source lacked a rules: block, emit complete rules block
if (overrideAllRules || (!insertedRules && (length(mixinPrepend) > 0 || length(generatedPrepend) > 0))) {
	push(kept, '');
	push(kept, 'rules:');
	for (let r in mixinPrepend) push(kept, `  - ${r}`);
	for (let r in generatedPrepend) push(kept, `  - ${r}`);
	for (let r in generatedTail) push(kept, `  - ${r}`);
	if (!overrideAllRules) {
		const fallbackDef = firstGroup != '' ? firstGroup : 'DIRECT';
		push(kept, `  - MATCH,${fallbackDef}`);
	}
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
	if (dns_cn_policy && length(dns_nameserver) > 0) {
		push(hdr, '  nameserver-policy:');
		push(hdr, '    "geosite:cn,private":');
		for (let n in dns_nameserver) {
			push(hdr, `      - ${yaml_quote(n)}`);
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
