# Ghost for Dopame OS

Dopame OS migration of [Ghost](https://github.com/TryGhost/Ghost) (`6.81.0-rc.0`, pinned upstream commit `f66686e2f4f62f40694551d084a7dbd2663079e3`), running as a local-first publishing platform with SQLite powered by Bun's built-in `bun:sqlite`.

## Status

- **Phase 0 (In Progress)**: Initial Dopame OS (`acdev 1.2.3`) repository skeleton, MIT licensing, CI pipeline, Ghost 6.81 build verification, and `better-sqlite3` -> `bun:sqlite` compatibility shim.

## Local Development

```bash
bun install --frozen-lockfile
acdev check --platform linux
acdev build
```

## License

This project retains the upstream [MIT License](./LICENSE) (Copyright (c) 2013-2026 Ghost Foundation).
