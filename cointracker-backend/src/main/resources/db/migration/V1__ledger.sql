CREATE TABLE accounts (
    username VARCHAR(40) PRIMARY KEY,
    password_hash VARCHAR(60) NOT NULL
);

CREATE TABLE organizations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username VARCHAR(40) NOT NULL REFERENCES accounts(username),
    name VARCHAR_IGNORECASE(80) NOT NULL CHECK (trim(name) <> ''),
    UNIQUE(username, name)
);

CREATE TABLE expenses (
    id UUID PRIMARY KEY,
    org_id BIGINT NOT NULL REFERENCES organizations(id),
    title VARCHAR(100) NOT NULL,
    paise BIGINT NOT NULL CHECK (paise BETWEEN 1 AND 99999999999),
    category VARCHAR(30) NOT NULL CHECK (category IN ('Office','Travel','Food','Bills','Marketing','Salaries','Other')),
    payment VARCHAR(30) NOT NULL CHECK (payment IN ('UPI','Cash','Card','Bank')),
    spent_on DATE NOT NULL,
    note VARCHAR(400) NOT NULL DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deleted BOOLEAN NOT NULL DEFAULT FALSE,
    revision INT NOT NULL DEFAULT 0
);

CREATE INDEX expenses_by_month ON expenses(org_id, deleted, spent_on DESC, created_at DESC);
