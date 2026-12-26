-- Table for persisted SMD delivery check state (scanned DFP-equivalent units per order row)
CREATE TABLE IF NOT EXISTS smd_leveranscheck_checks (
  order_id TEXT NOT NULL,
  article_number TEXT NOT NULL,
  expected_dfp NUMERIC NOT NULL DEFAULT 0,
  scanned_dfp NUMERIC NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (order_id, article_number)
);
