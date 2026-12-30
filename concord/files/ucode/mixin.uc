#!/usr/bin/ucode
// Zero-yq pure ucode YAML runtime synthesizer for Concord
// Preserves proxies, proxy-groups, providers, rules and comments intact while
// injecting OpenWrt UCI runtime overrides, visual shunt rules, and DNS split policy.

'use strict';

import { readfile, writefile, access } from 'fs';
import { cursor } from 'uci';
import { uci_bool, uci_int, uci_array, yaml_quote } from '/etc/concord/ucode/include.uc';
import { build_pool_yaml_sections, translate_single_profile_tsubasa } from '/etc/concord/ucode/pool.uc';
import { collect_tsubasa_bypass, write_sub_tunnels_manifest } from '/etc/concord/ucode/tsubasa_render.uc';

const srcPath = ARGV[0];
const dstPath = ARGV[1];

if (!srcPath || !dstPath) {
	warn("Usage: mixin.uc <src.yaml|--pool> <dst.yaml>\n");
	exit(1);
}

const isPoolMode = (srcPath == '--pool');
const raw = isPoolMode ? '' : readfile(srcPath);
if (!isPoolMode && raw == null) {
	warn(`Cannot read profile: ${srcPath}\n`);
	exit(1);
}

const uci = cursor();
uci.load('concord');

const core_only = uci_bool(uci.get('concord', 'config', 'core_only'), false);
const mixin_enabled = uci_bool(uci.get('concord', 'mixin', 'enabled'), true);

if (!isPoolMode && !mixin_enabled) {
	const tr = translate_single_profile_tsubasa(raw, uci);
	write_sub_tunnels_manifest(tr.sub_tunnels);
	writefile(dstPath, tr.raw);
	exit(0);
}

const log_level = uci.get('concord', 'core', 'log_level') || 'warning';
const mode = uci.get('concord', 'core', 'mode') || 'rule';
const ipv6 = uci_bool(uci.get('concord', 'core', 'ipv6'), true);
const allow_lan = uci_bool(uci.get('concord', 'core', 'allow_lan'), true);
const tcp_concurrent = uci_bool(uci.get('concord', 'core', 'tcp_concurrent'), true);
const unified_delay = uci_bool(uci.get('concord', 'core', 'unified_delay'), true);
const mixed_port = uci_int(uci.get('concord', 'core', 'mixed_port'), 7890);
const redir_port = uci_int(uci.get('concord', 'core', 'redir_port'), 7892);
const tproxy_port = uci_int(uci.get('concord', 'core', 'tproxy_port'), 7893);
const dns_port = uci_int(uci.get('concord', 'core', 'dns_port'), 1053);
const dns_mode = uci.get('concord', 'core', 'dns_mode') || 'fake-ip';
const api_listen_raw = uci.get('concord', 'core', 'api_listen') || '127.0.0.1:9090';
const api_lan_access = uci_bool(uci.get('concord', 'core', 'api_lan_access'), false);
const api_listen = api_lan_access ? replace(api_listen_raw, /^127\.0\.0\.1:/, '0.0.0.0:') : api_listen_raw;
const api_secret = uci.get('concord', 'core', 'api_secret') || '';
const routing_mark = uci_int(uci.get('concord', 'core', 'routing_mark'), 354);
const tun_device = uci.get('concord', 'core', 'tun_device') || 'concord0';
const tun_mtu = uci_int(uci.get('concord', 'core', 'tun_mtu'), 1500);
const mitm_enable = uci_bool(uci.get('concord', 'core', 'mitm_enable'), false);
const mitm_script_memory_mb = uci_int(uci.get('concord', 'core', 'mitm_script_memory_mb'), 32);

const proxy_enabled = uci_bool(uci.get('concord', 'proxy', 'enabled'), true);
const tcp_mode = uci.get('concord', 'proxy', 'tcp_mode') || 'redirect';
const udp_mode = uci.get('concord', 'proxy', 'udp_mode') || 'tproxy';
const bypass_china_ip = uci_bool(uci.get('concord', 'proxy', 'bypass_china_ip'), false);
const bypass_china_ip6 = uci_bool(uci.get('concord', 'proxy', 'bypass_china_ip6'), false);

const overwrite_dns = uci_bool(uci.get('concord', 'mixin', 'overwrite_dns'), true);
const dns_cn_policy = uci_bool(uci.get('concord', 'mixin', 'dns_cn_policy'), true);
const dns_fallback_filter = uci_bool(uci.get('concord', 'mixin', 'dns_fallback_filter'), true);
const sniffer_enable = uci_bool(uci.get('concord', 'mixin', 'sniffer_enable'), true);
const store_selected = uci_bool(uci.get('concord', 'mixin', 'store_selected'), true);
const store_fake_ip = uci_bool(uci.get('concord', 'mixin', 'store_fake_ip'), true);
const custom_mixin = uci_bool(uci.get('concord', 'mixin', 'custom_mixin'), false);
const fake_ip_range = uci.get('concord', 'mixin', 'fake_ip_range') || '198.18.0.1/16';
const fake_ip6_range = uci.get('concord', 'mixin', 'fake_ip6_range') || 'fc00::/18';
const dns_default = uci_array(uci.get('concord', 'mixin', 'dns_default'));
const dns_proxy_server = uci_array(uci.get('concord', 'mixin', 'dns_proxy_server'));
const dns_nameserver = uci_array(uci.get('concord', 'mixin', 'dns_nameserver'));
const dns_fallback = uci_array(uci.get('concord', 'mixin', 'dns_fallback'));
const fake_ip_filter = uci_array(uci.get('concord', 'mixin', 'fake_ip_filter'));

// Shunt visual rules configuration
const shunt_enabled = uci_bool(uci.get('concord', 'shunt', 'enabled'), true);
const shunt_apply_mode = uci.get('concord', 'shunt', 'apply_mode') || 'prepend';
const route_ads = uci.get('concord', 'shunt', 'route_ads') || 'REJECT';
const route_aigc = uci.get('concord', 'shunt', 'route_aigc') || 'FOLLOW';
const route_streaming = uci.get('concord', 'shunt', 'route_streaming') || 'FOLLOW';
const route_google = uci.get('concord', 'shunt', 'route_google') || 'FOLLOW';
const route_telegram = uci.get('concord', 'shunt', 'route_telegram') || 'FOLLOW';
const route_cn = uci.get('concord', 'shunt', 'route_cn') || 'DIRECT';
const route_default = uci.get('concord', 'shunt', 'route_default') || 'FOLLOW';
const direct_domains = uci_array(uci.get('concord', 'shunt', 'direct_domains'));
const direct_ips = uci_array(uci.get('concord', 'shunt', 'direct_ips'));
const proxy_domains = uci_array(uci.get('concord', 'shunt', 'proxy_domains'));
const custom_rules = uci_array(uci.get('concord', 'shunt', 'custom_rule'));
// Optional node-name exclusion keywords (case-insensitive substring match).
// Applied to the profile's top-level proxies and every proxy-group member list.
const exclude_nodes = uci_array(uci.get('concord', 'shunt', 'exclude_nodes'));

const use_redirect = !core_only && proxy_enabled && tcp_mode == 'redirect';
const use_tproxy = !core_only && proxy_enabled && (tcp_mode == 'tproxy' || udp_mode == 'tproxy');
const use_tun = !core_only && proxy_enabled && (tcp_mode == 'tun' || udp_mode == 'tun');

// Extract proxy-groups defined in the source YAML (or custom pool groups in --pool mode)
// so we never emit a rule targeting a non-existent group. Also translate any embedded
// `type: tsubasa` / `type: yamabiko` / `tsubasa://` subscription nodes to local socks5.
const poolResult = isPoolMode ? build_pool_yaml_sections(uci) : null;
const singleResult = isPoolMode ? null : translate_single_profile_tsubasa(raw, uci);
const activeSubTunnels = isPoolMode ? (poolResult ? poolResult.sub_tunnels : []) : (singleResult ? singleResult.sub_tunnels : []);
write_sub_tunnels_manifest(activeSubTunnels);

const tsubasaBypass = collect_tsubasa_bypass(uci, activeSubTunnels);
for (let td in (tsubasaBypass.domains || [])) {
	if (index(direct_domains, td) < 0) push(direct_domains, td);
}
for (let ti4 in (tsubasaBypass.ips4 || [])) {
	if (index(direct_ips, ti4) < 0) push(direct_ips, ti4);
}
for (let ti6 in (tsubasaBypass.ips6 || [])) {
	if (index(direct_ips, ti6) < 0) push(direct_ips, ti6);
}

const lines = isPoolMode ? [] : split(replace(singleResult ? singleResult.raw : raw, /\r\n/g, '\n'), '\n');
const validTargets = { 'DIRECT': true, 'REJECT': true, 'PASS': true };
let firstGroup = '';
if (isPoolMode && poolResult) {
	for (let gi = 0; gi < length(poolResult.group_names); gi++) {
		validTargets[poolResult.group_names[gi]] = true;
	}
	firstGroup = poolResult.first_group || '';
}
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

const seenGeneratedRules = {};
const emittedRuleLines = {};

function trimRule(s) {
	return trim('' + (s ?? ''));
}

function stripRuleControl(s) {
	const str = '' + (s ?? '');
	let out = '';
	for (let i = 0; i < length(str); i++) {
		const ch = substr(str, i, 1);
		const o = ord(ch);
		if (o == 9) out += ' ';
		else if (o >= 0x20 && o != 0x7f) out += ch;
	}
	return out;
}

function stripRuleQuotes(s) {
	let t = trim(s);
	if (length(t) >= 2 && ((substr(t, 0, 1) == '"' && substr(t, -1) == '"') || (substr(t, 0, 1) == "'" && substr(t, -1) == "'")))
		t = substr(t, 1, length(t) - 2);
	return t;
}

function parseInlineRuleList(text) {
	let t = trim(text ?? '');
	if (t == '' || t == '~' || match(t, /^null$/i)) return [];
	let bracketed = false;
	if (substr(t, 0, 1) == '[' && substr(t, -1) == ']') {
		bracketed = true;
		t = trim(substr(t, 1, length(t) - 2));
	}
	if (t == '') return [];
	if (!bracketed) {
		const one = stripRuleQuotes(t);
		return length(one) > 0 ? [ one ] : [];
	}
	const parts = [];
	let cur = '', quote = '';
	for (let i = 0; i < length(t); i++) {
		const ch = substr(t, i, 1);
		if (quote != '') {
			cur += ch;
			if (ch == quote) quote = '';
			continue;
		}
		if (ch == '"' || ch == "'") { quote = ch; cur += ch; continue; }
		if (ch == ',') { if (length(trim(cur)) > 0) push(parts, trim(cur)); cur = ''; continue; }
		cur += ch;
	}
	if (length(trim(cur)) > 0) push(parts, trim(cur));
	// An unquoted flow sequence like [MATCH,DIRECT] is a single Clash rule string,
	// not two separate list entries.
	if (index(t, '"') < 0 && index(t, "'") < 0 && length(parts) > 1)
		return [ stripRuleControl(t) ];
	const out = [];
	for (let p in parts) {
		const v = stripRuleQuotes(p);
		if (length(v) > 0) push(out, v);
	}
	return out;
}

function addGeneratedRule(list, rule) {
	const r = trimRule(stripRuleControl(rule));
	const k = lc(r);
	if (length(r) == 0 || seenGeneratedRules[k]) return;
	seenGeneratedRules[k] = true;
	push(list, r);
}

function addFakeIpFilterEntry(list, seen, value) {
	const v = trim('' + (value ?? ''));
	if (length(v) == 0) return;
	const k = lc(v);
	if (seen[k]) return;
	seen[k] = true;
	push(list, v);
}

function emitRuleLines(dest, rules, indent) {
	for (let r in rules) {
		const v = trimRule(stripRuleControl(r));
		const k = lc(v);
		if (length(v) == 0) continue;
		if (emittedRuleLines[k]) continue;
		emittedRuleLines[k] = true;
		push(dest, `${indent}- ${v}`);
	}
}

function resolveTarget(t) {
	if (!t || t == 'FOLLOW' || t == 'OFF') return null;
	if (validTargets[t]) return t;
	warn(`[concord] warning: policy group "${t}" not found in proxy-groups; rule skipped\n`);
	return null;
}

// ---------------------------------------------------------------------------
// Node exclusion helpers (concord.shunt.exclude_nodes)
//
// The runtime profile is synthesized without a YAML library, so these helpers
// work on the small YAML subset Clash/Mihomo profiles use:
//   * block sequences (`- name: ...`, `- type: ...` with `name:` on a later
//     line, and indentless sequences directly below a mapping key)
//   * flow sequences / maps (`proxies: [a, b]`, `- {name: ..., ...}`)
// Retained entries are emitted byte-for-byte; only excluded entries disappear.
// ---------------------------------------------------------------------------
const excludePatterns = [];
for (let i = 0; i < length(exclude_nodes); i++) {
	const kw = lc(trim('' + (exclude_nodes[i] ?? '')));
	if (length(kw) > 0) push(excludePatterns, kw);
}
const excludeActive = length(excludePatterns) > 0;

function matchesExclude(name) {
	if (!excludeActive) return false;
	const n = lc('' + (name ?? ''));
	for (let i = 0; i < length(excludePatterns); i++) {
		if (index(n, excludePatterns[i]) >= 0) return true;
	}
	return false;
}

// Built-in policies and policy groups are references, never nodes to exclude.
function isProtectedTarget(name) {
	return validTargets[name] === true || name == 'REJECT-DROP' || name == 'COMPATIBLE' || name == 'GLOBAL';
}

function spaces(n) {
	let out = '';
	for (let i = 0; i < n; i++) out += ' ';
	return out;
}

function leadingIndent(line) {
	let n = 0;
	while (n < length(line)) {
		const ch = substr(line, n, 1);
		if (ch != ' ' && ch != '\t') break;
		n++;
	}
	return n;
}

function isBlankOrComment(line) {
	const t = trim(line ?? '');
	return t == '' || substr(t, 0, 1) == '#';
}

// Remove a trailing YAML comment while respecting quoted scalars.
function stripYamlComment(s) {
	const str = '' + (s ?? '');
	let quote = '';
	let out = '';
	for (let i = 0; i < length(str); i++) {
		const ch = substr(str, i, 1);
		if (quote != '') {
			out += ch;
			if (quote == "'") {
				if (ch == "'") {
					if (substr(str, i + 1, 1) == "'") {
						out += "'";
						i++;
					} else {
						quote = '';
					}
				}
			} else if (ch == '\\') {
				if (i + 1 < length(str)) {
					out += substr(str, i + 1, 1);
					i++;
				}
			} else if (ch == '"') {
				quote = '';
			}
			continue;
		}
		if (ch == "'" || ch == '"') {
			quote = ch;
			out += ch;
			continue;
		}
		if (ch == '#' && (i == 0 || substr(str, i - 1, 1) == ' ' || substr(str, i - 1, 1) == '\t')) break;
		out += ch;
	}
	return out;
}

function hexNibble(ch) {
	if (ch >= '0' && ch <= '9') return ord(ch) - ord('0');
	if (ch >= 'a' && ch <= 'f') return ord(ch) - ord('a') + 10;
	if (ch >= 'A' && ch <= 'F') return ord(ch) - ord('A') + 10;
	return -1;
}

function hexValue(str, start, digits) {
	if (start + digits > length(str)) return -1;
	let v = 0;
	for (let i = 0; i < digits; i++) {
		const n = hexNibble(substr(str, start + i, 1));
		if (n < 0) return -1;
		v = v * 16 + n;
	}
	return v;
}

// Decode a single YAML scalar (plain, single-quoted or double-quoted).
function decodeYamlScalar(raw) {
	let s = trim(stripYamlComment('' + (raw ?? '')));
	if (length(s) == 0) return '';
	const q = substr(s, 0, 1);
	if (q == "'") {
		let out = '';
		for (let i = 1; i < length(s); i++) {
			const ch = substr(s, i, 1);
			if (ch == "'") {
				if (substr(s, i + 1, 1) == "'") {
					out += "'";
					i++;
					continue;
				}
				break;
			}
			out += ch;
		}
		return out;
	}
	if (q == '"') {
		let out = '';
		for (let i = 1; i < length(s); i++) {
			const ch = substr(s, i, 1);
			if (ch == '"') break;
			if (ch != '\\' || i + 1 >= length(s)) {
				out += ch;
				continue;
			}
			const e = substr(s, i + 1, 1);
			i++;
			if (e == 'n') out += '\n';
			else if (e == 'r') out += '\r';
			else if (e == 't') out += '\t';
			else if (e == 'b') out += '\b';
			else if (e == 'f') out += '\f';
			else if (e == '0') out += chr(0);
			else if (e == 'x') {
				const v = hexValue(s, i + 1, 2);
				if (v >= 0) {
					out += chr(v);
					i += 2;
				} else {
					out += 'x';
				}
			} else if (e == 'u') {
				let v = hexValue(s, i + 1, 4);
				if (v >= 0) {
					i += 4;
					// Combine UTF-16 surrogate pairs when present.
					if (v >= 0xD800 && v <= 0xDBFF && substr(s, i + 1, 2) == '\\u') {
						const lo = hexValue(s, i + 3, 4);
						if (lo >= 0xDC00 && lo <= 0xDFFF) {
							v = 0x10000 + ((v - 0xD800) << 10) + (lo - 0xDC00);
							i += 6;
						}
					}
					out += chr(v);
				} else {
					out += 'u';
				}
			} else {
				// Covers \" \\ \/ and unknown escapes (drop the backslash).
				out += e;
			}
		}
		return out;
	}
	return s;
}

// Split flow-style text on top-level separators, ignoring separators inside
// quotes or nested [] / {} / ().
function splitFlowTopLevel(text, sep) {
	const out = [];
	let cur = '';
	let quote = '';
	let depth = 0;
	for (let i = 0; i < length(text); i++) {
		const ch = substr(text, i, 1);
		if (quote != '') {
			cur += ch;
			if (quote == "'") {
				if (ch == "'") {
					if (substr(text, i + 1, 1) == "'") {
						cur += "'";
						i++;
					} else {
						quote = '';
					}
				}
			} else if (ch == '\\') {
				if (i + 1 < length(text)) {
					cur += substr(text, i + 1, 1);
					i++;
				}
			} else if (ch == '"') {
				quote = '';
			}
			continue;
		}
		if (ch == "'" || ch == '"') {
			quote = ch;
			cur += ch;
			continue;
		}
		if (ch == '[' || ch == '{' || ch == '(') {
			depth++;
			cur += ch;
			continue;
		}
		if (ch == ']' || ch == '}' || ch == ')') {
			if (depth > 0) depth--;
			cur += ch;
			continue;
		}
		if (ch == sep && depth == 0) {
			if (length(trim(cur)) > 0) push(out, trim(cur));
			cur = '';
			continue;
		}
		cur += ch;
	}
	if (length(trim(cur)) > 0) push(out, trim(cur));
	return out;
}

function flowInner(text, open, close) {
	const t = trim(text);
	if (length(t) >= 2 && substr(t, 0, 1) == open && substr(t, -1) == close)
		return substr(t, 1, length(t) - 2);
	return t;
}

function findFlowColon(text) {
	let quote = '';
	let depth = 0;
	for (let i = 0; i < length(text); i++) {
		const ch = substr(text, i, 1);
		if (quote != '') {
			if (quote == "'") {
				if (ch == "'") {
					if (substr(text, i + 1, 1) == "'") i++;
					else quote = '';
				}
			} else if (ch == '\\') {
				i++;
			} else if (ch == '"') {
				quote = '';
			}
			continue;
		}
		if (ch == "'" || ch == '"') { quote = ch; continue; }
		if (ch == '[' || ch == '{' || ch == '(') { depth++; continue; }
		if (ch == ']' || ch == '}' || ch == ')') { if (depth > 0) depth--; continue; }
		if (ch == ':' && depth == 0) return i;
	}
	return -1;
}

function findMatchingFlowEnd(text, openPos) {
	const open = substr(text, openPos, 1);
	const close = open == '{' ? '}' : ']';
	let quote = '';
	let depth = 0;
	for (let i = openPos; i < length(text); i++) {
		const ch = substr(text, i, 1);
		if (quote != '') {
			if (quote == "'") {
				if (ch == "'") {
					if (substr(text, i + 1, 1) == "'") i++;
					else quote = '';
				}
			} else if (ch == '\\') {
				i++;
			} else if (ch == '"') {
				quote = '';
			}
			continue;
		}
		if (ch == "'" || ch == '"') { quote = ch; continue; }
		if (ch == open) depth++;
		else if (ch == close) {
			depth--;
			if (depth == 0) return i;
		}
	}
	return -1;
}

function flowMapGet(text, wanted) {
	const inner = flowInner(text, '{', '}');
	const pairs = splitFlowTopLevel(inner, ',');
	for (let i = 0; i < length(pairs); i++) {
		const pos = findFlowColon(pairs[i]);
		if (pos < 0) continue;
		const key = decodeYamlScalar(substr(pairs[i], 0, pos));
		if (key == wanted) return decodeYamlScalar(substr(pairs[i], pos + 1));
	}
	return '';
}

// Filter a flow sequence of group member names, e.g. `[a, 'b', DIRECT]`.
// Built-in targets and other policy groups are never treated as nodes.
function filterFlowMemberList(text) {
	const inner = flowInner(trim(stripYamlComment(text)), '[', ']');
	const entries = splitFlowTopLevel(inner, ',');
	const kept = [];
	for (let i = 0; i < length(entries); i++) {
		const name = decodeYamlScalar(entries[i]);
		if (matchesExclude(name) && !isProtectedTarget(name)) continue;
		push(kept, entries[i]);
	}
	if (length(kept) == 0) return '[DIRECT]';
	return '[' + join(', ', kept) + ']';
}

// Rewrite one inline policy-group map (`{name: G, proxies: [...]}`).
function filterFlowGroupMap(text) {
	const inner = flowInner(trim(stripYamlComment(text)), '{', '}');
	const pairs = splitFlowTopLevel(inner, ',');
	const outPairs = [];
	for (let i = 0; i < length(pairs); i++) {
		const pair = trim(pairs[i]);
		const pos = findFlowColon(pair);
		if (pos < 0) {
			push(outPairs, pair);
			continue;
		}
		const keyRaw = trim(substr(pair, 0, pos));
		const key = decodeYamlScalar(keyRaw);
		const valRaw = trim(substr(pair, pos + 1));
		if (key == 'proxies' && substr(valRaw, 0, 1) == '[') {
			push(outPairs, `${keyRaw}: ${filterFlowMemberList(valRaw)}`);
		} else {
			push(outPairs, pair);
		}
	}
	return '{' + join(', ', outPairs) + '}';
}

// Filter top-level inline `proxies: [{name: ..., ...}, ...]`.
function filterInlineProxiesValue(text) {
	const inner = flowInner(trim(stripYamlComment(text)), '[', ']');
	const entries = splitFlowTopLevel(inner, ',');
	const kept = [];
	for (let i = 0; i < length(entries); i++) {
		const entry = trim(entries[i]);
		const name = substr(entry, 0, 1) == '{' ? flowMapGet(entry, 'name') : decodeYamlScalar(entry);
		if (matchesExclude(name)) continue;
		push(kept, entry);
	}
	return '[' + join(', ', kept) + ']';
}

// Filter top-level inline `proxy-groups: [{name: ..., proxies: [...]}, ...]`.
function filterInlineGroupsValue(text) {
	const inner = flowInner(trim(stripYamlComment(text)), '[', ']');
	const entries = splitFlowTopLevel(inner, ',');
	const kept = [];
	for (let i = 0; i < length(entries); i++) {
		const entry = trim(entries[i]);
		push(kept, substr(entry, 0, 1) == '{' ? filterFlowGroupMap(entry) : entry);
	}
	return '[' + join(', ', kept) + ']';
}

// Column where the first mapping key of a block sequence item begins.
function blockItemKeyIndent(itemLines, seqIndent) {
	const first = itemLines[0];
	let p = seqIndent + 1;
	while (p < length(first) && (substr(first, p, 1) == ' ' || substr(first, p, 1) == '\t')) p++;
	if (p < length(first) && substr(first, p, 1) != '#') return p;
	for (let i = 1; i < length(itemLines); i++) {
		if (isBlankOrComment(itemLines[i])) continue;
		return leadingIndent(itemLines[i]);
	}
	return p;
}

// Read the `name:` field of a block-style proxy item, including items whose
// first key is not `name` (`- type: ...` followed by `  name: ...`).
function blockItemName(itemLines, seqIndent) {
	const first = itemLines[0];
	let p = seqIndent + 1;
	while (p < length(first) && (substr(first, p, 1) == ' ' || substr(first, p, 1) == '\t')) p++;
	if (p < length(first) && substr(first, p, 1) == '{') {
		const end = findMatchingFlowEnd(first, p);
		const mapText = end > p ? substr(first, p, end - p + 1) : substr(first, p);
		return flowMapGet(mapText, 'name');
	}
	const keyIndent = blockItemKeyIndent(itemLines, seqIndent);
	for (let i = 0; i < length(itemLines); i++) {
		const ln = itemLines[i];
		if (i > 0 && isBlankOrComment(ln)) continue;
		let text = '';
		if (i == 0) {
			if (p >= length(first)) continue;
			text = substr(first, keyIndent);
		} else {
			if (leadingIndent(ln) != keyIndent) continue;
			text = substr(ln, keyIndent);
		}
		const m = match(text, /^('name'|"name"|name)[ \t]*:(.*)$/);
		if (m) return decodeYamlScalar(m[2]);
	}
	return '';
}

// Filter the `proxies:` member list inside one block-style policy group.
// The group item may be a block map or a single inline `{...}` map.
function filterBlockGroupItem(itemLines, seqIndent) {
	const first = itemLines[0];
	let p = seqIndent + 1;
	while (p < length(first) && (substr(first, p, 1) == ' ' || substr(first, p, 1) == '\t')) p++;

	// Inline map on the dash line: `- {name: G, type: select, proxies: [...]}`
	if (p < length(first) && substr(first, p, 1) == '{') {
		const end = findMatchingFlowEnd(first, p);
		if (end < 0) return itemLines;
		const out = [ substr(first, 0, p) + filterFlowGroupMap(substr(first, p, end - p + 1)) + substr(first, end + 1) ];
		for (let i = 1; i < length(itemLines); i++) push(out, itemLines[i]);
		return out;
	}

	const keyIndent = blockItemKeyIndent(itemLines, seqIndent);
	let pIdx = -1;
	for (let i = 0; i < length(itemLines); i++) {
		const ln = itemLines[i];
		if (i > 0 && isBlankOrComment(ln)) continue;
		let text = '';
		if (i == 0) {
			if (p >= length(first)) continue;
			text = substr(first, keyIndent);
		} else {
			if (leadingIndent(ln) != keyIndent) continue;
			text = substr(ln, keyIndent);
		}
		if (match(text, /^('proxies'|"proxies"|proxies)[ \t]*:/)) {
			pIdx = i;
			break;
		}
	}
	if (pIdx < 0) return itemLines;

	const pLine = itemLines[pIdx];
	const colon = index(pLine, ':');
	if (colon < 0) return itemLines;
	const prefix = substr(pLine, 0, colon + 1);
	const valRaw = substr(pLine, colon + 1);
	const valClean = trim(stripYamlComment(valRaw));

	// Inline flow sequence: `proxies: [a, b]` / `proxies: []`
	if (substr(valClean, 0, 1) == '[') {
		const out = [];
		for (let i = 0; i < pIdx; i++) push(out, itemLines[i]);
		push(out, `${prefix} ${filterFlowMemberList(valRaw)}`);
		for (let i = pIdx + 1; i < length(itemLines); i++) push(out, itemLines[i]);
		return out;
	}

	// Null/empty value is not a block member list: fall back to inline DIRECT.
	if (valClean != '' && valClean != '~' && lc(valClean) != 'null') return itemLines;

	// Block sequence directly below `proxies:` (indentless or indented).
	const regionStart = pIdx + 1;
	let dashIndent = -1;
	for (let j = regionStart; j < length(itemLines); j++) {
		if (isBlankOrComment(itemLines[j])) continue;
		const ind = leadingIndent(itemLines[j]);
		if (substr(itemLines[j], ind, 1) == '-' && ind >= keyIndent) dashIndent = ind;
		break;
	}
	if (dashIndent < 0) {
		const out = [];
		for (let i = 0; i < pIdx; i++) push(out, itemLines[i]);
		push(out, `${prefix} [DIRECT]`);
		for (let i = pIdx + 1; i < length(itemLines); i++) push(out, itemLines[i]);
		return out;
	}

	let regionEnd = length(itemLines);
	for (let j = regionStart; j < length(itemLines); j++) {
		const ln = itemLines[j];
		if (isBlankOrComment(ln)) continue;
		const ind = leadingIndent(ln);
		const ch = substr(ln, ind, 1);
		if (ind == dashIndent && ch == '-') continue;
		if (ind > dashIndent) continue;
		regionEnd = j;
		break;
	}

	const outRegion = [];
	let curEntry = null;
	let curKeep = false;
	let keptCount = 0;
	for (let j = regionStart; j < regionEnd; j++) {
		const ln = itemLines[j];
		const ind = leadingIndent(ln);
		const isEntry = !isBlankOrComment(ln) && ind == dashIndent && substr(ln, ind, 1) == '-'
			&& (ind + 1 >= length(ln) || substr(ln, ind + 1, 1) == ' ' || substr(ln, ind + 1, 1) == '\t');
		if (isEntry) {
			if (curEntry != null && curKeep) {
				for (let k = 0; k < length(curEntry); k++) push(outRegion, curEntry[k]);
				keptCount++;
			}
			const entryName = decodeYamlScalar(substr(ln, ind + 1));
			// A policy group / built-in target is a reference, not a node.
			curKeep = !(matchesExclude(entryName) && !isProtectedTarget(entryName));
			curEntry = [ ln ];
		} else if (curEntry != null) {
			push(curEntry, ln);
		} else {
			push(outRegion, ln);
		}
	}
	if (curEntry != null && curKeep) {
		for (let k = 0; k < length(curEntry); k++) push(outRegion, curEntry[k]);
		keptCount++;
	}

	const out = [];
	for (let i = 0; i < pIdx; i++) push(out, itemLines[i]);
	push(out, pLine);
	if (keptCount == 0) push(out, `${spaces(dashIndent)}- DIRECT`);
	for (let i = 0; i < length(outRegion); i++) push(out, outRegion[i]);
	for (let i = regionEnd; i < length(itemLines); i++) push(out, itemLines[i]);
	return out;
}

// Split a top-level block sequence section into preamble + per-item line arrays.
// Returns null when the value is not a block sequence at all.
function collectBlockSequence(lines, start, end) {
	let seqIndent = -1;
	const preamble = [];
	const items = [];
	let cur = null;
	for (let j = start + 1; j < end; j++) {
		const ln = lines[j];
		const blank = isBlankOrComment(ln);
		const ind = blank ? 0 : leadingIndent(ln);
		if (seqIndent < 0) {
			if (blank) {
				push(preamble, ln);
				continue;
			}
			if (substr(ln, ind, 1) != '-') return null;
			seqIndent = ind;
		}
		const isItem = !blank && ind == seqIndent && substr(ln, ind, 1) == '-'
			&& (ind + 1 >= length(ln) || substr(ln, ind + 1, 1) == ' ' || substr(ln, ind + 1, 1) == '\t');
		if (isItem) {
			cur = [ ln ];
			push(items, cur);
		} else if (cur != null) {
			push(cur, ln);
		} else {
			push(preamble, ln);
		}
	}
	if (seqIndent < 0) return null;
	return { indent: seqIndent, preamble: preamble, items: items };
}

function nextTopLevelKey(lines, start) {
	let end = start + 1;
	while (end < length(lines) && !match(lines[end], /^[A-Za-z0-9_-]+[ \t]*:/)) end++;
	return end;
}

function sliceLines(lines, from, to) {
	const out = [];
	for (let i = from; i < to; i++) push(out, lines[i]);
	return out;
}

// Filter top-level `proxies:` (block or inline) and report excluded node names.
function filterTopLevelProxies(lines, start, km) {
	const line = lines[start];
	const inlineRaw = substr(line, length(km[0]));
	const inlineClean = trim(stripYamlComment(inlineRaw));
	if (inlineClean != '') {
		if (substr(inlineClean, 0, 1) == '[')
			return { next: start + 1, lines: [ 'proxies: ' + filterInlineProxiesValue(inlineRaw) ] };
		return { next: start + 1, lines: [ line ] };
	}

	const end = nextTopLevelKey(lines, start);
	const seq = collectBlockSequence(lines, start, end);
	if (seq == null) return { next: end, lines: sliceLines(lines, start, end) };

	const kept = [];
	let keptItems = 0;
	let removed = 0;
	for (let i = 0; i < length(seq.items); i++) {
		const item = seq.items[i];
		const name = blockItemName(item, seq.indent);
		if (name != '' && matchesExclude(name)) {
			removed++;
			continue;
		}
		keptItems++;
		for (let j = 0; j < length(item); j++) push(kept, item[j]);
	}
	if (removed == 0) return { next: end, lines: sliceLines(lines, start, end) };
	if (keptItems == 0) return { next: end, lines: [ 'proxies: []' ] };

	const out = [ line ];
	for (let i = 0; i < length(seq.preamble); i++) push(out, seq.preamble[i]);
	for (let i = 0; i < length(kept); i++) push(out, kept[i]);
	return { next: end, lines: out };
}

// Filter top-level `proxy-groups:` (block or inline). Group names, order and
// all non-member fields stay intact; only excluded member references vanish.
function filterTopLevelGroups(lines, start, km) {
	const line = lines[start];
	const inlineRaw = substr(line, length(km[0]));
	const inlineClean = trim(stripYamlComment(inlineRaw));
	if (inlineClean != '') {
		if (substr(inlineClean, 0, 1) == '[')
			return { next: start + 1, lines: [ 'proxy-groups: ' + filterInlineGroupsValue(inlineRaw) ] };
		return { next: start + 1, lines: [ line ] };
	}

	const end = nextTopLevelKey(lines, start);
	const seq = collectBlockSequence(lines, start, end);
	if (seq == null) return { next: end, lines: sliceLines(lines, start, end) };

	const out = [ line ];
	for (let i = 0; i < length(seq.preamble); i++) push(out, seq.preamble[i]);
	for (let i = 0; i < length(seq.items); i++) {
		const filtered = filterBlockGroupItem(seq.items[i], seq.indent);
		for (let j = 0; j < length(filtered); j++) push(out, filtered[j]);
	}
	return { next: end, lines: out };
}

// The lightweight scan above predates flow-style groups. Index every supported
// group form with the filtering helpers too, so a keyword that happens to match
// a policy-group name never removes references to that group.
for (let gi = 0; gi < length(lines); gi++) {
	const gm = match(lines[gi], /^proxy-groups[ \t]*:[ \t]*(.*)$/);
	if (!gm) continue;
	const gv = trim(stripYamlComment(gm[1]));
	if (substr(gv, 0, 1) == '[') {
		const entries = splitFlowTopLevel(flowInner(gv, '[', ']'), ',');
		for (let j = 0; j < length(entries); j++) {
			const entry = trim(entries[j]);
			if (substr(entry, 0, 1) != '{') continue;
			const gn = flowMapGet(entry, 'name');
			if (length(gn) > 0) {
				validTargets[gn] = true;
				if (firstGroup == '') firstGroup = gn;
			}
		}
	} else if (gv == '') {
		const gend = nextTopLevelKey(lines, gi);
		const gseq = collectBlockSequence(lines, gi, gend);
		if (gseq == null) continue;
		for (let j = 0; j < length(gseq.items); j++) {
			const gn = blockItemName(gseq.items[j], gseq.indent);
			if (length(gn) > 0) {
				validTargets[gn] = true;
				if (firstGroup == '') firstGroup = gn;
			}
		}
	}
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
			addGeneratedRule(generatedPrepend, cd);
		} else {
			addGeneratedRule(generatedPrepend, `DOMAIN-SUFFIX,${cd},DIRECT`);
		}
	}

	// 2. User direct IP/CIDR whitelist
	for (let ip in direct_ips) {
		const cip = trim(ip);
		if (length(cip) == 0) continue;
		const isV6 = index(cip, ':') >= 0;
		const hasMask = index(cip, '/') >= 0;
		const cidr = hasMask ? cip : (isV6 ? `${cip}/128` : `${cip}/32`);
		addGeneratedRule(generatedPrepend, `${isV6 ? 'IP-CIDR6' : 'IP-CIDR'},${cidr},DIRECT,no-resolve`);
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
				addGeneratedRule(generatedPrepend, join(',', parts));
			}
		}
	}

	// 4. User forced proxy domains
	const proxyTarget = resolveTarget(route_default) || (firstGroup != '' ? firstGroup : 'DIRECT');
	for (let pd in proxy_domains) {
		const cpd = trim(pd);
		if (length(cpd) == 0) continue;
		addGeneratedRule(generatedPrepend, `DOMAIN-SUFFIX,${cpd},${proxyTarget}`);
	}

	// 5. Scene presets
	const tAds = resolveTarget(route_ads);
	if (tAds) {
		addGeneratedRule(generatedPrepend, `GEOSITE,category-ads-all,${tAds}`);
	}

	const tAigc = resolveTarget(route_aigc);
	if (tAigc) {
		addGeneratedRule(generatedPrepend, `GEOSITE,openai,${tAigc}`);
		addGeneratedRule(generatedPrepend, `GEOSITE,anthropic,${tAigc}`);
		addGeneratedRule(generatedPrepend, `GEOSITE,google-gemini,${tAigc}`);
		addGeneratedRule(generatedPrepend, `DOMAIN-SUFFIX,chatgpt.com,${tAigc}`);
		addGeneratedRule(generatedPrepend, `DOMAIN-SUFFIX,claude.ai,${tAigc}`);
		addGeneratedRule(generatedPrepend, `DOMAIN-SUFFIX,perplexity.ai,${tAigc}`);
	}

	const tStream = resolveTarget(route_streaming);
	if (tStream) {
		addGeneratedRule(generatedPrepend, `GEOSITE,youtube,${tStream}`);
		addGeneratedRule(generatedPrepend, `GEOSITE,netflix,${tStream}`);
		addGeneratedRule(generatedPrepend, `GEOSITE,disney,${tStream}`);
		addGeneratedRule(generatedPrepend, `GEOSITE,tiktok,${tStream}`);
	}

	const tGoogle = resolveTarget(route_google);
	if (tGoogle) {
		addGeneratedRule(generatedPrepend, `GEOSITE,google,${tGoogle}`);
		addGeneratedRule(generatedPrepend, `DOMAIN-SUFFIX,googleapis.com,${tGoogle}`);
		addGeneratedRule(generatedPrepend, `DOMAIN-SUFFIX,gstatic.com,${tGoogle}`);
	}

	const tTg = resolveTarget(route_telegram);
	if (tTg) {
		addGeneratedRule(generatedPrepend, `GEOSITE,telegram,${tTg}`);
		addGeneratedRule(generatedPrepend, `GEOIP,telegram,${tTg},no-resolve`);
	}

	const tCn = resolveTarget(route_cn);
	if (tCn) {
		if (isPoolMode || shunt_apply_mode == 'override') {
			addGeneratedRule(generatedTail, `GEOSITE,cn,${tCn}`);
			addGeneratedRule(generatedTail, `GEOIP,private,${tCn},no-resolve`);
			addGeneratedRule(generatedTail, `GEOIP,CN,${tCn},no-resolve`);
		} else {
			addGeneratedRule(generatedPrepend, `GEOIP,private,${tCn},no-resolve`);
			addGeneratedRule(generatedPrepend, `GEOSITE,cn,${tCn}`);
			addGeneratedRule(generatedPrepend, `GEOIP,CN,${tCn},no-resolve`);
		}
	}

	if (isPoolMode || shunt_apply_mode == 'override') {
		const tDef = resolveTarget(route_default) || (firstGroup != '' ? firstGroup : 'DIRECT');
		addGeneratedRule(generatedTail, `MATCH,${tDef}`);
	}
} else if (isPoolMode) {
	const tDef = firstGroup != '' ? firstGroup : 'DIRECT';
	addGeneratedRule(generatedTail, `MATCH,${tDef}`);
}

// Parse optional custom_mixin rules-prepend from /etc/concord/mixin.yaml
// Remap any target missing from validTargets to default fallback group so
// switching between profile/pool modes never breaks concord -t validation.
const mixinPrepend = [];
const mixinFallbackTarget = resolveTarget(route_default) || (firstGroup != '' ? firstGroup : 'DIRECT');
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
				const rawRule = trim(m[1]);
				const parts = split(rawRule, ',');
				if (length(parts) >= 2) {
					const rtype = uc(trim(parts[0]));
					const tIdx = (rtype == 'MATCH') ? 1 : (length(parts) >= 3 ? 2 : -1);
					if (tIdx >= 0) {
						const tgt = trim(parts[tIdx]);
						if (length(tgt) > 0 && !validTargets[tgt] && tgt != 'REJECT-DROP') {
							warn(`[concord] warning: mixin.yaml target "${tgt}" not found; remapped to "${mixinFallbackTarget}"\n`);
							parts[tIdx] = mixinFallbackTarget;
						}
					}
					push(mixinPrepend, join(',', parts));
				} else {
					push(mixinPrepend, rawRule);
				}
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
	'tcp-concurrent': true,
	'unified-delay': true,
	'external-controller': true,
	'secret': true,
	'routing-mark': true,
	'profile': true,
	'sniffer': true,
	'tun': true
};

if (overwrite_dns) {
	replaceKeys['dns'] = true;
}

if (mitm_enable) {
	replaceKeys['mitm'] = true;
}

const overrideAllRules = isPoolMode || (shunt_enabled && shunt_apply_mode == 'override');
if (overrideAllRules) {
	replaceKeys['rules'] = true;
}

const kept = [];
if (isPoolMode && poolResult) {
	for (let pi = 0; pi < length(poolResult.lines); pi++) push(kept, poolResult.lines[pi]);
}
let skipping = false;
let insertedRules = false;
let inSourceRules = false;

for (let i = 0; i < length(lines); i++) {
	const line = lines[i];
	const km = match(line, /^([A-Za-z0-9_-]+)[ \t]*:/);
	if (km) {
		const k = km[1];
		inSourceRules = false;
		if (excludeActive && (k == 'proxies' || k == 'proxy-groups')) {
			skipping = false;
			const filtered = k == 'proxies'
				? filterTopLevelProxies(lines, i, km)
				: filterTopLevelGroups(lines, i, km);
			for (let fi = 0; fi < length(filtered.lines); fi++) push(kept, filtered.lines[fi]);
			i = filtered.next - 1;
			continue;
		}
		if (replaceKeys[k]) {
			skipping = true;
			continue;
		}
		skipping = false;
		if (k == 'rules' && !overrideAllRules && !insertedRules) {
			const inlineRaw = trim(substr(line, length(km[0])));
			let ruleIndent = '  ';
			if (inlineRaw == '') {
				// Detect existing sequence indentation under rules: (e.g. 0 spaces from PyYAML vs 2 spaces)
				for (let j = i + 1; j < length(lines); j++) {
					const nl = lines[j];
					if (nl == '' || match(nl, /^[ \t]*#/) || match(nl, /^[ \t]*$/)) continue;
					const im = match(nl, /^([ \t]*)-/);
					if (im) ruleIndent = im[1];
					break;
				}
				push(kept, line);
			} else {
				// Normalize inline forms (rules: [] / rules: null / rules: [...]) to a block list
				push(kept, 'rules:');
				emitRuleLines(kept, mixinPrepend, ruleIndent);
				emitRuleLines(kept, generatedPrepend, ruleIndent);
				for (let r in parseInlineRuleList(inlineRaw)) {
					const rv = trimRule(stripRuleControl(r));
					const rk = lc(rv);
					if (emittedRuleLines[rk]) continue;
					emittedRuleLines[rk] = true;
					push(kept, `${ruleIndent}- ${rv}`);
				}
			}
			if (inlineRaw == '') {
				// Prepend rules go first; duplicated original rules are removed below.
				emitRuleLines(kept, mixinPrepend, ruleIndent);
				emitRuleLines(kept, generatedPrepend, ruleIndent);
				inSourceRules = true;
			}
			insertedRules = true;
			continue;
		}
		push(kept, line);
		continue;
	}
	if (skipping) {
		if (line == '' || match(line, /^[ \t#-]/) || match(line, /^[ \t]*$/)) {
			continue;
		}
		skipping = false;
	}
	if (inSourceRules) {
		const sr = match(line, /^([ \t]*)-[ \t]+(.+)$/);
		if (sr) {
			const sv = trimRule(stripRuleControl(sr[2]));
			const sk = lc(sv);
			if (emittedRuleLines[sk]) continue;
			emittedRuleLines[sk] = true;
			push(kept, line);
			continue;
		}
		if (trim(line) != '' && !match(line, /^[ \t]*#/)) inSourceRules = false;
	}
	push(kept, line);
}

// If overrideAllRules or source lacked a rules: block, emit complete rules block
if (overrideAllRules || (!insertedRules && (length(mixinPrepend) > 0 || length(generatedPrepend) > 0))) {
	push(kept, '');
	push(kept, 'rules:');
	emitRuleLines(kept, mixinPrepend, '  ');
	emitRuleLines(kept, generatedPrepend, '  ');
	emitRuleLines(kept, generatedTail, '  ');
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
push(hdr, `mode: ${yaml_quote(mode)}`);
push(hdr, `log-level: ${yaml_quote(log_level)}`);
push(hdr, `ipv6: ${ipv6 ? 'true' : 'false'}`);
push(hdr, `tcp-concurrent: ${tcp_concurrent ? 'true' : 'false'}`);
push(hdr, `unified-delay: ${unified_delay ? 'true' : 'false'}`);
push(hdr, `external-controller: ${yaml_quote(api_listen)}`);
if (length(api_secret) > 0) {
	push(hdr, `secret: ${yaml_quote(api_secret)}`);
}
if (!core_only && proxy_enabled && routing_mark > 0) {
	push(hdr, `routing-mark: ${routing_mark}`);
}

push(hdr, 'profile:');
push(hdr, `  store-selected: ${store_selected ? 'true' : 'false'}`);
push(hdr, `  store-fake-ip: ${store_fake_ip ? 'true' : 'false'}`);

if (sniffer_enable) {
	push(hdr, 'sniffer:');
	push(hdr, '  enable: true');
	push(hdr, '  force-dns-mapping: true');
	push(hdr, '  parse-pure-ip: true');
	push(hdr, '  override-destination: true');
	push(hdr, '  sniff:');
	push(hdr, '    HTTP:');
	push(hdr, '      ports: [80, 8080-8880]');
	push(hdr, '      override-destination: true');
	push(hdr, '    TLS:');
	push(hdr, '      ports: [443, 8443]');
	push(hdr, '    QUIC:');
	push(hdr, '      ports: [443, 8443]');
	push(hdr, '  skip-domain:');
	push(hdr, '    - "Mijia Cloud"');
	push(hdr, '    - "+.push.apple.com"');
	push(hdr, '    - "+.ts.net"');
} else {
	push(hdr, 'sniffer:');
	push(hdr, '  enable: false');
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

// In fake-ip mode, domestic destinations that take the DIRECT path must get
// their real IPs.  Otherwise they receive a 198.18.0.0/16 (or fc00::/18) fake IP
// and can never match nftables' @china_ip/@china_ip6 sets (the nft bypass is
// by real destination).  The core accepts geosite: entries in the normal
// fake-ip-filter list (verified with concord -t and live DNS), so append
// geosite:cn and the pure-domain entries from shunt.direct_domains to the UCI
// filter (case-insensitive dedupe; also add +.<domain> for its subdomains).
const fakeIpFilterOut = [];
const fakeIpFilterSeen = {};
for (let f in fake_ip_filter) addFakeIpFilterEntry(fakeIpFilterOut, fakeIpFilterSeen, f);
if (overwrite_dns && dns_mode == 'fake-ip') {
	for (let td in (tsubasaBypass.domains || [])) {
		addFakeIpFilterEntry(fakeIpFilterOut, fakeIpFilterSeen, td);
		addFakeIpFilterEntry(fakeIpFilterOut, fakeIpFilterSeen, `+.${td}`);
	}
}
if (overwrite_dns && dns_mode == 'fake-ip'
		&& (bypass_china_ip || bypass_china_ip6 || (shunt_enabled && lc(route_cn) == 'direct'))) {
	addFakeIpFilterEntry(fakeIpFilterOut, fakeIpFilterSeen, 'geosite:cn');
	for (let d in direct_domains) {
		const cd = trim(d);
		if (length(cd) == 0 || index(cd, ',') >= 0 || index(cd, ' ') >= 0 || index(cd, '\t') >= 0) continue;
		addFakeIpFilterEntry(fakeIpFilterOut, fakeIpFilterSeen, cd);
		if (index(cd, '*') < 0 && index(cd, '+') < 0)
			addFakeIpFilterEntry(fakeIpFilterOut, fakeIpFilterSeen, `+.${cd}`);
	}
}

if (overwrite_dns) {
	push(hdr, 'dns:');
	push(hdr, '  enable: true');
	push(hdr, `  ipv6: ${ipv6 ? 'true' : 'false'}`);
	push(hdr, `  listen: "0.0.0.0:${dns_port}"`);
	push(hdr, `  enhanced-mode: ${yaml_quote(dns_mode)}`);
	if (dns_mode == 'fake-ip') {
		push(hdr, `  fake-ip-range: ${yaml_quote(fake_ip_range)}`);
		if (ipv6 && length(fake_ip6_range) > 0) {
			push(hdr, `  fake-ip-range6: ${yaml_quote(fake_ip6_range)}`);
		}
		if (length(fakeIpFilterOut) > 0) {
			push(hdr, '  fake-ip-filter:');
			for (let f in fakeIpFilterOut) {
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
	const psn = length(dns_proxy_server) > 0 ? dns_proxy_server : dns_default;
	if (length(psn) > 0) {
		push(hdr, '  proxy-server-nameserver:');
		for (let p in psn) {
			push(hdr, `    - ${yaml_quote(p)}`);
		}
	}
	if (length(dns_nameserver) > 0) {
		push(hdr, '  nameserver:');
		for (let n in dns_nameserver) {
			push(hdr, `    - ${yaml_quote(n)}`);
		}
	}
	if (length(dns_fallback) > 0) {
		const candFb = resolveTarget(route_default) || (firstGroup != '' ? firstGroup : '');
		const fbGroup = (length(candFb) > 0 && candFb != 'DIRECT' && candFb != 'REJECT' && candFb != 'PASS' && !match(candFb, /[ \t#]/)) ? candFb : '';
		push(hdr, '  fallback:');
		for (let fb in dns_fallback) {
			let entry = trim(fb);
			if (length(entry) == 0) continue;
			if (length(fbGroup) > 0 && index(entry, '#') < 0 && match(entry, /^(https|tls|quic):\/\//i)) {
				entry = `${entry}#${fbGroup}`;
			}
			push(hdr, `    - ${yaml_quote(entry)}`);
		}
		if (dns_fallback_filter) {
			push(hdr, '  fallback-filter:');
			push(hdr, '    geoip: true');
			push(hdr, '    geoip-code: CN');
			push(hdr, '    ipcidr:');
			push(hdr, '      - 240.0.0.0/4');
			push(hdr, '      - 0.0.0.0/32');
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
