### Fixed

- Capy install `--check` now prints a conditional owner action to rebuild a Setup snapshot when the checkout's oldest missing origin commit is over seven days old, while preserving the existing 24-hour lane-facing stale fast-forward signal (#4338).
