-- Each migration file runs once, inside the runner's transaction. Never edit a file after it has run
-- anywhere; add 002_*.sql instead.

CREATE TABLE users (
  id            INT IDENTITY(1,1) PRIMARY KEY,
  email         NVARCHAR(255) NOT NULL UNIQUE,
  password_hash NVARCHAR(100) NOT NULL,
  created_at    DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE transactions (
  id          INT IDENTITY(1,1) PRIMARY KEY,
  user_id     INT            NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  txn_date    DATE           NOT NULL,
  description NVARCHAR(200)  NOT NULL,
  amount      DECIMAL(12,2)  NOT NULL, -- exact money math; negative = spending
  category    NVARCHAR(50)   NOT NULL,
  created_at  DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
  updated_at  DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
);

-- Every query filters by user and sorts by date, so index exactly that.
CREATE INDEX IX_transactions_user_date ON transactions (user_id, txn_date DESC);
