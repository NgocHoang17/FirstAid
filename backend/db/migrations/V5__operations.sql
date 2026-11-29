-- Preserve existing content. Invalid legacy codes require an explicit correction;
-- do not silently remove or remap articles to another first-aid category.
ALTER TABLE categories ADD CONSTRAINT categories_mobile_code
  CHECK (code ~ '^FA(0[1-9]|1[0-8])$');

ALTER TABLE admin_users ADD COLUMN session_version integer NOT NULL DEFAULT 1;

CREATE TABLE admin_audit_log (
  id uuid PRIMARY KEY,
  actor_id uuid REFERENCES admin_users(id) ON DELETE SET NULL,
  actor_name varchar(100) NOT NULL,
  action varchar(40) NOT NULL,
  resource_type varchar(30) NOT NULL,
  resource_id uuid,
  trace_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_created_idx ON admin_audit_log(created_at DESC, id DESC);
CREATE INDEX admin_audit_resource_idx ON admin_audit_log(resource_type, resource_id);
