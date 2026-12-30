// Shared pure-ucode node pool extractor & custom policy-group synthesizer
// Used by both /etc/concord/ucode/mixin.uc and /usr/share/rpcd/ucode/luci.concord

'use strict';

import { access, readfile, stat } from 'fs';
import { uci_bool, uci_int, uci_array, yaml_quote } from '/etc/concord/ucode/include.uc';
import {
	load_tsubasa_tunnels,
	is_tsubasa_type,
	extract_tsubasa_links_from_text,
	normalize_tsubasa_yaml_fields,
	make_sub_tunnel_id,
	build_reserved_tsubasa_ports,
	can_use_native_tsubasa,
	resolve_tsubasa_engine,
	is_manual_tunnel_native,
	render_native_tsubasa_yaml,
	split_endpoint_host_port
} from '/etc/concord/ucode/tsubasa_render.uc';

const SUBS_DIR = '/etc/concord/subscriptions';
const PROFILES_DIR = '/etc/concord/profiles';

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

function decodeYamlScalar(raw) {
	const s = trim(stripYamlComment('' + (raw ?? '')));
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
				if (v >= 0) { out += chr(v); i += 2; } else { out += 'x'; }
			} else if (e == 'u') {
				let v = hexValue(s, i + 1, 4);
				if (v >= 0) {
					i += 4;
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
				out += e;
			}
		}
		return out;
	}
	return s;
}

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
					if (substr(text, i + 1, 1) == "'") { cur += "'"; i++; }
					else quote = '';
				}
			} else if (ch == '\\') {
				if (i + 1 < length(text)) { cur += substr(text, i + 1, 1); i++; }
			} else if (ch == '"') {
				quote = '';
			}
			continue;
		}
		if (ch == "'" || ch == '"') { quote = ch; cur += ch; continue; }
		if (ch == '[' || ch == '{' || ch == '(') { depth++; cur += ch; continue; }
		if (ch == ']' || ch == '}' || ch == ')') { if (depth > 0) depth--; cur += ch; continue; }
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

function flowMapFields(text) {
	const inner = flowInner(trim(stripYamlComment(text)), '{', '}');
	const pairs = splitFlowTopLevel(inner, ',');
	const meta = { name: '', type: '', server: '', port: '' };
	for (let i = 0; i < length(pairs); i++) {
		const pos = findFlowColon(pairs[i]);
		if (pos < 0) continue;
		const key = decodeYamlScalar(substr(pairs[i], 0, pos));
		if (key == 'name' || key == 'type' || key == 'server' || key == 'port') {
			meta[key] = decodeYamlScalar(substr(pairs[i], pos + 1));
		}
	}
	return meta;
}

function rewriteFlowMapName(text, newName) {
	const inner = flowInner(trim(stripYamlComment(text)), '{', '}');
	const pairs = splitFlowTopLevel(inner, ',');
	const outPairs = [];
	let replaced = false;
	for (let i = 0; i < length(pairs); i++) {
		const pair = trim(pairs[i]);
		const pos = findFlowColon(pair);
		if (pos < 0) {
			push(outPairs, pair);
			continue;
		}
		const keyRaw = trim(substr(pair, 0, pos));
		const key = decodeYamlScalar(keyRaw);
		if (key == 'name' && !replaced) {
			push(outPairs, `name: ${yaml_quote(newName)}`);
			replaced = true;
		} else {
			push(outPairs, pair);
		}
	}
	if (!replaced) unshift(outPairs, `name: ${yaml_quote(newName)}`);
	return '{' + join(', ', outPairs) + '}';
}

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

function blockItemFields(itemLines, seqIndent) {
	const first = itemLines[0];
	let p = seqIndent + 1;
	while (p < length(first) && (substr(first, p, 1) == ' ' || substr(first, p, 1) == '\t')) p++;
	if (p < length(first) && substr(first, p, 1) == '{') {
		const end = findMatchingFlowEnd(first, p);
		const mapText = end > p ? substr(first, p, end - p + 1) : substr(first, p);
		return { flow: true, start: p, end: end, meta: flowMapFields(mapText) };
	}
	const keyIndent = blockItemKeyIndent(itemLines, seqIndent);
	const meta = { name: '', type: '', server: '', port: '' };
	let nameIdx = -1;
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
		const m = match(text, /^('name'|"name"|name|'type'|"type"|type|'server'|"server"|server|'port'|"port"|port)[ \t]*:(.*)$/);
		if (!m) continue;
		const key = decodeYamlScalar(m[1]);
		meta[key] = decodeYamlScalar(m[2]);
		if (key == 'name' && nameIdx < 0) nameIdx = i;
	}
	return { flow: false, keyIndent: keyIndent, nameIdx: nameIdx, meta: meta };
}

function shiftLineIndent(line, delta) {
	if (trim(line) == '') return '';
	if (delta == 0) return line;
	if (delta > 0) return spaces(delta) + line;
	const drop = -delta;
	const ind = leadingIndent(line);
	return substr(line, ind < drop ? ind : drop);
}

function rewriteBlockProxy(itemLines, seqIndent, info, newName) {
	if (info.flow) {
		const first = itemLines[0];
		const mapText = info.end > info.start
			? substr(first, info.start, info.end - info.start + 1)
			: substr(first, info.start);
		const rewritten = rewriteFlowMapName(mapText, newName);
		return [ `  - ${rewritten}` ];
	}

	const delta = 2 - seqIndent;
	const out = [];
	for (let i = 0; i < length(itemLines); i++) {
		let ln = itemLines[i];
		if (i == info.nameIdx) {
			const colon = index(ln, ':');
			if (colon >= 0) {
				ln = substr(ln, 0, colon + 1) + ' ' + yaml_quote(newName);
			}
		}
		const shifted = shiftLineIndent(ln, delta);
		if (i == 0 || shifted != '') push(out, shifted);
	}
	return out;
}

function collectBlockSequence(lines, start, end) {
	let seqIndent = -1;
	const items = [];
	let cur = null;
	for (let j = start + 1; j < end; j++) {
		const ln = lines[j];
		const blank = isBlankOrComment(ln);
		const ind = blank ? 0 : leadingIndent(ln);
		if (seqIndent < 0) {
			if (blank) continue;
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
		}
	}
	if (seqIndent < 0) return null;
	return { indent: seqIndent, items: items };
}

function nextTopLevelKey(lines, start) {
	let end = start + 1;
	while (end < length(lines) && !match(lines[end], /^[A-Za-z0-9_-]+[ \t]*:/)) end++;
	return end;
}

function matchesGlobalExclude(rawName, finalName, excludePatterns) {
	if (!excludePatterns || length(excludePatterns) == 0) return false;
	const r = lc('' + (rawName ?? ''));
	const f = lc('' + (finalName ?? ''));
	for (let i = 0; i < length(excludePatterns); i++) {
		const p = excludePatterns[i];
		if (index(r, p) >= 0 || index(f, p) >= 0) return true;
	}
	return false;
}

function makeUniqueName(sourceName, rawName, usedNames) {
	const prefix = (sourceName && length(sourceName) > 0) ? `[${sourceName}] ` : '';
	const base = (length(prefix) > 0 && index(rawName, prefix) != 0) ? (prefix + rawName) : rawName;
	let candidate = base;
	let n = 2;
	while (usedNames[lc(candidate)]) {
		candidate = `${base} #${n}`;
		n++;
	}
	usedNames[lc(candidate)] = true;
	return candidate;
}

function flowMapAllFields(text) {
	const inner = flowInner(trim(stripYamlComment(text)), '{', '}');
	const pairs = splitFlowTopLevel(inner, ',');
	const fields = {};
	for (let i = 0; i < length(pairs); i++) {
		const pos = findFlowColon(pairs[i]);
		if (pos < 0) continue;
		const key = lc(decodeYamlScalar(substr(pairs[i], 0, pos)));
		if (length(key) > 0) fields[key] = decodeYamlScalar(substr(pairs[i], pos + 1));
	}
	return fields;
}

function blockItemAllFields(itemLines, seqIndent, info) {
	if (info.flow) {
		const first = itemLines[0];
		const mapText = info.end > info.start
			? substr(first, info.start, info.end - info.start + 1)
			: substr(first, info.start);
		return flowMapAllFields(mapText);
	}
	const fields = {};
	const first = itemLines[0];
	let p = seqIndent + 1;
	while (p < length(first) && (substr(first, p, 1) == ' ' || substr(first, p, 1) == '\t')) p++;
	const keyIndent = info.keyIndent;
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
		const m = match(text, /^('[^']*'|"[^"]*"|[A-Za-z0-9_-]+)[ \t]*:(.*)$/);
		if (!m) continue;
		const key = lc(decodeYamlScalar(m[1]));
		if (length(key) > 0) fields[key] = decodeYamlScalar(m[2]);
	}
	return fields;
}

function createPortAllocator(reserved) {
	const used = {};
	if (reserved) {
		for (let k in reserved) used[k] = true;
	}
	let nextPort = 10850;
	return () => {
		while (nextPort <= 10999 && used['' + nextPort]) nextPort++;
		if (nextPort > 10999) return 0;
		const p = nextPort++;
		used['' + p] = true;
		return p;
	};
}

function buildSocksYamlLines(finalName, port, streamsUdp) {
	return [
		`  - name: ${yaml_quote(finalName)}`,
		'    type: socks5',
		'    server: "127.0.0.1"',
		`    port: ${port}`,
		`    udp: ${streamsUdp ? 'true' : 'false'}`
	];
}

function makeSubTsubasaNode(spec, sourceId, sourceName, finalName, rawName, port, includeYaml) {
	const tid = make_sub_tunnel_id(sourceId, finalName, spec.server);
	const tunnel = {
		id: tid,
		name: finalName,
		raw_name: rawName,
		source_id: sourceId,
		source_name: sourceName,
		mode: 'yamabiko_socks',
		server: spec.server,
		password: spec.password,
		listen_port: port,
		tun_addr: spec.tun_addr || '10.9.0.2/24',
		transport: spec.transport || 'udp',
		look: spec.look || '',
		look_name: spec.look_name || '',
		obfs: spec.obfs !== false,
		obfs_prefix: spec.obfs_prefix || '',
		fec: spec.fec !== false,
		paths: spec.paths || 4,
		streams_tcp: true,
		streams_udp: !!spec.streams_udp,
		extra_ips: spec.extra_ips || '',
		active: false,
		skipped_reason: ''
	};
	return {
		name: finalName,
		raw_name: rawName,
		type: 'tsubasa',
		server: '127.0.0.1',
		port: '' + port,
		source_id: sourceId,
		source_name: sourceName,
		tsubasa_spec: tunnel,
		yaml_lines: includeYaml ? buildSocksYamlLines(finalName, port, !!spec.streams_udp) : null
	};
}

// Extract all proxy entries from one Clash/Mihomo YAML text, OR plain/Base64 tsubasa:// URI list.
export function extract_proxies_from_yaml(raw, sourceId, sourceName, excludePatterns, usedNames, includeYaml, allocPort, useNativeTsubasa) {
	const nodes = [];
	if (!raw || length(raw) == 0) return nodes;
	const lines = split(replace(raw, /\r\n/g, '\n'), '\n');
	const used = usedNames || {};
	const nextPort = allocPort || createPortAllocator(null);
	let foundProxiesKey = false;

	for (let i = 0; i < length(lines); i++) {
		const km = match(lines[i], /^proxies[ \t]*:(.*)$/);
		if (!km) continue;
		foundProxiesKey = true;

		const inlineClean = trim(stripYamlComment(km[1]));
		if (inlineClean != '') {
			if (substr(inlineClean, 0, 1) == '[') {
				const entries = splitFlowTopLevel(flowInner(inlineClean, '[', ']'), ',');
				for (let j = 0; j < length(entries); j++) {
					const entry = trim(entries[j]);
					if (substr(entry, 0, 1) != '{') continue;
					const meta = flowMapFields(entry);
					if (length(meta.name) == 0) continue;
					const pref = (sourceName && length(sourceName) > 0) ? `[${sourceName}] ${meta.name}` : meta.name;
					if (matchesGlobalExclude(meta.name, pref, excludePatterns)) continue;
					if (is_tsubasa_type(meta.type)) {
						const spec = normalize_tsubasa_yaml_fields(flowMapAllFields(entry));
						if (!spec) continue;
						const finalName = makeUniqueName(sourceName, meta.name, used);
						if (useNativeTsubasa && can_use_native_tsubasa(spec)) {
							const hp = split_endpoint_host_port(split(spec.server, ',')[0] || '');
							const keepRaw = lc(meta.type) == 'tsubasa' && length(meta.port) > 0;
							push(nodes, {
								name: finalName,
								raw_name: meta.name,
								type: 'tsubasa',
								server: hp.host,
								port: '' + hp.port,
								source_id: sourceId,
								source_name: sourceName,
								yaml_lines: includeYaml ? (keepRaw ? [ `  - ${rewriteFlowMapName(entry, finalName)}` ] : render_native_tsubasa_yaml(finalName, spec)) : null
							});
							continue;
						}
						const port = nextPort();
						if (port <= 0) continue;
						push(nodes, makeSubTsubasaNode(spec, sourceId, sourceName, finalName, meta.name, port, includeYaml));
						continue;
					}
					const finalName = makeUniqueName(sourceName, meta.name, used);
					push(nodes, {
						name: finalName,
						raw_name: meta.name,
						type: meta.type || 'proxy',
						server: meta.server || '',
						port: meta.port || '',
						source_id: sourceId,
						source_name: sourceName,
						yaml_lines: includeYaml ? [ `  - ${rewriteFlowMapName(entry, finalName)}` ] : null
					});
				}
			}
			break;
		}

		const end = nextTopLevelKey(lines, i);
		const seq = collectBlockSequence(lines, i, end);
		if (seq == null) break;

		for (let j = 0; j < length(seq.items); j++) {
			const item = seq.items[j];
			const info = blockItemFields(item, seq.indent);
			const meta = info.meta;
			if (length(meta.name) == 0) continue;
			const pref = (sourceName && length(sourceName) > 0) ? `[${sourceName}] ${meta.name}` : meta.name;
			if (matchesGlobalExclude(meta.name, pref, excludePatterns)) continue;
			if (is_tsubasa_type(meta.type)) {
				const spec = normalize_tsubasa_yaml_fields(blockItemAllFields(item, seq.indent, info));
				if (!spec) continue;
				const finalName = makeUniqueName(sourceName, meta.name, used);
				if (useNativeTsubasa && can_use_native_tsubasa(spec)) {
					const hp = split_endpoint_host_port(split(spec.server, ',')[0] || '');
					const keepRaw = lc(meta.type) == 'tsubasa' && length(meta.port) > 0;
					push(nodes, {
						name: finalName,
						raw_name: meta.name,
						type: 'tsubasa',
						server: hp.host,
						port: '' + hp.port,
						source_id: sourceId,
						source_name: sourceName,
						yaml_lines: includeYaml ? (keepRaw ? rewriteBlockProxy(item, seq.indent, info, finalName) : render_native_tsubasa_yaml(finalName, spec)) : null
					});
					continue;
				}
				const port = nextPort();
				if (port <= 0) continue;
				push(nodes, makeSubTsubasaNode(spec, sourceId, sourceName, finalName, meta.name, port, includeYaml));
				continue;
			}
			const finalName = makeUniqueName(sourceName, meta.name, used);
			push(nodes, {
				name: finalName,
				raw_name: meta.name,
				type: meta.type || 'proxy',
				server: meta.server || '',
				port: meta.port || '',
				source_id: sourceId,
				source_name: sourceName,
				yaml_lines: includeYaml ? rewriteBlockProxy(item, seq.indent, info, finalName) : null
			});
		}
		break;
	}

	// Fallback: plain-text or Base64 tsubasa:// URI list subscription
	if (!foundProxiesKey) {
		const links = extract_tsubasa_links_from_text(raw);
		for (let j = 0; j < length(links); j++) {
			const spec = links[j];
			const rawName = spec.name || `tsubasa-${j + 1}`;
			const pref = (sourceName && length(sourceName) > 0) ? `[${sourceName}] ${rawName}` : rawName;
			if (matchesGlobalExclude(rawName, pref, excludePatterns)) continue;
			const finalName = makeUniqueName(sourceName, rawName, used);
			if (useNativeTsubasa && can_use_native_tsubasa(spec)) {
				const hp = split_endpoint_host_port(split(spec.server, ',')[0] || '');
				push(nodes, {
					name: finalName,
					raw_name: rawName,
					type: 'tsubasa',
					server: hp.host,
					port: '' + hp.port,
					source_id: sourceId,
					source_name: sourceName,
					yaml_lines: includeYaml ? render_native_tsubasa_yaml(finalName, spec) : null
				});
				continue;
			}
			const port = nextPort();
			if (port <= 0) continue;
			push(nodes, makeSubTsubasaNode(spec, sourceId, sourceName, finalName, rawName, port, includeYaml));
		}
	}

	return nodes;
};

// Rewrite Tsubasa nodes in a single-profile YAML (or convert a pure tsubasa:// URI list profile).
// When the installed Concord core natively supports `type: tsubasa`, compatible nodes pass through natively.
export function translate_single_profile_tsubasa(raw, uci) {
	if (!raw || length(raw) == 0) return { raw: raw, sub_tunnels: [] };
	const eng = resolve_tsubasa_engine(uci);
	const useNative = eng.use_native;
	const allocPort = createPortAllocator(build_reserved_tsubasa_ports(uci));
	const maxSub = max(0, min(16, uci_int(uci.get('concord', 'tsubasa', 'max_sub_tunnels'), 4)));
	const lines = split(replace(raw, /\r\n/g, '\n'), '\n');
	const subTunnels = [];
	let hasProxiesKey = false;
	let rewritten = false;
	const outLines = [];

	const registerTunnel = (spec, nodeName, port) => {
		const tid = make_sub_tunnel_id('profile', nodeName, spec.server);
		const active = length(filter(subTunnels, (x) => x.active)) < maxSub;
		const t = {
			id: tid,
			name: nodeName,
			raw_name: nodeName,
			source_id: 'profile',
			source_name: '当前配置',
			mode: 'yamabiko_socks',
			server: spec.server,
			password: spec.password,
			listen_port: port,
			tun_addr: spec.tun_addr || '10.9.0.2/24',
			transport: spec.transport || 'udp',
			look: spec.look || '',
			look_name: spec.look_name || '',
			obfs: spec.obfs !== false,
			obfs_prefix: spec.obfs_prefix || '',
			fec: spec.fec !== false,
			paths: spec.paths || 4,
			streams_tcp: true,
			streams_udp: !!spec.streams_udp,
			extra_ips: spec.extra_ips || '',
			active: active,
			skipped_reason: active ? '' : 'limit_reached'
		};
		push(subTunnels, t);
		return t;
	};

	for (let i = 0; i < length(lines); i++) {
		const line = lines[i];
		const km = match(line, /^proxies[ \t]*:(.*)$/);
		if (!km) {
			push(outLines, line);
			continue;
		}
		hasProxiesKey = true;
		const inlineClean = trim(stripYamlComment(km[1]));
		if (inlineClean != '') {
			if (substr(inlineClean, 0, 1) == '[') {
				const entries = splitFlowTopLevel(flowInner(inlineClean, '[', ']'), ',');
				const nextEntries = [];
				let localChanged = false;
				for (let j = 0; j < length(entries); j++) {
					const entry = trim(entries[j]);
					if (substr(entry, 0, 1) == '{') {
						const meta = flowMapFields(entry);
						if (length(meta.name) > 0 && is_tsubasa_type(meta.type)) {
							const spec = normalize_tsubasa_yaml_fields(flowMapAllFields(entry));
							if (spec && useNative && can_use_native_tsubasa(spec)) {
								if (lc(meta.type) == 'tsubasa' && length(meta.port) > 0) {
									push(nextEntries, entry);
									continue;
								}
								const hp = split_endpoint_host_port(split(spec.server, ',')[0] || '');
								const lk = lc(trim('' + (spec.look || '')));
								let extra = lk == 'quic'
									? (`, look: quic` + (length(spec.look_name || '') > 0 ? `, sni: ${yaml_quote(spec.look_name)}` : '') + (spec.hello == 'browser' ? ', hello: browser' : ''))
									: (spec.obfs ? `, obfs: ${spec.obfs_prefix == 'tls' ? 'tls' : 'plain'}` : ', obfs: none');
								push(nextEntries, `{name: ${yaml_quote(meta.name)}, type: tsubasa, server: ${yaml_quote(hp.host)}, port: ${hp.port}, password: ${yaml_quote(spec.password)}, udp: ${spec.streams_udp ? 'true' : 'false'}${extra}}`);
								localChanged = true;
								rewritten = true;
								continue;
							}
							const port = spec ? allocPort() : 0;
							if (spec && port > 0) {
								registerTunnel(spec, meta.name, port);
								push(nextEntries, `{name: ${yaml_quote(meta.name)}, type: socks5, server: "127.0.0.1", port: ${port}, udp: ${spec.streams_udp ? 'true' : 'false'}}`);
								localChanged = true;
								rewritten = true;
								continue;
							}
						}
					}
					push(nextEntries, entry);
				}
				push(outLines, localChanged ? ('proxies: [' + join(', ', nextEntries) + ']') : line);
			} else {
				push(outLines, line);
			}
			continue;
		}

		const end = nextTopLevelKey(lines, i);
		const seq = collectBlockSequence(lines, i, end);
		if (seq == null) {
			for (let k = i; k < end; k++) push(outLines, lines[k]);
			i = end - 1;
			continue;
		}

		push(outLines, line);
		const pad = spaces(seq.indent);
		for (let j = 0; j < length(seq.items); j++) {
			const item = seq.items[j];
			const info = blockItemFields(item, seq.indent);
			const meta = info.meta;
			if (length(meta.name) > 0 && is_tsubasa_type(meta.type)) {
				const spec = normalize_tsubasa_yaml_fields(blockItemAllFields(item, seq.indent, info));
				if (spec && useNative && can_use_native_tsubasa(spec)) {
					if (lc(meta.type) == 'tsubasa' && length(meta.port) > 0) {
						for (let k = 0; k < length(item); k++) push(outLines, item[k]);
						continue;
					}
					const nlines = render_native_tsubasa_yaml(meta.name, spec);
					for (let k = 0; k < length(nlines); k++) push(outLines, shiftLineIndent(nlines[k], seq.indent - 2));
					rewritten = true;
					continue;
				}
				const port = spec ? allocPort() : 0;
				if (spec && port > 0) {
					registerTunnel(spec, meta.name, port);
					push(outLines, `${pad}- name: ${yaml_quote(meta.name)}`);
					push(outLines, `${pad}  type: socks5`);
					push(outLines, `${pad}  server: "127.0.0.1"`);
					push(outLines, `${pad}  port: ${port}`);
					push(outLines, `${pad}  udp: ${spec.streams_udp ? 'true' : 'false'}`);
					rewritten = true;
					continue;
				}
			}
			for (let k = 0; k < length(item); k++) push(outLines, item[k]);
		}
		i = end - 1;
	}

	if (!hasProxiesKey) {
		const links = extract_tsubasa_links_from_text(raw);
		if (length(links) > 0) {
			const used = {};
			const syn = [ 'proxies:' ];
			const names = [];
			for (let j = 0; j < length(links); j++) {
				const spec = links[j];
				const finalName = makeUniqueName('', spec.name || `tsubasa-${j + 1}`, used);
				if (useNative && can_use_native_tsubasa(spec)) {
					push(names, finalName);
					const yl = render_native_tsubasa_yaml(finalName, spec);
					for (let k = 0; k < length(yl); k++) push(syn, yl[k]);
					continue;
				}
				const port = allocPort();
				if (port <= 0) continue;
				registerTunnel(spec, finalName, port);
				push(names, finalName);
				const yl = buildSocksYamlLines(finalName, port, !!spec.streams_udp);
				for (let k = 0; k < length(yl); k++) push(syn, yl[k]);
			}
			push(syn, '');
			push(syn, 'proxy-groups:');
			push(syn, '  - name: "Proxy"');
			push(syn, '    type: select');
			push(syn, '    proxies:');
			for (let j = 0; j < length(names); j++) push(syn, `      - ${yaml_quote(names[j])}`);
			push(syn, '      - DIRECT');
			push(syn, '');
			push(syn, 'rules:');
			push(syn, '  - MATCH,Proxy');
			return { raw: join('\n', syn) + '\n', sub_tunnels: subTunnels };
		}
	}

	return { raw: rewritten ? (join('\n', outLines) + '\n') : raw, sub_tunnels: subTunnels };
};

export function load_exclude_patterns(uci) {
	const raw = uci_array(uci.get('concord', 'shunt', 'exclude_nodes'));
	const out = [];
	for (let i = 0; i < length(raw); i++) {
		const kw = lc(trim('' + (raw[i] ?? '')));
		if (length(kw) > 0) push(out, kw);
	}
	return out;
};

// Collect nodes from all subscriptions with pool_enabled != '0' (and optional pool_files).
export function collect_pool_nodes(uci, includeYaml) {
	const excludePatterns = load_exclude_patterns(uci);
	const usedNames = {};
	const eng = resolve_tsubasa_engine(uci);
	const allocPort = createPortAllocator(build_reserved_tsubasa_ports(uci));
	const allNodes = [];
	const sources = [];

	uci.foreach('concord', 'subscription', (s) => {
		const sid = s['.name'];
		const sname = s.name || sid;
		const enabled = uci_bool(s.pool_enabled, true);
		const path = `${SUBS_DIR}/${sid}.yaml`;
		const downloaded = access(path, 'r') == true;
		let count = 0;
		if (enabled && downloaded) {
			const st = stat(path);
			if (!st || st.size <= 4 * 1024 * 1024) {
				const raw = readfile(path) || '';
				const extracted = extract_proxies_from_yaml(raw, sid, sname, excludePatterns, usedNames, includeYaml, allocPort, eng.use_native);
				count = length(extracted);
				for (let k = 0; k < count; k++) push(allNodes, extracted[k]);
			}
		}
		push(sources, {
			id: sid,
			kind: 'subscription',
			name: sname,
			pool_enabled: enabled,
			downloaded: downloaded,
			count: count
		});
	});

	const poolFiles = uci_array(uci.get('concord', 'config', 'pool_files'));
	for (let i = 0; i < length(poolFiles); i++) {
		const fn = trim('' + poolFiles[i]);
		if (length(fn) == 0 || index(fn, '/') >= 0 || index(fn, '..') >= 0) continue;
		const path = `${PROFILES_DIR}/${fn}`;
		const downloaded = access(path, 'r') == true;
		const sid = 'file:' + fn;
		let count = 0;
		if (downloaded) {
			const raw = readfile(path) || '';
			const label = replace(fn, /\.(ya?ml)$/i, '');
			const extracted = extract_proxies_from_yaml(raw, sid, label, excludePatterns, usedNames, includeYaml, allocPort, eng.use_native);
			count = length(extracted);
			for (let k = 0; k < count; k++) push(allNodes, extracted[k]);
		}
		push(sources, {
			id: sid,
			kind: 'file',
			name: fn,
			pool_enabled: true,
			downloaded: downloaded,
			count: count
		});
	}

	// Inject enabled Tsubasa tunnels as native `type: tsubasa` (on ackd7/concord) or local socks5 sidecar
	const tsubasaTunnels = load_tsubasa_tunnels(uci);
	let tsubasaCount = 0;
	for (let i = 0; i < length(tsubasaTunnels); i++) {
		const t = tsubasaTunnels[i];
		if (!t.enabled || t.mode == 'udp_tunnel' || length(t.server) == 0) continue;
		const pref = `[Tsubasa] ${t.name}`;
		if (matchesGlobalExclude(t.name, pref, excludePatterns)) continue;
		const finalName = makeUniqueName('Tsubasa', t.name, usedNames);
		if (is_manual_tunnel_native(t, eng)) {
			const hp = split_endpoint_host_port(split(t.server, ',')[0] || '');
			push(allNodes, {
				name: finalName,
				raw_name: t.name,
				type: 'tsubasa',
				server: hp.host,
				port: '' + hp.port,
				source_id: 'tsubasa',
				source_name: 'Tsubasa',
				yaml_lines: includeYaml ? render_native_tsubasa_yaml(finalName, t) : null
			});
		} else {
			push(allNodes, {
				name: finalName,
				raw_name: t.name,
				type: 'socks5',
				server: '127.0.0.1',
				port: '' + t.listen_port,
				source_id: 'tsubasa',
				source_name: 'Tsubasa',
				yaml_lines: includeYaml ? [
					`  - name: ${yaml_quote(finalName)}`,
					'    type: socks5',
					'    server: "127.0.0.1"',
					`    port: ${t.listen_port}`,
					`    udp: ${t.streams_udp ? 'true' : 'false'}`
				] : null
			});
		}
		tsubasaCount++;
	}
	if (tsubasaCount > 0) {
		push(sources, {
			id: 'tsubasa',
			kind: 'tsubasa',
			name: 'Tsubasa',
			pool_enabled: true,
			downloaded: true,
			count: tsubasaCount
		});
	}

	return {
		nodes: allNodes,
		sources: sources,
		exclude_patterns: excludePatterns
	};
};

// Compile keyword / regex filter expression:
//   * `/pattern/` -> case-insensitive RegExp
//   * `a|b|c` (or comma/newline separated) -> case-insensitive substring match
export function compile_filter_matcher(expr) {
	const raw = trim('' + (expr ?? ''));
	if (length(raw) == 0) return null;
	if (length(raw) >= 3 && substr(raw, 0, 1) == '/' && substr(raw, -1) == '/') {
		const body = substr(raw, 1, length(raw) - 2);
		try {
			const re = regexp(body, 'i');
			return (s) => match('' + (s ?? ''), re) != null;
		} catch (e) {
			// Fall through to literal match on invalid regex
		}
	}
	const parts = split(replace(raw, /[\r\n,]+/g, '|'), '|');
	const tokens = [];
	for (let i = 0; i < length(parts); i++) {
		const t = lc(trim(parts[i]));
		if (length(t) > 0) push(tokens, t);
	}
	if (length(tokens) == 0) return null;
	return (s) => {
		const hay = lc('' + (s ?? ''));
		for (let i = 0; i < length(tokens); i++) {
			if (index(hay, tokens[i]) >= 0) return true;
		}
		return false;
	};
};

const VALID_GROUP_TYPES = {
	'select': true,
	'url-test': true,
	'fallback': true,
	'load-balance': true
};

const BUILTIN_TARGETS = {
	'DIRECT': true,
	'REJECT': true,
	'REJECT-DROP': true,
	'PASS': true
};

export function load_custom_groups(uci) {
	const groups = [];
	const seenNames = {};
	uci.foreach('concord', 'group', (g) => {
		const gid = g['.name'];
		const gname = trim('' + (g.name || ''));
		if (length(gname) == 0 || seenNames[gname]) return;
		seenNames[gname] = true;
		const gtype = VALID_GROUP_TYPES[g.type] ? g.type : 'select';
		const interval = max(10, min(86400, uci_int(g.interval, 60)));
		const tolerance = max(0, min(5000, uci_int(g.tolerance, 50)));
		const strategy = g.strategy == 'round-robin' ? 'round-robin' : 'consistent-hashing';
		push(groups, {
			id: gid,
			name: gname,
			type: gtype,
			url: trim('' + (g.url || '')) || 'https://www.gstatic.com/generate_204',
			interval: interval,
			tolerance: tolerance,
			strategy: strategy,
			members: uci_array(g.members),
			filter_subs: uci_array(g.filter_subs),
			filter_include: trim('' + (g.filter_include || '')),
			filter_exclude: trim('' + (g.filter_exclude || '')),
			include_all: uci_bool(g.include_all, false)
		});
	});
	return groups;
};

// Detect if adding edge `fromName -> toName` creates a cycle in group dependency graph.
function createsCycle(edges, fromName, toName) {
	if (fromName == toName) return true;
	const visited = {};
	const stack = [ toName ];
	while (length(stack) > 0) {
		const cur = pop(stack);
		if (cur == fromName) return true;
		if (visited[cur]) continue;
		visited[cur] = true;
		const nexts = edges[cur] || [];
		for (let i = 0; i < length(nexts); i++) push(stack, nexts[i]);
	}
	return false;
}

// Resolve all custom groups against the pool node list, returning resolved member lists
// and per-group match counts (exact vs filter).
export function resolve_all_groups(groups, allNodes) {
	const nodeSet = {};
	for (let i = 0; i < length(allNodes); i++) nodeSet[allNodes[i].name] = true;

	const groupSet = {};
	for (let i = 0; i < length(groups); i++) groupSet[groups[i].name] = true;

	const edges = {};
	const resolved = [];

	for (let i = 0; i < length(groups); i++) {
		const g = groups[i];
		const out = [];
		const seen = {};
		let exactCount = 0;
		let filterCount = 0;
		edges[g.name] = edges[g.name] || [];

		// 1. Exact picks (nodes, nested groups, DIRECT/REJECT)
		for (let j = 0; j < length(g.members); j++) {
			const m = trim('' + g.members[j]);
			if (length(m) == 0 || seen[m]) continue;
			if (BUILTIN_TARGETS[m]) {
				seen[m] = true;
				push(out, m);
				exactCount++;
			} else if (groupSet[m]) {
				if (!createsCycle(edges, g.name, m)) {
					seen[m] = true;
					push(out, m);
					push(edges[g.name], m);
					exactCount++;
				}
			} else if (nodeSet[m]) {
				seen[m] = true;
				push(out, m);
				exactCount++;
			}
		}

		// 2. Keyword / source filter
		const filterActive = g.include_all || length(g.filter_include) > 0 || length(g.filter_subs) > 0;
		if (filterActive) {
			const inc = compile_filter_matcher(g.filter_include);
			const exc = compile_filter_matcher(g.filter_exclude);
			const subSet = {};
			for (let j = 0; j < length(g.filter_subs); j++) subSet[g.filter_subs[j]] = true;
			const restrictSubs = length(g.filter_subs) > 0;

			for (let j = 0; j < length(allNodes); j++) {
				const n = allNodes[j];
				if (restrictSubs && !subSet[n.source_id]) continue;
				if (inc && !inc(n.name)) continue;
				if (exc && exc(n.name)) continue;
				if (seen[n.name]) continue;
				seen[n.name] = true;
				push(out, n.name);
				filterCount++;
			}
		}

		if (length(out) == 0) push(out, 'DIRECT');

		push(resolved, {
			group: g,
			proxies: out,
			exact_count: exactCount,
			filter_count: filterCount,
			total_count: length(out)
		});
	}

	return resolved;
};

// Emit `proxies:` and `proxy-groups:` YAML lines for pool mode.
export function build_pool_yaml_sections(uci) {
	const pool = collect_pool_nodes(uci, true);
	const allNodes = pool.nodes;
	let groups = load_custom_groups(uci);

	// Auto-synthesize a safe default group when user hasn't created any group yet.
	if (length(groups) == 0) {
		groups = [{
			id: '_default',
			name: 'Proxy',
			type: 'select',
			url: 'https://www.gstatic.com/generate_204',
			interval: 60,
			tolerance: 50,
			strategy: 'consistent-hashing',
			members: [ 'DIRECT' ],
			filter_subs: [],
			filter_include: '',
			filter_exclude: '',
			include_all: true
		}];
	}

	const resolved = resolve_all_groups(groups, allNodes);

	// Select which subscription-imported Tsubasa nodes should run as live yamabiko sidecars:
	// Tier 1: explicitly picked in any custom group's members
	// Tier 2: matched by a targeted filter group (!include_all)
	// Tier 3: matched only by an include_all group
	// Unreferenced nodes stay dormant (0 MB RAM); total active is bounded by max_sub_tunnels.
	const tierByName = {};
	for (let i = 0; i < length(resolved); i++) {
		const g = resolved[i].group;
		const exactSet = {};
		for (let j = 0; j < length(g.members); j++) exactSet[trim('' + g.members[j])] = true;
		for (let j = 0; j < length(resolved[i].proxies); j++) {
			const nm = resolved[i].proxies[j];
			const t = exactSet[nm] ? 1 : (g.include_all ? 3 : 2);
			if (!tierByName[nm] || t < tierByName[nm]) tierByName[nm] = t;
		}
	}

	const maxSub = max(0, min(16, uci_int(uci.get('concord', 'tsubasa', 'max_sub_tunnels'), 4)));
	const subTunnels = [];
	const candidates = [];
	for (let i = 0; i < length(allNodes); i++) {
		const spec = allNodes[i].tsubasa_spec;
		if (!spec) continue;
		const tier = tierByName[spec.name] || 0;
		spec.priority_tier = tier;
		spec.active = false;
		spec.skipped_reason = tier == 0 ? 'unreferenced' : 'limit_reached';
		push(subTunnels, spec);
		if (tier > 0) push(candidates, { spec: spec, tier: tier, ord: i });
	}
	sort(candidates, (a, b) => (a.tier != b.tier ? a.tier - b.tier : a.ord - b.ord));
	for (let i = 0; i < length(candidates) && i < maxSub; i++) {
		candidates[i].spec.active = true;
		candidates[i].spec.skipped_reason = '';
	}

	const lines = [];

	if (length(allNodes) == 0) {
		push(lines, 'proxies: []');
	} else {
		push(lines, 'proxies:');
		for (let i = 0; i < length(allNodes); i++) {
			const yl = allNodes[i].yaml_lines || [];
			for (let j = 0; j < length(yl); j++) push(lines, yl[j]);
		}
	}

	push(lines, '');
	push(lines, 'proxy-groups:');
	const groupNames = [];
	for (let i = 0; i < length(resolved); i++) {
		const item = resolved[i];
		const g = item.group;
		push(groupNames, g.name);
		push(lines, `  - name: ${yaml_quote(g.name)}`);
		push(lines, `    type: ${g.type}`);
		if (g.type != 'select') {
			push(lines, `    url: ${yaml_quote(g.url)}`);
			push(lines, `    interval: ${g.interval}`);
			if (g.type == 'url-test' && g.tolerance > 0) {
				push(lines, `    tolerance: ${g.tolerance}`);
			}
			if (g.type == 'load-balance') {
				push(lines, `    strategy: ${g.strategy}`);
			}
		}
		push(lines, '    proxies:');
		for (let j = 0; j < length(item.proxies); j++) {
			push(lines, `      - ${yaml_quote(item.proxies[j])}`);
		}
	}

	return {
		lines: lines,
		group_names: groupNames,
		node_count: length(allNodes),
		first_group: length(groupNames) > 0 ? groupNames[0] : 'DIRECT',
		sub_tunnels: subTunnels
	};
};
