# Migrations

Migrations are pure, ordered transformations. `hexmap migrate` creates a
backup unless `--no-backup` is explicitly selected. Version 1.0.0 is the
current baseline; the registry is present now so future schema releases do not
need an ad-hoc migration mechanism.
