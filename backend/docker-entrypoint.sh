#!/bin/sh
# The volume at /data mounts owned by root. Hand it to the app user, then drop root:
# the API itself never runs with root privileges.
set -e
mkdir -p /data
chown -R gi:gi /data
exec setpriv --reuid=gi --regid=gi --init-groups "$@"
