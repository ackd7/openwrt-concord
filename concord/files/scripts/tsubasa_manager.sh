#!/bin/sh
# Tsubasa / Yamabiko binary downloader & local installer for OpenWrt / ImmortalWrt
# Supports official prebuilt linux-arm64 and linux-amd64 tarballs from:
#   - yamabiko:       https://github.com/AFK-in-RL/yamabiko/releases
#   - tsubasa-client: https://github.com/AFK-in-RL/tsubasa/releases

. /etc/concord/scripts/include.sh

ACTION="${1:-status}"
KIND="${2:-yamabiko}"
ARG3="$3"
ARG4="$4"

detect_arch() {
	case "$(uname -m)" in
		aarch64|arm64) echo "linux-arm64" ;;
		x86_64|amd64)  echo "linux-amd64" ;;
		*)             echo "" ;;
	esac
}

resolve_bin_name() {
	case "$1" in
		yamabiko) echo "yamabiko" ;;
		client|tsubasa-client) echo "tsubasa-client" ;;
		*) echo "" ;;
	esac
}

resolve_repo() {
	case "$1" in
		yamabiko) echo "AFK-in-RL/yamabiko" ;;
		client|tsubasa-client) echo "AFK-in-RL/tsubasa" ;;
		*) echo "" ;;
	esac
}

resolve_target_path() {
	local kind="$1"
	local storage path
	storage="$(uci -q get concord.tsubasa.bin_storage || echo tmpfs)"
	if [ "$kind" = "yamabiko" ]; then
		path="$(uci -q get concord.tsubasa.yamabiko_path || true)"
		if [ -z "$path" ]; then
			[ "$storage" = "persistent" ] && path="/usr/bin/yamabiko" || path="/tmp/concord/yamabiko"
		fi
	else
		path="$(uci -q get concord.tsubasa.client_path || true)"
		if [ -z "$path" ]; then
			[ "$storage" = "persistent" ] && path="/usr/bin/tsubasa-client" || path="/tmp/concord/tsubasa-client"
		fi
	fi
	echo "$path"
}

is_safe_path() {
	case "$1" in
		/*) ;;
		*) return 1 ;;
	esac
	case "$1" in
		*..*) return 1 ;;
	esac
	printf '%s\n' "$1" | grep -Eq '^/[A-Za-z0-9._/-]+$'
}

is_elf_file() {
	ucode -e 'import { readfile } from "fs"; const b = readfile(ARGV[0], 4); exit(b != null && length(b) == 4 && ord(substr(b,0,1)) == 127 && substr(b,1,3) == "ELF" ? 0 : 1);' "$1" 2>/dev/null
}

wrap_mirror() {
	local url="$1"
	local mirror
	mirror="$(uci -q get concord.config.core_mirror || true)"
	mirror="${mirror%/}"
	if [ -n "$mirror" ]; then
		echo "${mirror}/${url}"
	else
		echo "$url"
	fi
}

install_verified_binary() {
	local cand="$1"
	local target="$2"
	local bname="$3"

	if ! is_safe_path "$target"; then
		echo "Invalid target path: $target" >&2
		return 1
	fi
	chmod +x "$cand" 2>/dev/null || true
	if ! is_elf_file "$cand"; then
		echo "Uploaded/downloaded file is not a valid ELF binary." >&2
		return 1
	fi
	local ver
	ver="$("$cand" -version </dev/null 2>&1 | head -n 1)"
	if [ -z "$ver" ]; then
		echo "Binary failed -version check (architecture mismatch or corrupted)." >&2
		return 1
	fi

	mkdir -p "$(dirname "$target")"
	local bak="${target}.bak.$$"
	local staged="${target}.new.$$"
	cp -f "$cand" "$staged" || return 1
	chmod 755 "$staged"
	[ -f "$target" ] && cp -f "$target" "$bak" 2>/dev/null || true
	if mv -f "$staged" "$target"; then
		rm -f "$bak"
		concord_log "Tsubasa" "Installed ${bname} -> ${target} (${ver})"
		echo "Installed ${bname}: ${ver}"
		return 0
	fi
	[ -f "$bak" ] && mv -f "$bak" "$target" 2>/dev/null || true
	rm -f "$staged"
	return 1
}

extract_and_install() {
	local archive="$1"
	local kind="$2"
	local orig_name="$3"
	local bname target tmpdir cand
	bname="$(resolve_bin_name "$kind")"
	[ -n "$bname" ] || { echo "Unknown kind: $kind" >&2; return 1; }
	target="$(resolve_target_path "$kind")"
	tmpdir="$(mktemp -d /tmp/concord/tsubasa_inst.XXXXXX)" || return 1

	cand=""
	if is_elf_file "$archive"; then
		cp -f "$archive" "$tmpdir/$bname" && cand="$tmpdir/$bname"
	else
		if tar -xzf "$archive" -C "$tmpdir" 2>/dev/null; then
			cand="$(find "$tmpdir" -type f -name "$bname" | head -n 1)"
			[ -n "$cand" ] || cand="$(find "$tmpdir" -maxdepth 3 -type f | while read -r f; do is_elf_file "$f" && { echo "$f"; break; }; done)"
		elif gzip -dc "$archive" > "$tmpdir/$bname" 2>/dev/null && is_elf_file "$tmpdir/$bname"; then
			cand="$tmpdir/$bname"
		fi
	fi

	if [ -z "$cand" ] || [ ! -f "$cand" ]; then
		rm -rf "$tmpdir"
		echo "Could not locate valid ${bname} ELF binary in ${orig_name:-archive}." >&2
		return 1
	fi

	install_verified_binary "$cand" "$target" "$bname"
	local rc=$?
	rm -rf "$tmpdir"
	return $rc
}

do_download() {
	local kind="$1"
	local custom_url="$2"
	local arch bname repo url tmpfile
	arch="$(detect_arch)"
	[ -n "$arch" ] || { echo "Unsupported CPU architecture: $(uname -m)" >&2; return 1; }
	bname="$(resolve_bin_name "$kind")"
	repo="$(resolve_repo "$kind")"
	[ -n "$bname" ] && [ -n "$repo" ] || { echo "Unknown tsubasa binary kind: $kind" >&2; return 1; }

	mkdir -p /tmp/concord
	tmpfile="$(mktemp /tmp/concord/tsubasa_dl.XXXXXX)" || return 1

	if [ -n "$custom_url" ]; then
		url="$custom_url"
	else
		local api_url rel_json asset_url
		api_url="$(wrap_mirror "https://api.github.com/repos/${repo}/releases/latest")"
		rel_json="$(curl -fsSL --connect-timeout 15 --max-time 30 -H 'Accept: application/vnd.github+json' "$api_url" 2>/dev/null || true)"
		if [ -z "$rel_json" ]; then
			# Fallback direct API if mirror does not proxy api.github.com
			rel_json="$(curl -fsSL --connect-timeout 15 --max-time 30 -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/${repo}/releases/latest" 2>/dev/null || true)"
		fi
		if [ "$kind" = "yamabiko" ]; then
			asset_url="$(printf '%s\n' "$rel_json" | grep -oE "https://github\.com/${repo}/releases/download/[^\"]+yamabiko-[^\"]+-${arch}\.tar\.gz" | grep -v 'panel' | head -n 1)"
		else
			asset_url="$(printf '%s\n' "$rel_json" | grep -oE "https://github\.com/${repo}/releases/download/[^\"]+tsubasa-[^\"]+-${arch}\.tar\.gz" | head -n 1)"
		fi
		if [ -z "$asset_url" ]; then
			rm -f "$tmpfile"
			echo "Failed to resolve latest ${bname} (${arch}) release asset from ${repo}." >&2
			return 1
		fi
		url="$(wrap_mirror "$asset_url")"
	fi

	concord_log "Tsubasa" "Downloading ${bname} from ${url}..."
	if ! curl -fsSL --retry 2 --connect-timeout 15 --max-time 180 -o "$tmpfile" "$url"; then
		rm -f "$tmpfile"
		echo "Download failed: ${url}" >&2
		return 1
	fi

	extract_and_install "$tmpfile" "$kind" "$url"
	local rc=$?
	rm -f "$tmpfile"
	return $rc
}

case "$ACTION" in
	download)
		do_download "$KIND" "$ARG3"
		;;
	install_local)
		if [ -z "$ARG3" ] || [ ! -f "$ARG3" ]; then
			echo "Local upload file not found." >&2
			exit 1
		fi
		extract_and_install "$ARG3" "$KIND" "$ARG4"
		;;
	status)
		for k in yamabiko client; do
			p="$(resolve_target_path "$k")"
			if [ -x "$p" ]; then
				v="$("$p" -version </dev/null 2>&1 | head -n 1)"
				echo "${k}: installed (${p}) ${v}"
			else
				echo "${k}: missing (${p})"
			fi
		done
		;;
	*)
		echo "Usage: $0 {download|install_local|status} [yamabiko|client] [url_or_file] [orig_name]" >&2
		exit 1
		;;
esac
