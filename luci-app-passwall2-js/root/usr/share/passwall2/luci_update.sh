#!/bin/sh
CONFIG=passwall2
dir="$1"
status="$2"
manager="$3"
force="$4"

acl_file="/usr/share/rpcd/acl.d/luci-app-${CONFIG}.json"
acl_md5_before=$(md5sum "$acl_file" 2>/dev/null | awk '{print $1}')

[ "$manager" = apk ] && extension=apk || extension=ipk
set -- "$dir/${CONFIG}.${extension}" "$dir/luci-app-${CONFIG}.${extension}"
for package in "$dir"/luci-i18n-${CONFIG}-*.${extension}; do
	[ -f "$package" ] && set -- "$@" "$package"
done

# Releases before the package split shipped the core scripts inside
# luci-app-passwall2. When the core package is not installed yet, its files
# are still owned by the old luci-app-passwall2 and must be taken over.
migrate=0
if [ "$manager" = apk ]; then
	apk info -e "${CONFIG}" >/dev/null 2>&1 || migrate=1
else
	[ -s "/usr/lib/opkg/info/${CONFIG}.control" ] || migrate=1
fi

if [ "$manager" = apk ]; then
	extra=""
	[ "$force" = 1 ] && extra="--force-reinstall --force-overwrite"
	[ "$force" != 1 ] && [ "$migrate" = 1 ] && extra="--force-overwrite"
	apk add --allow-untrusted $extra "$@"
	result=$?
else
	extra=""
	[ "$force" = 1 ] && extra="--force-reinstall"
	[ "$migrate" = 1 ] && extra="$extra --force-overwrite"
	opkg install $extra "$@"
	result=$?
fi

rm -rf "$dir"
if [ "$result" = 0 ]; then
	rm -f "/tmp/etc/${CONFIG}_tmp/${CONFIG}_version" /tmp/luci-indexcache /tmp/luci-indexcache.*
	acl_md5_after=$(md5sum "$acl_file" 2>/dev/null | awk '{print $1}')
	# rpcd only reads ACL definitions at startup. Restart it only when the ACL
	# file actually changed, so in-place updates no longer drop the web session.
	if [ "$acl_md5_before" != "$acl_md5_after" ] && [ -x /etc/init.d/rpcd ]; then
		/etc/init.d/rpcd restart >/dev/null 2>&1
	fi
	if [ -x /etc/init.d/uhttpd ]; then
		/etc/init.d/uhttpd reload >/dev/null 2>&1
	fi
fi
[ "$result" = 0 ] && echo '{"code":0}' > "$status" || echo '{"code":1}' > "$status"
(sleep 60; rm -f "$status") >/dev/null 2>&1 &
