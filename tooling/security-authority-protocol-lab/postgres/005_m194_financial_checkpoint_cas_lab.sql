-- Disposable CI fixture. No owner authentication, signing key, live authority or financial data.
BEGIN;
CREATE SCHEMA negresco_m194_checkpoint_lab;
CREATE TABLE negresco_m194_checkpoint_lab.heads (
  account_id UUID PRIMARY KEY,
  generation BIGINT NOT NULL CHECK (generation BETWEEN 0 AND 1000),
  row_count INTEGER NOT NULL CHECK (row_count BETWEEN 0 AND 1000),
  operation_count INTEGER NOT NULL CHECK (operation_count BETWEEN 0 AND row_count),
  digest BYTEA NOT NULL CHECK (octet_length(digest)=32)
);
CREATE TABLE negresco_m194_checkpoint_lab.receipts (
  account_id UUID NOT NULL REFERENCES negresco_m194_checkpoint_lab.heads(account_id),
  operation_id UUID NOT NULL,
  before_generation BIGINT NOT NULL CHECK (before_generation BETWEEN 0 AND 999),
  before_digest BYTEA NOT NULL CHECK (octet_length(before_digest)=32),
  after_generation BIGINT NOT NULL CHECK (after_generation=before_generation+1),
  after_rows INTEGER NOT NULL CHECK (after_rows BETWEEN 1 AND 1000),
  after_operations INTEGER NOT NULL CHECK (after_operations BETWEEN 0 AND after_rows),
  after_digest BYTEA NOT NULL CHECK (octet_length(after_digest)=32),
  PRIMARY KEY(account_id,operation_id),
  UNIQUE(account_id,after_generation)
);
CREATE FUNCTION negresco_m194_checkpoint_lab.advance_fixture_only(
  p_account UUID,p_operation UUID,p_generation BIGINT,p_before BYTEA,
  p_rows INTEGER,p_operations INTEGER,p_after BYTEA
) RETURNS TEXT LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  h negresco_m194_checkpoint_lab.heads%ROWTYPE;
  r negresco_m194_checkpoint_lab.receipts%ROWTYPE;
BEGIN
  IF p_account IS NULL OR p_operation IS NULL OR p_generation IS NULL
    OR p_generation NOT BETWEEN 0 AND 999 OR p_before IS NULL OR octet_length(p_before)<>32
    OR p_after IS NULL OR octet_length(p_after)<>32 OR p_after=p_before
    OR p_rows IS NULL OR p_rows NOT BETWEEN 1 AND 1000
    OR p_operations IS NULL OR p_operations NOT BETWEEN 0 AND p_rows
    THEN RETURN 'DENY_INVALID'; END IF;
  SELECT * INTO h FROM negresco_m194_checkpoint_lab.heads WHERE account_id=p_account FOR UPDATE;
  IF NOT FOUND THEN RETURN 'DENY_UNKNOWN_ACCOUNT'; END IF;
  SELECT * INTO r FROM negresco_m194_checkpoint_lab.receipts
    WHERE account_id=p_account AND operation_id=p_operation;
  IF FOUND THEN
    IF r.before_generation<>p_generation OR r.before_digest<>p_before
      OR r.after_rows<>p_rows OR r.after_operations<>p_operations OR r.after_digest<>p_after
      THEN RETURN 'DENY_IDENTITY_CONFLICT'; END IF;
    RETURN 'ALREADY_RECORDED_NO_GRANT';
  END IF;
  IF h.generation<>p_generation OR h.digest<>p_before THEN RETURN 'DENY_STALE_HEAD'; END IF;
  IF p_rows<=h.row_count OR p_operations<h.operation_count
    OR p_operations-h.operation_count>p_rows-h.row_count THEN RETURN 'DENY_NON_APPEND'; END IF;
  UPDATE negresco_m194_checkpoint_lab.heads SET generation=h.generation+1,
    row_count=p_rows,operation_count=p_operations,digest=p_after WHERE account_id=p_account;
  INSERT INTO negresco_m194_checkpoint_lab.receipts(account_id,operation_id,before_generation,
    before_digest,after_generation,after_rows,after_operations,after_digest)
    VALUES(p_account,p_operation,p_generation,p_before,p_generation+1,p_rows,p_operations,p_after);
  RETURN 'RECORDED_FIXTURE_ONLY';
END;
$$;
REVOKE ALL ON FUNCTION negresco_m194_checkpoint_lab.advance_fixture_only(UUID,UUID,BIGINT,BYTEA,INTEGER,INTEGER,BYTEA) FROM PUBLIC;
COMMIT;
