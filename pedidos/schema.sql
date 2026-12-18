CREATE TABLE IF NOT EXISTS pedidos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  nome TEXT NOT NULL,
  tipo TEXT,
  ideia TEXT NOT NULL,
  contato TEXT,
  status TEXT NOT NULL DEFAULT 'novo',
  nota TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_pedidos_criado ON pedidos (criado_em DESC);
