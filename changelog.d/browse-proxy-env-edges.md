### Fixed

- Browse proxy mismatch remedies no longer loop when `BROWSE_PROXY_URL=direct` hides a parseable proxy variable, and the remedy names both variables that must be unset. Slash-less unsupported proxy schemes such as `socks4:` and `ftp:` now warn instead of being mistaken for credentials on an HTTP proxy, and Linux direct-launch logs name the `auto_proxy` and SOCKS variables Chromium would otherwise consume (#3456).
