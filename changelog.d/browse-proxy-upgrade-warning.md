### Fixed

- Browse no longer refuses the first post-upgrade command when an older plain macOS/Windows daemon meets `BROWSE_PROXY_URL=direct`; that narrow upgrade case restarts instead, while custom proxy, headed, public-only and already-direct daemons still refuse rather than being replaced silently. The warning for an unparseable proxy variable now says Chromium follows the system proxy settings on macOS/Windows instead of incorrectly claiming a direct connection (#3454).
