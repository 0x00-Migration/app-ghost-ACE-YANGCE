'use strict';

/**
 * Pure-JS `better-sqlite3` compatibility shim backed by Bun's built-in `bun:sqlite`.
 *
 * Designed as a zero-native-addon drop-in replacement for Ghost 6.81 / Knex 3.3.0 /
 * knex-migrator running under Bun >= 1.4.
 */

const { Database: BunDatabase } = require('bun:sqlite');

const SQLITE_PRIMARY_RESULT_CODES = Object.freeze({
  SQLITE_ERROR: 1,
  SQLITE_INTERNAL: 2,
  SQLITE_PERM: 3,
  SQLITE_ABORT: 4,
  SQLITE_BUSY: 5,
  SQLITE_LOCKED: 6,
  SQLITE_NOMEM: 7,
  SQLITE_READONLY: 8,
  SQLITE_INTERRUPT: 9,
  SQLITE_IOERR: 10,
  SQLITE_CORRUPT: 11,
  SQLITE_NOTFOUND: 12,
  SQLITE_FULL: 13,
  SQLITE_CANTOPEN: 14,
  SQLITE_PROTOCOL: 15,
  SQLITE_EMPTY: 16,
  SQLITE_SCHEMA: 17,
  SQLITE_TOOBIG: 18,
  SQLITE_CONSTRAINT: 19,
  SQLITE_MISMATCH: 20,
  SQLITE_MISUSE: 21,
  SQLITE_NOLFS: 22,
  SQLITE_AUTH: 23,
  SQLITE_FORMAT: 24,
  SQLITE_RANGE: 25,
  SQLITE_NOTADB: 26,
  SQLITE_NOTICE: 27,
  SQLITE_WARNING: 28,
});

const SQLITE_PRIMARY_CODE_BY_ERRNO = Object.freeze(
  Object.fromEntries(
    Object.entries(SQLITE_PRIMARY_RESULT_CODES).map(([name, num]) => [num, name]),
  ),
);

class SqliteError extends Error {
  constructor(message, code, errno, extendedCode, extendedErrno, cause) {
    super(message);
    this.name = 'SqliteError';
    this.code = code;
    this.errno = errno;
    if (extendedCode !== undefined) {
      this.extendedCode = extendedCode;
    }
    if (extendedErrno !== undefined) {
      this.extendedErrno = extendedErrno;
    }
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

/**
 * Resolve a primary SQLite error code name (e.g. 'SQLITE_CONSTRAINT') from an
 * extended code string (e.g. 'SQLITE_CONSTRAINT_UNIQUE') or numeric errno.
 */
function resolvePrimaryCode(code, errno) {
  if (typeof code === 'string') {
    if (Object.prototype.hasOwnProperty.call(SQLITE_PRIMARY_RESULT_CODES, code)) {
      return code;
    }
    for (const primary of Object.keys(SQLITE_PRIMARY_RESULT_CODES)) {
      if (code.startsWith(`${primary}_`)) {
        return primary;
      }
    }
  }
  if (typeof errno === 'number' && Number.isFinite(errno)) {
    const primaryErrno = errno & 0xff;
    if (SQLITE_PRIMARY_CODE_BY_ERRNO[primaryErrno]) {
      return SQLITE_PRIMARY_CODE_BY_ERRNO[primaryErrno];
    }
  }
  return undefined;
}

/**
 * Normalize a bun:sqlite SQLiteError into a mutable SqliteError whose `code`
 * and `errno` use SQLite primary result codes (e.g. 'SQLITE_CONSTRAINT' / 19).
 *
 * NOTE: bun:sqlite attaches non-writable, non-configurable extended `code` and
 * `errno` (such as 2067 for SQLITE_CONSTRAINT_UNIQUE), which both prevents
 * in-place mutation and bypasses Ghost's `better-sqlite3-patches.js` check
 * (`err.errno === undefined`). Constructing a fresh SqliteError resolves both.
 */
function normalizeSqliteError(err) {
  if (!err || typeof err !== 'object') {
    return err;
  }
  if (err instanceof SqliteError) {
    return err;
  }

  const rawCode = typeof err.code === 'string' ? err.code : undefined;
  const rawErrno = typeof err.errno === 'number' ? err.errno : undefined;
  const isSqlite =
    err.name === 'SQLiteError' ||
    err.name === 'SqliteError' ||
    (rawCode !== undefined && rawCode.startsWith('SQLITE_'));

  if (!isSqlite) {
    return err;
  }

  const primaryCode = resolvePrimaryCode(rawCode, rawErrno) || rawCode || 'SQLITE_ERROR';
  const primaryErrno =
    SQLITE_PRIMARY_RESULT_CODES[primaryCode] ??
    (rawErrno !== undefined ? rawErrno & 0xff : SQLITE_PRIMARY_RESULT_CODES.SQLITE_ERROR);

  const normalized = new SqliteError(
    err.message || primaryCode,
    primaryCode,
    primaryErrno,
    rawCode,
    rawErrno,
    err,
  );
  if (err.stack) {
    normalized.stack = err.stack;
  }
  return normalized;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  if (
    Array.isArray(value) ||
    ArrayBuffer.isView(value) ||
    value instanceof ArrayBuffer ||
    value instanceof Date
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function coerceBindingValue(value) {
  if (value === undefined) {
    return null;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  if (value instanceof Date) {
    return value.valueOf();
  }
  return value;
}

/**
 * Normalize better-sqlite3 / Knex binding arguments into bun:sqlite argument list.
 *
 * better-sqlite3 accepts:
 *  - no args: () -> []
 *  - single array (Knex style): ([a, b, c]) -> [a, b, c]
 *  - single plain object (named params): ({ id: 1 }) -> [{ id: 1 }]
 *  - variadic positional args (and nested arrays): (a, [b, c]) -> [a, b, c]
 */
function normalizeBindArgs(boundArgs, callArgs) {
  const combined =
    boundArgs && boundArgs.length > 0 ? boundArgs.concat(callArgs) : callArgs;

  if (combined.length === 0) {
    return [];
  }

  if (combined.length === 1 && isPlainObject(combined[0])) {
    const obj = combined[0];
    const coerced = {};
    for (const [key, val] of Object.entries(obj)) {
      coerced[key] = coerceBindingValue(val);
    }
    return [coerced];
  }

  const flattened = [];
  for (const arg of combined) {
    if (Array.isArray(arg)) {
      for (const item of arg) {
        flattened.push(coerceBindingValue(item));
      }
    } else if (isPlainObject(arg)) {
      const coerced = {};
      for (const [key, val] of Object.entries(arg)) {
        coerced[key] = coerceBindingValue(val);
      }
      flattened.push(coerced);
    } else {
      flattened.push(coerceBindingValue(arg));
    }
  }
  return flattened;
}

const stmtFinalizer =
  typeof FinalizationRegistry === 'function'
    ? new FinalizationRegistry((rawStmt) => {
        try {
          rawStmt.finalize();
        } catch {
          // ignore already-finalized or closed database errors during GC
        }
      })
    : null;

class Statement {
  constructor(database, sql) {
    this.database = database;
    this.source = String(sql);
    this._raw = false;
    this._pluck = false;
    this._expand = false;
    this._safeIntegers = database._defaultSafeIntegers;
    this._boundArgs = null;
    this._finalized = false;
    this._busy = false;

    try {
      this._stmt = database._db.prepare(this.source);
    } catch (err) {
      throw normalizeSqliteError(err);
    }

    this._ref = typeof WeakRef === 'function' ? new WeakRef(this) : null;
    database._trackStatement(this);
    if (stmtFinalizer) {
      stmtFinalizer.register(this, this._stmt, this);
    }
  }

  get reader() {
    this._ensureOpen();
    return this._stmt.columnNames.length > 0;
  }

  get readonly() {
    return this.reader;
  }

  get busy() {
    return this._busy;
  }

  _ensureOpen() {
    if (!this.database._open) {
      throw new TypeError('The database connection is not open');
    }
    if (this._finalized) {
      this._stmt = this.database._db.prepare(this.source);
      this._finalized = false;
      if (stmtFinalizer) {
        stmtFinalizer.register(this, this._stmt, this);
      }
    }
  }

  raw(toggle = true) {
    if (typeof toggle !== 'boolean') {
      throw new TypeError('Expected first argument to be a boolean');
    }
    this._raw = toggle;
    if (toggle) {
      this._pluck = false;
      this._expand = false;
    }
    return this;
  }

  pluck(toggle = true) {
    if (typeof toggle !== 'boolean') {
      throw new TypeError('Expected first argument to be a boolean');
    }
    this._pluck = toggle;
    if (toggle) {
      this._raw = false;
      this._expand = false;
    }
    return this;
  }

  expand(toggle = true) {
    if (typeof toggle !== 'boolean') {
      throw new TypeError('Expected first argument to be a boolean');
    }
    this._expand = toggle;
    if (toggle) {
      this._raw = false;
      this._pluck = false;
    }
    return this;
  }

  safeIntegers(toggle = true) {
    if (typeof toggle !== 'boolean') {
      throw new TypeError('Expected first argument to be a boolean');
    }
    this._safeIntegers = toggle;
    return this;
  }

  bind(...args) {
    if (this._boundArgs !== null) {
      throw new TypeError('The bind() method can only be invoked once per statement object');
    }
    this._boundArgs = args;
    return this;
  }

  columns() {
    this._ensureOpen();
    return this._stmt.columnNames.map((name) => ({
      name,
      column: name,
      table: null,
      database: null,
      type: null,
    }));
  }

  run(...args) {
    this._ensureOpen();
    const params = normalizeBindArgs(this._boundArgs, args);
    if (this.database._verbose) {
      this.database._verbose(this.source);
    }
    try {
      const res = this._stmt.run(...params);
      const changes = res && typeof res.changes === 'number' ? res.changes : 0;
      const lastInsertRowid =
        res && res.lastInsertRowid !== undefined ? res.lastInsertRowid : 0;
      return { changes, lastInsertRowid };
    } catch (err) {
      throw normalizeSqliteError(err);
    }
  }

  get(...args) {
    this._ensureOpen();
    const params = normalizeBindArgs(this._boundArgs, args);
    if (this.database._verbose) {
      this.database._verbose(this.source);
    }
    try {
      if (this._raw) {
        const rows = this._stmt.values(...params);
        return rows.length > 0 ? rows[0] : undefined;
      }
      if (this._pluck) {
        const rows = this._stmt.values(...params);
        return rows.length > 0 ? rows[0][0] : undefined;
      }
      const row = this._stmt.get(...params);
      return row === null ? undefined : row;
    } catch (err) {
      throw normalizeSqliteError(err);
    }
  }

  all(...args) {
    this._ensureOpen();
    const params = normalizeBindArgs(this._boundArgs, args);
    if (this.database._verbose) {
      this.database._verbose(this.source);
    }
    try {
      if (this._raw) {
        return this._stmt.values(...params);
      }
      if (this._pluck) {
        return this._stmt.values(...params).map((row) => row[0]);
      }
      return this._stmt.all(...params);
    } catch (err) {
      throw normalizeSqliteError(err);
    }
  }

  *iterate(...args) {
    const rows = this.all(...args);
    this._busy = true;
    try {
      for (const row of rows) {
        yield row;
      }
    } finally {
      this._busy = false;
    }
  }

  finalize() {
    if (this._finalized) {
      return;
    }
    this._finalized = true;
    if (stmtFinalizer) {
      stmtFinalizer.unregister(this);
    }
    this.database._untrackStatement(this);
    try {
      this._stmt.finalize();
    } catch {
      // ignore errors if already finalized or db closed
    }
  }
}

function Database(filename, options) {
  if (!(this instanceof Database)) {
    return new Database(filename, options);
  }

  const opts = options && typeof options === 'object' ? options : {};
  const isMemory = !filename || filename === ':memory:';
  const target = isMemory ? ':memory:' : String(filename);
  const readonly = Boolean(opts.readonly);
  const fileMustExist = Boolean(opts.fileMustExist);
  const timeout = typeof opts.timeout === 'number' ? opts.timeout : 5000;

  this.name = target;
  this.memory = isMemory;
  this.readonly = readonly;
  this._open = false;
  this._verbose = typeof opts.verbose === 'function' ? opts.verbose : null;
  this._defaultSafeIntegers = false;
  this._statements = new Set();

  const bunOpts = {};
  if (readonly) {
    bunOpts.readonly = true;
    bunOpts.create = false;
  } else {
    bunOpts.readwrite = true;
    bunOpts.create = !fileMustExist;
  }

  try {
    this._db = new BunDatabase(target, bunOpts);
    this._open = true;
    if (timeout > 0) {
      try {
        this._db.run(`PRAGMA busy_timeout = ${Math.trunc(timeout)}`);
      } catch {
        // ignore if unsupported in readonly/special modes
      }
    }
  } catch (err) {
    throw normalizeSqliteError(err);
  }
}

Object.defineProperty(Database.prototype, 'open', {
  enumerable: true,
  get() {
    return this._open;
  },
});

Object.defineProperty(Database.prototype, 'inTransaction', {
  enumerable: true,
  get() {
    return this._open ? Boolean(this._db.inTransaction) : false;
  },
});

Database.prototype._trackStatement = function _trackStatement(stmt) {
  if (stmt._ref) {
    this._statements.add(stmt._ref);
    if (this._statements.size > 512) {
      for (const ref of this._statements) {
        if (!ref.deref()) {
          this._statements.delete(ref);
        }
      }
    }
  } else {
    this._statements.add(stmt);
  }
};

Database.prototype._untrackStatement = function _untrackStatement(stmt) {
  if (stmt._ref) {
    this._statements.delete(stmt._ref);
  } else {
    this._statements.delete(stmt);
  }
};

Database.prototype._finalizeTrackedStatements = function _finalizeTrackedStatements() {
  for (const entry of Array.from(this._statements)) {
    const stmt = entry && typeof entry.deref === 'function' ? entry.deref() : entry;
    if (stmt && !stmt._finalized) {
      stmt.finalize();
    }
  }
  this._statements.clear();
};

Database.prototype.prepare = function prepare(sql) {
  if (!this._open) {
    throw new TypeError('The database connection is not open');
  }
  return new Statement(this, sql);
};

Database.prototype.exec = function exec(sql) {
  if (!this._open) {
    throw new TypeError('The database connection is not open');
  }
  const source = String(sql);
  if (this._verbose) {
    this._verbose(source);
  }
  try {
    this._db.exec(source);
    return this;
  } catch (err) {
    throw normalizeSqliteError(err);
  }
};

Database.prototype.pragma = function pragma(source, options) {
  if (!this._open) {
    throw new TypeError('The database connection is not open');
  }
  const simple = Boolean(options && options.simple);
  const cleaned = String(source)
    .trim()
    .replace(/^PRAGMA\s+/i, '')
    .replace(/;+\s*$/, '');
  const sql = `PRAGMA ${cleaned}`;
  if (this._verbose) {
    this._verbose(sql);
  }

  let stmt;
  try {
    stmt = this._db.prepare(sql);
    if (stmt.columnNames.length === 0) {
      stmt.run();
      return simple ? undefined : [];
    }
    const rows = stmt.all();
    if (simple) {
      if (rows.length === 0) {
        return undefined;
      }
      const firstRow = rows[0];
      const keys = Object.keys(firstRow);
      return keys.length > 0 ? firstRow[keys[0]] : undefined;
    }
    return rows;
  } catch (err) {
    throw normalizeSqliteError(err);
  } finally {
    if (stmt) {
      try {
        stmt.finalize();
      } catch {
        // ignore
      }
    }
  }
};

Database.prototype.transaction = function transaction(fn) {
  if (typeof fn !== 'function') {
    throw new TypeError('Expected first argument to be a function');
  }
  const self = this;

  const wrapMode = (mode) => {
    const inner = self._db.transaction(fn);
    const runner = mode ? inner[mode] : inner;
    return function runTransaction(...args) {
      if (!self._open) {
        throw new TypeError('The database connection is not open');
      }
      try {
        return runner(...args);
      } catch (err) {
        throw normalizeSqliteError(err);
      }
    };
  };

  const defaultFn = wrapMode(null);
  defaultFn.default = defaultFn;
  defaultFn.deferred = wrapMode('deferred');
  defaultFn.immediate = wrapMode('immediate');
  defaultFn.exclusive = wrapMode('exclusive');
  return defaultFn;
};

Database.prototype.defaultSafeIntegers = function defaultSafeIntegers(toggle = true) {
  if (typeof toggle !== 'boolean') {
    throw new TypeError('Expected first argument to be a boolean');
  }
  this._defaultSafeIntegers = toggle;
  return this;
};

Database.prototype.unsafeMode = function unsafeMode() {
  return this;
};

Database.prototype.serialize = function serialize() {
  if (!this._open) {
    throw new TypeError('The database connection is not open');
  }
  try {
    return Buffer.from(this._db.serialize());
  } catch (err) {
    throw normalizeSqliteError(err);
  }
};

Database.prototype.close = function close() {
  if (!this._open) {
    return this;
  }
  this._finalizeTrackedStatements();
  try {
    this._db.close(false);
  } catch (err) {
    throw normalizeSqliteError(err);
  } finally {
    this._open = false;
  }
  return this;
};

Database.SqliteError = SqliteError;
Database.SQLITE_PRIMARY_RESULT_CODES = SQLITE_PRIMARY_RESULT_CODES;
Database.normalizeSqliteError = normalizeSqliteError;
Database.default = Database;

module.exports = Database;
