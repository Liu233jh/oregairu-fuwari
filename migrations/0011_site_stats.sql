-- Aggregated, hostname-specific analytics only; no user or visitor identifiers.
CREATE TABLE IF NOT EXISTS site_stats_snapshot (
  host TEXT PRIMARY KEY CHECK(host IN ('preview.oregairu.top','oregairu.top')),
  pageviews INTEGER CHECK(pageviews >= 0),
  visits INTEGER CHECK(visits >= 0),
  window_start TEXT,
  window_end TEXT,
  updated_at INTEGER,
  refresh_after INTEGER NOT NULL DEFAULT 0,
  refresh_nonce TEXT
);
