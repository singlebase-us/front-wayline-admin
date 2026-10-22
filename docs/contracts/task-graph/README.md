# Task Graph protocol mirror

This directory is a byte-for-byte mirror of the authoritative Task Graph protocol published from `back-wayline-ts/docs/contracts/task-graph/`.

Do not edit the Schema files locally. Update the backend protocol source, then run `pnpm protocol:manifest` and `pnpm protocol:sync` from `back-wayline-ts`. The frontend contract test verifies the exact SHA-256 of each file and requires Schema documentation and examples to remain English ASCII.

