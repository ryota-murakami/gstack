### Fixed

- Pregate's `env.kv` secret scan no longer flags a one-line JavaScript or TypeScript template key built only from property reads and fixed key text, such as `` `${over.day}|${over.groomerId}|over_tough|` ``. Templates whose slots can hide a literal or whose fixed text is secret-shaped still report, keeping the fail-closed audit cases covered (#4287).
