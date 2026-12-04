import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Database = require('../src/shims/better-sqlite3/index.js');

function makeTempDbPath(prefix: string): { dir: string; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ghost-shim-${prefix}-`));
  return { dir, dbPath: path.join(dir, 'test.db') };
}

describe('better-sqlite3 -> bun:sqlite shim (core API)', () => {
  test('supports constructor options (memory, file, fileMustExist, readonly)', () => {
    const mem = new Database(':memory:');
    expect(mem.open).toBe(true);
    expect(mem.memory).toBe(true);
    expect(mem.readonly).toBe(false);
    mem.close();
    expect(mem.open).toBe(false);

    const { dir, dbPath } = makeTempDbPath('opts');
    try {
      expect(() => new Database(dbPath, { fileMustExist: true })).toThrow();
      try {
        new Database(dbPath, { fileMustExist: true });
      } catch (err: any) {
        expect(err.code).toBe('SQLITE_CANTOPEN');
        expect(err.errno).toBe(14);
      }

      const rw = new Database(dbPath);
      rw.exec('CREATE TABLE items (id INTEGER PRIMARY KEY, title TEXT)');
      rw.prepare('INSERT INTO items (title) VALUES (?)').run('hello');
      rw.close();

      const ro = new Database(dbPath, { readonly: true, fileMustExist: true });
      expect(ro.readonly).toBe(true);
      expect(ro.prepare('SELECT title FROM items').get()).toEqual({ title: 'hello' });
      try {
        ro.prepare('INSERT INTO items (title) VALUES (?)').run('blocked');
        throw new Error('expected readonly error');
      } catch (err: any) {
        expect(err.code).toBe('SQLITE_READONLY');
        expect(err.errno).toBe(8);
      }
      ro.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('supports pragma() in standard and simple modes', () => {
    const db = new Database(':memory:');
    try {
      db.pragma('foreign_keys = ON');
      expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
      expect(db.pragma('foreign_keys')).toEqual([{ foreign_keys: 1 }]);

      db.pragma('foreign_keys = OFF');
      expect(db.pragma('foreign_keys', { simple: true })).toBe(0);
    } finally {
      db.close();
    }
  });

  test('exposes statement.reader, raw(), pluck(), bind(), columns(), iterate()', () => {
    const db = new Database(':memory:');
    try {
      db.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)');

      const insertStmt = db.prepare('INSERT INTO notes (body) VALUES (?)');
      expect(insertStmt.reader).toBe(false);
      expect(insertStmt.readonly).toBe(false);

      const r1 = insertStmt.run(['first']);
      expect(r1).toEqual({ changes: 1, lastInsertRowid: 1 });
      const r2 = insertStmt.run('second');
      expect(r2).toEqual({ changes: 1, lastInsertRowid: 2 });

      const selectStmt = db.prepare('SELECT id, body FROM notes ORDER BY id ASC');
      expect(selectStmt.reader).toBe(true);
      expect(selectStmt.columns().map((c: any) => c.name)).toEqual(['id', 'body']);

      expect(selectStmt.all()).toEqual([
        { id: 1, body: 'first' },
        { id: 2, body: 'second' },
      ]);
      expect(selectStmt.raw(true).all()).toEqual([
        [1, 'first'],
        [2, 'second'],
      ]);
      expect(selectStmt.pluck(true).all()).toEqual([1, 2]);
      expect(selectStmt.raw(false).pluck(false).get()).toEqual({ id: 1, body: 'first' });

      const bound = db.prepare('SELECT body FROM notes WHERE id = ?').bind(2);
      expect(bound.pluck(true).get()).toBe('second');

      const missing = db.prepare('SELECT body FROM notes WHERE id = ?').get([999]);
      expect(missing).toBeUndefined();

      const iterated = Array.from(db.prepare('SELECT id FROM notes ORDER BY id').pluck(true).iterate());
      expect(iterated).toEqual([1, 2]);

      const returningStmt = db.prepare('INSERT INTO notes (body) VALUES (?) RETURNING id, body');
      expect(returningStmt.reader).toBe(true);
      expect(returningStmt.get(['third'])).toEqual({ id: 3, body: 'third' });
    } finally {
      db.close();
    }
  });

  test('supports BigInt binding (INTEGER affinity in TEXT columns) and named params', () => {
    const db = new Database(':memory:');
    try {
      db.exec('CREATE TABLE metrics (id INTEGER PRIMARY KEY, label TEXT, count INTEGER)');
      db.prepare('INSERT INTO metrics (label, count) VALUES (?, ?)').run([500n, 42n]);
      db.prepare('INSERT INTO metrics (label, count) VALUES (:label, :count)').run({
        label: 'named',
        count: 99n,
      });

      const rows = db.prepare('SELECT label, count FROM metrics ORDER BY id').all();
      expect(rows).toEqual([
        { label: '500', count: 42 },
        { label: 'named', count: 99 },
      ]);
    } finally {
      db.close();
    }
  });

  test('normalizes extended SQLiteError codes/errno to primary codes (Ghost compatible)', () => {
    const db = new Database(':memory:');
    try {
      db.pragma('foreign_keys = ON');
      db.exec(`
        CREATE TABLE parents (id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL);
        CREATE TABLE children (
          id INTEGER PRIMARY KEY,
          parent_id INTEGER NOT NULL REFERENCES parents(id)
        );
      `);
      db.prepare('INSERT INTO parents (slug) VALUES (?)').run(['alpha']);

      // UNIQUE constraint violation (extended 2067 / SQLITE_CONSTRAINT_UNIQUE -> 19 / SQLITE_CONSTRAINT)
      try {
        db.prepare('INSERT INTO parents (slug) VALUES (?)').run(['alpha']);
        throw new Error('expected unique error');
      } catch (err: any) {
        expect(err).toBeInstanceOf(Database.SqliteError);
        expect(err.code).toBe('SQLITE_CONSTRAINT');
        expect(err.errno).toBe(19);
        expect(err.extendedCode).toBe('SQLITE_CONSTRAINT_UNIQUE');
        expect(err.extendedErrno).toBe(2067);
        // Must remain mutable so downstream error handlers never hit readonly property TypeError
        err.code = 'SQLITE_CONSTRAINT';
        err.errno = 19;
      }

      // NOT NULL constraint violation
      try {
        db.prepare('INSERT INTO parents (slug) VALUES (?)').run([null]);
        throw new Error('expected not null error');
      } catch (err: any) {
        expect(err.code).toBe('SQLITE_CONSTRAINT');
        expect(err.errno).toBe(19);
      }

      // FOREIGN KEY constraint violation
      try {
        db.prepare('INSERT INTO children (parent_id) VALUES (?)').run([9999]);
        throw new Error('expected fk error');
      } catch (err: any) {
        expect(err.code).toBe('SQLITE_CONSTRAINT');
        expect(err.errno).toBe(19);
      }

      // Unknown column -> SQLITE_ERROR / errno 1
      try {
        db.prepare('SELECT nonexistent_col FROM parents').all();
        throw new Error('expected no such column error');
      } catch (err: any) {
        expect(err.code).toBe('SQLITE_ERROR');
        expect(err.errno).toBe(1);
      }
    } finally {
      db.close();
    }
  });

  test('supports transaction() commit and rollback and clean close() without lock residue', () => {
    const { dir, dbPath } = makeTempDbPath('tx');
    try {
      const db = new Database(dbPath);
      db.exec('CREATE TABLE ledger (id INTEGER PRIMARY KEY, entry TEXT UNIQUE NOT NULL)');
      const insert = db.prepare('INSERT INTO ledger (entry) VALUES (?)');

      const insertMany = db.transaction((entries: string[]) => {
        for (const e of entries) {
          insert.run([e]);
        }
        return entries.length;
      });

      expect(insertMany(['a', 'b'])).toBe(2);
      expect(db.prepare('SELECT COUNT(*) FROM ledger').pluck(true).get()).toBe(2);

      // Should roll back 'c' when duplicate 'a' throws
      expect(() => insertMany.immediate(['c', 'a'])).toThrow();
      expect(db.prepare('SELECT entry FROM ledger ORDER BY id').pluck(true).all()).toEqual([
        'a',
        'b',
      ]);

      // Close with unfinalized statements still in scope and reopen cleanly
      const dangling = db.prepare('SELECT * FROM ledger');
      expect(dangling.all().length).toBe(2);
      db.close();
      expect(db.open).toBe(false);

      const reopened = new Database(dbPath, { fileMustExist: true });
      expect(reopened.prepare('SELECT COUNT(*) FROM ledger').pluck(true).get()).toBe(2);
      reopened.exec('DROP TABLE ledger');
      reopened.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

// Integration test with real Knex + Ghost's better-sqlite3-patches when upstream is installed
const upstreamKnexPath = path.resolve(
  import.meta.dir,
  '../upstream/ghost/node_modules/knex/knex.js',
);
const upstreamPatchesPath = path.resolve(
  import.meta.dir,
  '../upstream/ghost/core/server/data/db/better-sqlite3-patches.js',
);

const hasUpstreamKnex =
  fs.existsSync(upstreamKnexPath) && fs.existsSync(upstreamPatchesPath);

describe.if(hasUpstreamKnex)('Knex + Ghost better-sqlite3-patches + bun:sqlite shim', () => {
  test('runs schema DDL, pragma, IN (?) expansion, BigInt, unique error, transactions, and destroy', async () => {
    const { dir, dbPath } = makeTempDbPath('knex');
    const knex = require(upstreamKnexPath);
    const BetterSqlite3Client = require(
      path.resolve(
        import.meta.dir,
        '../upstream/ghost/node_modules/knex/lib/dialects/better-sqlite3/index.js',
      ),
    );
    const patches = require(upstreamPatchesPath);

    // Point Knex better-sqlite3 dialect directly at our bun:sqlite shim
    const origDriver = BetterSqlite3Client.prototype._driver;
    BetterSqlite3Client.prototype._driver = () => Database;
    patches.applyBetterSqlite3Patches();

    const db = knex({
      client: 'better-sqlite3',
      connection: { filename: dbPath },
      useNullAsDefault: true,
      pool: {
        afterCreate(conn: any, cb: (err: null, c: any) => void) {
          conn.pragma('foreign_keys = ON');
          cb(null, conn);
        },
      },
    });

    try {
      const fk = await db.raw('PRAGMA foreign_keys');
      expect(fk[0].foreign_keys).toBe(1);

      await db.schema.createTable('posts', (t: any) => {
        t.increments('id').primary();
        t.string('slug').notNullable().unique();
        t.text('meta_num');
        t.integer('views').defaultTo(0);
      });

      await db('posts').insert([
        { slug: 'post-1', meta_num: 500, views: 10 },
        { slug: 'post-2', meta_num: 600, views: 20 },
        { slug: 'post-3', meta_num: 700, views: 30 },
      ]);

      // Verify BigInt formatting kept TEXT column integer without .0
      const p1 = await db('posts').where({ slug: 'post-1' }).first();
      expect(p1.meta_num).toBe('500');
      expect(p1.views).toBe(10);

      // Verify Ghost's IN (?) array binding expansion
      const expanded = await db.raw('SELECT slug FROM posts WHERE slug IN (?) ORDER BY slug', [
        ['post-1', 'post-3'],
      ]);
      expect(expanded.map((r: any) => r.slug)).toEqual(['post-1', 'post-3']);

      // Verify UNIQUE constraint normalized error through Knex + Ghost patches
      let caught: any;
      try {
        await db('posts').insert({ slug: 'post-1', meta_num: 999 });
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeDefined();
      expect(caught.code).toBe('SQLITE_CONSTRAINT');
      expect(caught.errno).toBe(19);

      // Verify transaction commit and rollback
      await db.transaction(async (trx: any) => {
        await trx('posts').insert({ slug: 'post-tx-ok', meta_num: 1 });
      });
      let txErr: any;
      try {
        await db.transaction(async (trx: any) => {
          await trx('posts').insert({ slug: 'post-tx-rollback', meta_num: 2 });
          throw new Error('force rollback');
        });
      } catch (err) {
        txErr = err;
      }
      expect(txErr).toBeDefined();
      expect(txErr.message).toBe('force rollback');

      const slugs = (await db('posts').select('slug').orderBy('slug')).map((r: any) => r.slug);
      expect(slugs).toEqual(['post-1', 'post-2', 'post-3', 'post-tx-ok']);
    } finally {
      await db.destroy();
      BetterSqlite3Client.prototype._driver = origDriver;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
