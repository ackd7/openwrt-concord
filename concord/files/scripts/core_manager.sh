#!/bin/sh
# Concord core binary manager for OpenWrt/ImmortalWrt (tmpfs & persistent modes)

set -e

. /etc/concord/scripts/include.sh

GITHUB_REPO="concord-net/concord"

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
		ver="$("$bin" --version 2>/dev/null | head -n 1 | tr -d '\r\n')"
		size_kb="$(du -k "$bin" 2>/dev/null | awk '{print $1}')"
	fi
	printf '{"installed":%s,"path":"%s","target":"%s","version":"%s","size_kb":%s,"overlay_free_kb":%s,"tmp_free_kb":%s}\n' \
		"$installed" "$bin" "$target" "$ver" "${size_kb:-0}" "${overlay_kb:-0}" "${tmp_kb:-0}"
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
		asset_name="$(basename "$custom_url")"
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
			let tarUrl = "", binUrl = "", shaUrl = "", asset = "";
			for (let a in (d.assets || [])) {
				if (a.name == "SHA256SUMS") shaUrl = a.browser_download_url;
				if (index(a.name, target) >= 0) {
					if (substr(a.name, -7) == ".tar.gz") { tarUrl = a.browser_download_url; asset = a.name; }
					else if (!binUrl) { binUrl = a.browser_download_url; }
				}
			}
			printf("tag=%s\ndl_url=%s\nsha_url=%s\nasset_name=%s\n", sq(d.tag_name), sq(tarUrl || binUrl), sq(shaUrl), sq(asset));
		' "$target" 2>/dev/null || true)"

		if [ -z "$dl_url" ]; then
			concord_log "Core" "No release asset found for ${target}."
			echo "No release asset found for ${target}" >&2
			exit 1
		fi
		concord_log "Core" "Found Concord ${tag:-latest}: ${asset_name}"
	fi

	local final_url
	final_url="$(wrap_url "$dl_url" "$mirror")"
	local tmp_file="/tmp/concord/dl/download.tmp"
	rm -rf /tmp/concord/dl/*

	concord_log "Core" "Downloading from ${final_url}..."
	if ! curl -fL --retry 2 --connect-timeout 15 --max-time 300 -o "$tmp_file" "$final_url"; then
		concord_log "Core" "Download failed: ${final_url}"
		rm -f "$tmp_file"
		exit 1
	fi

	# Optional SHA256 verification when SHA256SUMS is available
	if [ -n "$sha_url" ] && [ -n "$asset_name" ] && command -v sha256sum >/dev/null 2>&1; then
		local sha_file="/tmp/concord/dl/SHA256SUMS"
		if curl -fsSL --connect-timeout 10 --max-time 30 -o "$sha_file" "$(wrap_url "$sha_url" "$mirror")" 2>/dev/null; then
			local expected actual
			expected="$(grep -F "$asset_name" "$sha_file" | head -n 1 | awk '{print $1}')"
			actual="$(sha256sum "$tmp_file" | awk '{print $1}')"
			if [ -n "$expected" ] && [ "$expected" != "$actual" ]; then
				concord_log "Core" "SHA256 mismatch! expected=${expected} actual=${actual}"
				rm -rf /tmp/concord/dl/*
				echo "SHA256 checksum mismatch" >&2
				exit 1
			fi
			concord_log "Core" "SHA256 verified (${actual})."
		fi
	fi

	local dest_dir
	dest_dir="$(dirname "$path")"
	case "$asset_name" in
		*.tar.gz|*.tgz)
			tar -xzf "$tmp_file" -C /tmp/concord/dl
			local extracted
			extracted="$(find /tmp/concord/dl -maxdepth 2 -type f \( -name 'concord' -o -name 'concord-*' \) ! -name '*.tar.gz' ! -name 'SHA256SUMS' | head -n 1)"
			if [ -z "$extracted" ]; then
				concord_log "Core" "Failed to locate concord binary inside archive."
				rm -rf /tmp/concord/dl/*
				exit 1
			fi
			chmod +x "$extracted"
			mv -f "$extracted" "$path"
			# Also copy companion shared libraries (e.g. Tailscale libtsnet.so) if present
			for so in /tmp/concord/dl/*.so /tmp/concord/dl/*/*.so; do
				[ -f "$so" ] && mv -f "$so" "$dest_dir/" 2>/dev/null || true
			done
			;;
		*)
			chmod +x "$tmp_file"
			mv -f "$tmp_file" "$path"
			;;
	esac

	rm -rf /tmp/concord/dl/*

	local ver
	ver="$("$path" --version 2>/dev/null | head -n 1 || true)"
	if [ -z "$ver" ]; then
		concord_log "Core" "Binary at ${path} failed --version verification."
		exit 1
	fi
	concord_log "Core" "Installed ${ver} to ${path}."
	echo "$ver"
}

case "${1:-status}" in
	status)
		cmd_status
		;;
	download)
		cmd_download "$2"
		;;
	*)
		echo "Usage: $0 {status|download [custom_url]}" >&2
		exit 1
		;;
esac
