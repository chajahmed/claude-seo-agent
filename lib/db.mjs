import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './config.mjs';

export function openDb() {
  mkdirSync(join(ROOT, 'data'), { recursive: true });
  const db = new Database(join(ROOT, 'data', 'seo.db'));
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS site_totals (
      date        TEXT PRIMARY KEY,
      clicks      INTEGER NOT NULL,
      impressions INTEGER NOT NULL,
      ctr         REAL NOT NULL,
      position    REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rankings (
      date        TEXT NOT NULL,
      query       TEXT NOT NULL,
      page        TEXT NOT NULL,
      clicks      INTEGER NOT NULL,
      impressions INTEGER NOT NULL,
      ctr         REAL NOT NULL,
      position    REAL NOT NULL,
      PRIMARY KEY (date, query, page)
    );
    CREATE INDEX IF NOT EXISTS idx_rankings_query ON rankings(query, date);
    CREATE INDEX IF NOT EXISTS idx_rankings_page  ON rankings(page, date);

    CREATE TABLE IF NOT EXISTS index_status (
      date             TEXT NOT NULL,
      url              TEXT NOT NULL,
      coverage_state   TEXT,
      indexing_state   TEXT,
      robots_state     TEXT,
      last_crawl       TEXT,
      google_canonical TEXT,
      user_canonical   TEXT,
      PRIMARY KEY (date, url)
    );
    CREATE INDEX IF NOT EXISTS idx_index_url ON index_status(url, date);

    CREATE TABLE IF NOT EXISTS crawl_pages (
      date           TEXT NOT NULL,
      url            TEXT NOT NULL,
      status         INTEGER,
      final_url      TEXT,
      title          TEXT,
      meta_desc      TEXT,
      canonical      TEXT,
      robots_meta    TEXT,
      h1             TEXT,
      h1_count       INTEGER,
      word_count     INTEGER,
      hreflang_count INTEGER,
      internal_links INTEGER,
      images_no_alt  INTEGER,
      schema_types   TEXT,
      response_ms    INTEGER,
      PRIMARY KEY (date, url)
    );

    CREATE TABLE IF NOT EXISTS crawl_links (
      date   TEXT NOT NULL,
      url    TEXT NOT NULL,
      status INTEGER,
      found_on TEXT,
      PRIMARY KEY (date, url)
    );

    CREATE TABLE IF NOT EXISTS psi (
      date        TEXT NOT NULL,
      url         TEXT NOT NULL,
      strategy    TEXT NOT NULL,
      perf_score  INTEGER,
      lcp_ms      INTEGER,
      cls         REAL,
      tbt_ms      INTEGER,
      fcp_ms      INTEGER,
      ttfb_ms     INTEGER,
      field_lcp_ms INTEGER,
      field_inp_ms INTEGER,
      field_cls    REAL,
      PRIMARY KEY (date, url, strategy)
    );

    CREATE TABLE IF NOT EXISTS issues (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      category   TEXT NOT NULL,
      url        TEXT NOT NULL,
      severity   TEXT NOT NULL,
      title      TEXT NOT NULL,
      detail     TEXT,
      priority   REAL DEFAULT 0,
      status     TEXT DEFAULT 'open',
      first_seen TEXT NOT NULL,
      last_seen  TEXT NOT NULL,
      fix_note   TEXT,
      UNIQUE (category, url)
    );

    CREATE TABLE IF NOT EXISTS questions (
      date   TEXT NOT NULL,
      seed   TEXT NOT NULL,
      text   TEXT NOT NULL,
      source TEXT NOT NULL,
      extra  TEXT,
      PRIMARY KEY (text, source)
    );

    CREATE TABLE IF NOT EXISTS topics (
      id      INTEGER PRIMARY KEY AUTOINCREMENT,
      text    TEXT NOT NULL UNIQUE,
      score   REAL DEFAULT 0,
      status  TEXT DEFAULT 'suggested',
      created TEXT NOT NULL,
      note    TEXT
    );

    CREATE TABLE IF NOT EXISTS geo_checks (
      date   TEXT NOT NULL,
      name   TEXT NOT NULL,
      status TEXT NOT NULL,
      detail TEXT,
      PRIMARY KEY (date, name)
    );

    CREATE TABLE IF NOT EXISTS backlinks (
      source_url TEXT PRIMARY KEY,
      target_url TEXT,
      anchor     TEXT,
      domain_rating REAL,
      first_seen TEXT,
      last_seen  TEXT
    );
  `);
  return db;
}

export const today = () => new Date().toISOString().slice(0, 10);
