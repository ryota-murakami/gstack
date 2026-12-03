### Fixed

- `gstack-autoplan answer --owner-in-thread` now records when the owner answered a plan gate directly in the lane thread, and approval import marks the row `relayed_by: none (owner in lane thread)` instead of treating the lane as a relay (#4331).
