#!/bin/sh
# Concord core binary manager for OpenWrt/ImmortalWrt (tmpfs & persistent modes)

set -e

. /etc/concord/scripts/include.sh

DEFAULT_GITHUB_REPO="ackd7/concord"

resolve_github_repo() {
	local r
	r="$(uci -q get concord.config.core_repo || echo "$DEFAULT_GITHUB_REPO")"
	if printf '%s\n' "$r" | grep -Eq '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$'; then
		echo "$r"
	else
		echo "$DEFAULT_GITHUB_REPO"
	fi
}

GITHUB_REPO="$(resolve_github_repo)"

detect_target() {
	local arch
	arch="$(uname -m)"
	case "$arch" in
		aarch64|arm64)
			echo "aarch64-unknown-linux-musl"
			;;
		x86_64|amd64)
			echo "x86_64-unknown-linux-musl"
			;;
		*)
			echo ""
			;;
	esac
}

get_overlay_free_kb() {
	df -k /overlay 2>/dev/null | awk 'NR==2 {print $4}'
}

get_tmp_free_kb() {
	df -k /tmp 2>/dev/null | awk 'NR==2 {print $4}'
}

wrap_url() {
	local url="$1"
	local mirror="$2"
	if [ -n "$mirror" ]; then
		mirror="${mirror%/}"
		echo "${mirror}/${url}"
	else
		echo "$url"
	fi
}

fetch_latest_meta() {
	local mirror="$1"
	local api_url="https://api.github.com/repos/${GITHUB_REPO}/releases/latest"
	local json
	json="$(curl -fsSL --connect-timeout 10 --max-time 25 -H "Accept: application/vnd.github+json" "$api_url" 2>/dev/null || true)"
	if [ -z "$json" ] && [ -n "$mirror" ]; then
		json="$(curl -fsSL --connect-timeout 10 --max-time 25 -H "Accept: application/vnd.github+json" "$(wrap_url "$api_url" "$mirror")" 2>/dev/null || true)"
	fi
	printf '%s' "$json"
}

cmd_status() {
	local bin target ver overlay_kb tmp_kb installed=0 size_kb=0
	bin="$(concord_resolve_binary)"
	target="$(detect_target)"
	overlay_kb="$(get_overlay_free_kb)"
	tmp_kb="$(get_tmp_free_kb)"
	if [ -x "$bin" ]; then
		installed=1
		ver="$(LD_LIBRARY_PATH="$(dirname "$bin"):/usr/lib:/lib" "$bin" --version 2>/dev/null | head -n 1 | tr -d '\r\n')"
		size_kb="$(du -k "$bin" 2>/dev/null | awk '{print $1}')"
	fi
	# Emit strict JSON via ucode %J so paths/versions with quotes or control chars cannot break it
	ucode -e '
		printf("%J\n", {
			installed: ARGV[0] == "1" ? 1 : 0,
			path: ARGV[1] || "",
			target: ARGV[2] || "",
			version: ARGV[3] || "",
			size_kb: int(ARGV[4]) || 0,
			overlay_free_kb: int(ARGV[5]) || 0,
			tmp_free_kb: int(ARGV[6]) || 0
		});
	' "$installed" "$bin" "$target" "$ver" "${size_kb:-0}" "${overlay_kb:-0}" "${tmp_kb:-0}"
}

compute_sha256() {
	local file="$1"
	if command -v sha256sum >/dev/null 2>&1; then
		sha256sum "$file" | awk '{print $1}'
		return 0
	fi
	if command -v ucode >/dev/null 2>&1; then
		ucode -e 'import { sha256_file } from "digest"; const h = sha256_file(ARGV[0]); if (!h) exit(1); print(h, "\n");' "$file" 2>/dev/null
		return $?
	fi
	return 1
}

cmd_download() {
	local storage path mirror target custom_url
	storage="$(uci -q get concord.config.core_storage || echo tmpfs)"
	path="$(concord_resolve_binary)"
	mirror="$(uci -q get concord.config.core_mirror || echo '')"
	custom_url="$1"
	target="$(detect_target)"

	if [ -z "$target" ]; then
		concord_log "Core" "Unsupported CPU architecture: $(uname -m)"
		echo "Unsupported CPU architecture: $(uname -m)" >&2
		exit 1
	fi

	# Guard flash space when installing to persistent overlay
	if [ "$storage" = "persistent" ]; then
		local overlay_kb
		overlay_kb="$(get_overlay_free_kb)"
		if [ -n "$overlay_kb" ] && [ "$overlay_kb" -lt 36000 ] && [ -z "$custom_url" ]; then
			concord_log "Core" "Warning: /overlay free space (${overlay_kb} KB) is below 36 MB for full musl binary; consider tmpfs mode or lite build."
		fi
	fi

	mkdir -p "$(dirname "$path")" /tmp/concord/dl

	local dl_url="" sha_url="" asset_name=""
	if [ -n "$custom_url" ]; then
		dl_url="$custom_url"
		asset_name="$(basename "${custom_url%%\?*}")"
	else
		concord_log "Core" "Querying latest Concord release for ${target}..."
		local meta tag
		meta="$(fetch_latest_meta "$mirror")"
		if [ -z "$meta" ]; then
			concord_log "Core" "Failed to fetch release metadata from GitHub."
			echo "Failed to fetch release metadata" >&2
			exit 1
		fi
		# Extract exact .tar.gz URL and SHA256SUMS URL via ucode
		eval "$(printf '%s' "$meta" | ucode -e '
			import { stdin } from "fs";
			function sq(s) { return "'"'"'" + replace("" + (s || ""), "'"'"'", "'"'"'\\'"'"''"'"'") + "'"'"'"; }
			const d = json(stdin.read("all"));
			const target = ARGV[0];
			let tarUrl = "", binUrl = "", shaUrl = "", asset = "", tarAsset = "", binAsset = "";
			function endsWith(s, x) { return length(s) >= length(x) && substr(s, -length(x)) == x; }
			for (let a in (d.assets || [])) {
				if (a.name == "SHA256SUMS") shaUrl = a.browser_download_url;
				if (endsWith(a.name, "-" + target + ".tar.gz")) {
					if (!tarUrl) { tarUrl = a.browser_download_url; tarAsset = a.name; }
				} else if (a.name == target || endsWith(a.name, "-" + target)) {
					if (!binUrl) { binUrl = a.browser_download_url; binAsset = a.name; }
				}
			}
			asset = tarAsset || binAsset;
			printf("tag=%s\ndl_url=%s\nsha_url=%s\nasset_name=%s\n", sq(d.tag_name), sq(tarUrl || binUrl), sq(shaUrl), sq(asset));
		' "$target" 2>/dev/null || true)"

		if [ -z "$dl_url" ]; then
			concord_log "Core" "No release asset found for ${target} in ${GITHUB_REPO} (${tag:-latest})."
			echo "No release asset found for ${target} in ${GITHUB_REPO} (${tag:-latest}); wait for release CI build or upload local binary" >&2
			exit 1
		fi
		if [ -z "$sha_url" ]; then
			concord_log "Core" "Release metadata has no SHA256SUMS asset; refusing unverified download."
			echo "Missing SHA256SUMS asset" >&2
			exit 1
		fi
		concord_log "Core" "Found Concord ${tag:-latest}: ${asset_name}"
	fi

	local final_url
	if [ -n "$custom_url" ]; then
		final_url="$dl_url"
	else
		final_url="$(wrap_url "$dl_url" "$mirror")"
	fi
	local tmp_file="/tmp/concord/dl/download.tmp"
	rm -rf /tmp/concord/dl/*

	concord_log "Core" "Downloading from ${final_url}..."
	if ! curl -fL --retry 2 --connect-timeout 15 --max-time 300 -o "$tmp_file" "$final_url"; then
		concord_log "Core" "Download failed: ${final_url}"
		rm -f "$tmp_file"
		exit 1
	fi

	# Official downloads require a verified SHA256 checksum (fail-closed)
	if [ -z "$custom_url" ]; then
		local sha_file="/tmp/concord/dl/SHA256SUMS"
		if ! curl -fsSL --connect-timeout 10 --max-time 30 -o "$sha_file" "$(wrap_url "$sha_url" "$mirror")"; then
			concord_log "Core" "Failed to download SHA256SUMS: ${sha_url}"
			rm -rf /tmp/concord/dl/*
			echo "Failed to download SHA256SUMS" >&2
			exit 1
		fi
		local expected actual
		expected="$(awk -v n="$asset_name" '{ f=$2; sub(/^\*/, "", f); sub(/^.*\//, "", f); if (f == n) { print $1; exit } }' "$sha_file")"
		if [ -z "$expected" ]; then
			concord_log "Core" "No SHA256SUMS entry found for ${asset_name}; refusing unverified download."
			rm -rf /tmp/concord/dl/*
			echo "SHA256SUMS entry not found for ${asset_name}" >&2
			exit 1
		fi
		actual="$(compute_sha256 "$tmp_file" || true)"
		if [ -z "$actual" ]; then
			concord_log "Core" "Neither sha256sum nor ucode-mod-digest is available; refusing unverified official download."
			rm -rf /tmp/concord/dl/*
			echo "sha256 calculator not available" >&2
			exit 1
		fi
		if [ "$expected" != "$actual" ]; then
			concord_log "Core" "SHA256 mismatch! expected=${expected} actual=${actual}"
			rm -rf /tmp/concord/dl/*
			echo "SHA256 checksum mismatch" >&2
			exit 1
		fi
		concord_log "Core" "SHA256 verified (${actual})."
	fi

	install_from_file "$tmp_file" "$path" "${asset_name:-download}" || exit 1
}

is_elf_file() {
	ucode -e 'import { open } from "fs"; const f = open(ARGV[0], "r"); if (!f) exit(1); const b = f.read(4); f.close(); exit(b == "\x7fELF" ? 0 : 1);' "$1" 2>/dev/null
}

install_from_file() {
	local tmp_file="$1"
	local path="$2"
	local label="$3"
	local dest_dir
	dest_dir="$(dirname "$path")"
	local candidate=""
	local tar_list=""

	if tar_list="$(tar -tzf "$tmp_file" 2>/dev/null)" && [ -n "$tar_list" ]; then
		if printf '%s\n' "$tar_list" | grep -qE '(^/|(^|/)\.\.(/|$))'; then
			concord_log "Core" "Refusing to extract archive with unsafe paths (${label})."
			echo "Unsafe paths in archive" >&2
			rm -rf /tmp/concord/dl/*
			return 1
		fi
		tar -xzf "$tmp_file" -C /tmp/concord/dl
		candidate="$(find /tmp/concord/dl -maxdepth 2 -type f \( -name 'concord' -o -name 'concord-*' \) ! -name '*.tar.gz' ! -name '*.tgz' ! -name '*.so*' ! -name 'SHA256SUMS' ! -name 'upload.tmp' ! -name 'download.tmp' | head -n 1)"
		if [ -z "$candidate" ]; then
			concord_log "Core" "Failed to locate concord binary inside archive (${label})."
			echo "Failed to locate concord binary inside archive" >&2
			rm -rf /tmp/concord/dl/*
			return 1
		fi
	elif is_elf_file "$tmp_file"; then
		candidate="$tmp_file"
	elif gzip -dc "$tmp_file" > /tmp/concord/dl/concord.unpacked 2>/dev/null && is_elf_file /tmp/concord/dl/concord.unpacked; then
		candidate="/tmp/concord/dl/concord.unpacked"
	else
		concord_log "Core" "Unsupported file format (${label}): expected Concord ELF binary, .gz, or .tar.gz archive."
		echo "Unsupported file format: expected Concord ELF binary or .tar.gz archive" >&2
		rm -rf /tmp/concord/dl/*
		return 1
	fi

	chmod +x "$candidate"
	local ver
	ver="$(LD_LIBRARY_PATH="$(dirname "$candidate"):/usr/lib:/lib" "$candidate" --version 2>/dev/null | head -n 1 | tr -d '\r\n' || true)"
	if [ -z "$ver" ]; then
		concord_log "Core" "New binary (${label}) failed --version verification (wrong CPU architecture or corrupt binary); keeping existing installation."
		echo "Binary failed --version verification (check CPU architecture)" >&2
		rm -rf /tmp/concord/dl/*
		return 1
	fi

	# Back up the old binary in tmpfs (/tmp/concord/dl/old.bak) so small-flash /overlay never doubles usage
	local backup="/tmp/concord/dl/old.bak"
	local staged="${path}.new.$$"
	local had_old=0
	local stopped_for_swap=0
	if [ -f "$path" ]; then
		if ! cp -p "$path" "$backup"; then
			concord_log "Core" "Failed to back up ${path} to ${backup}."
			echo "Failed to back up existing binary" >&2
			rm -rf /tmp/concord/dl/*
			return 1
		fi
		had_old=1
	fi
	if ! { cp -p "$candidate" "$staged" 2>/dev/null && mv -f "$staged" "$path" 2>/dev/null; }; then
		rm -f "$staged" 2>/dev/null || true
		# Low-flash fallback: stop Concord briefly to release old unlinked inode blocks on /overlay
		if [ "$had_old" = 1 ]; then
			concord_log "Core" "Direct atomic swap failed (likely tight /overlay); performing stop-free-write swap..."
			if [ -f "$PID_FILE_PATH" ] && kill -0 "$(cat "$PID_FILE_PATH" 2>/dev/null)" 2>/dev/null; then
				/etc/init.d/concord stop >/dev/null 2>&1 || true
				stopped_for_swap=1
				sleep 1
			fi
			rm -f "$path" 2>/dev/null || true
			sync 2>/dev/null || true
		fi
		if ! { cp -p "$candidate" "$staged" && mv -f "$staged" "$path"; }; then
			concord_log "Core" "Failed to install new binary at ${path}; rolling back."
			echo "Failed to install binary at ${path} (check free space)" >&2
			rm -f "$staged" 2>/dev/null || true
			if [ "$had_old" = 1 ]; then
				cp -p "$backup" "$path" 2>/dev/null || true
			else
				rm -f "$path" 2>/dev/null || true
			fi
			[ "$stopped_for_swap" = 1 ] && /etc/init.d/concord start >/dev/null 2>&1 || true
			rm -rf /tmp/concord/dl/*
			return 1
		fi
	fi
	if [ "$had_old" = 1 ]; then
		rm -f "$backup"
	fi

	# Also copy companion shared libraries (e.g. Tailscale libtsnet.so) if present
	for so in /tmp/concord/dl/*.so /tmp/concord/dl/*/*.so; do
		[ -f "$so" ] && mv -f "$so" "$dest_dir/" 2>/dev/null || true
	done

	rm -rf /tmp/concord/dl/*
	rm -f /var/run/concord/core_caps.json 2>/dev/null || true
	[ "$stopped_for_swap" = 1 ] && /etc/init.d/concord start >/dev/null 2>&1 || true
	concord_log "Core" "Installed ${ver} to ${path} (${label})."
	echo "$ver"
}

cmd_install_local() {
	local src_file="$1"
	local orig_name="${2:-uploaded-core}"
	local storage path
	storage="$(uci -q get concord.config.core_storage || echo tmpfs)"
	path="$(concord_resolve_binary)"

	case "$src_file" in
		/tmp/*) ;;
		*)
			echo "Refusing local install outside /tmp" >&2
			exit 1
			;;
	esac
	case "$src_file" in
		*..*)
			echo "Invalid upload path" >&2
			exit 1
			;;
	esac
	if [ ! -f "$src_file" ] || [ ! -s "$src_file" ]; then
		rm -f "$src_file" 2>/dev/null || true
		echo "Uploaded file not found or empty" >&2
		exit 1
	fi

	if [ "$storage" = "persistent" ]; then
		local overlay_kb src_kb
		overlay_kb="$(get_overlay_free_kb)"
		src_kb="$(du -k "$src_file" 2>/dev/null | awk '{print $1}')"
		if [ -n "$overlay_kb" ] && [ -n "$src_kb" ] && [ "$overlay_kb" -lt "$src_kb" ]; then
			concord_log "Core" "Warning: /overlay free space (${overlay_kb} KB) may be insufficient for uploaded core (${src_kb} KB)."
		fi
	fi

	mkdir -p "$(dirname "$path")" /tmp/concord/dl
	rm -rf /tmp/concord/dl/*
	local tmp_file="/tmp/concord/dl/upload.tmp"
	if ! mv -f "$src_file" "$tmp_file"; then
		rm -f "$src_file" 2>/dev/null || true
		echo "Failed to stage uploaded file" >&2
		exit 1
	fi

	install_from_file "$tmp_file" "$path" "upload:${orig_name}" || exit 1
}

case "${1:-status}" in
	status)
		cmd_status
		;;
	download)
		cmd_download "$2"
		;;
	install_local)
		cmd_install_local "$2" "$3"
		;;
	*)
		echo "Usage: $0 {status|download [custom_url]|install_local <tmp_file> [name]}" >&2
		exit 1
		;;
esac
