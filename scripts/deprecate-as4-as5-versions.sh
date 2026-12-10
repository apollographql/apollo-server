#!/bin/bash

# Sets the npm deprecation messages for the Apollo Server v4 and v5 packages
# published from this repo, as of the Apollo Server v6 release (December 10,
# 2026):
#
# - v4 packages are end-of-life (since January 26, 2026). Their old messages
#   told people to upgrade to v5, which is itself deprecated now.
# - v5 packages become deprecated, with end-of-life on June 10, 2027.
# - The 6.0.0-alpha.0 pre-releases are superseded by 6.0.0.
#
# `npm deprecate` only affects versions that exist when it runs, so run this
# again after publishing any further v5 backports (just like
# deprecate-old-versions.sh for v2/v3).
#
# Run with npm credentials that can publish these packages. You must provide a
# one-time password via the OTP env variable (OTP=123456). Like
# deprecate-old-versions.sh, this runs the commands for different packages in
# parallel so that one OTP covers them all; calls that touch the same package
# run one after another, because each `npm deprecate` fetches, edits and PUTs
# the whole packument and concurrent PUTs to one package would clobber each
# other.
#
# Set DRY_RUN=1 to see which versions would change without changing anything.

set -e

if [ -z "$OTP" ] && [ -z "$DRY_RUN" ]; then
  echo "Error: OTP required to run npm deprecation. Set the OTP env var (OTP=123456) and run again, or set DRY_RUN=1."
  exit 1
fi

DOCS=https://www.apollographql.com/docs/apollo-server/previous-versions

AS4_EOL='end-of-life since January 26, 2026'
AS5_DEPRECATED='deprecated and will be end-of-life on June 10, 2027'
SEE="See $DOCS for details."

V5_MESSAGE="Apollo Server v5 is $AS5_DEPRECATED. $SEE"
V5_DOS_MESSAGE="$V5_MESSAGE This version is also vulnerable to a denial of service (DoS) attack; see https://github.com/apollographql/apollo-server/security/advisories/GHSA-mp6q-xf9x-fwf7"

deprecate() {
  local args=()
  if [ -n "$DRY_RUN" ]; then
    args+=(--dry-run)
  else
    args+=("--otp=$OTP")
  fi
  npm deprecate "$1" "$2" "${args[@]}"
}

# The explicit `-0` bounds make the ranges include pre-releases (4.0.0-alpha.0,
# 5.0.0-rc.0, ...) while excluding 6.0.0-alpha.0 from the v5 ranges.

(
  deprecate '@apollo/server@>=4.0.0-0 <5.0.0-0' \
    "Apollo Server v4 is $AS4_EOL. $SEE"
  # 5.0.0 through 5.3.x carry a security advisory; keep that in their message.
  deprecate '@apollo/server@>=5.0.0-0 <5.4.0' "$V5_DOS_MESSAGE"
  deprecate '@apollo/server@>=5.4.0 <6.0.0-0' "$V5_MESSAGE"
  deprecate '@apollo/server@6.0.0-alpha.0' \
    "This pre-release of Apollo Server v6 is superseded by @apollo/server@6.0.0."
) &

(
  deprecate '@apollo/server-integration-testsuite@>=4.0.0-0 <5.0.0-0' \
    "@apollo/server-integration-testsuite v4 is part of Apollo Server v4, which is $AS4_EOL. $SEE"
  deprecate '@apollo/server-integration-testsuite@>=5.0.0-0 <6.0.0-0' \
    "@apollo/server-integration-testsuite v5 is part of Apollo Server v5, which is $AS5_DEPRECATED. $SEE"
  deprecate '@apollo/server-integration-testsuite@6.0.0-alpha.0' \
    "This pre-release of Apollo Server v6 is superseded by @apollo/server-integration-testsuite@6.0.0."
) &

(
  deprecate '@apollo/server-plugin-response-cache@>=4.0.0-0 <5.0.0-0' \
    "@apollo/server-plugin-response-cache v4 is part of Apollo Server v4, which is $AS4_EOL. $SEE"
  deprecate '@apollo/server-plugin-response-cache@>=5.0.0-0 <6.0.0-0' \
    "@apollo/server-plugin-response-cache v5 is part of Apollo Server v5, which is $AS5_DEPRECATED. $SEE"
  deprecate '@apollo/server-plugin-response-cache@6.0.0-alpha.0' \
    "This pre-release of Apollo Server v6 is superseded by @apollo/server-plugin-response-cache@6.0.0."
) &

# @apollo/server-gateway-interface v2 is used by Apollo Server v5 and v6, so
# only v1 (Apollo Server v4) is deprecated. Its old message said v4 "will
# transition to end-of-life".
(
  deprecate '@apollo/server-gateway-interface@>=1.0.0-0 <2.0.0-0' \
    "@apollo/server-gateway-interface v1 is part of Apollo Server v4, which is $AS4_EOL. Apollo Server v5 and v6 use @apollo/server-gateway-interface v2. $SEE"
) &

wait

if [ -z "$DRY_RUN" ]; then
  echo
  echo "Spot check of the new messages:"
  for spec in @apollo/server@4.12.2 @apollo/server@5.3.0 @apollo/server@5.5.4 @apollo/server@6.0.0-alpha.0 \
    @apollo/server-integration-testsuite@5.5.4 @apollo/server-plugin-response-cache@5.0.0 @apollo/server-gateway-interface@1.1.1; do
    echo "$spec: $(npm view "$spec" deprecated)"
  done
fi
