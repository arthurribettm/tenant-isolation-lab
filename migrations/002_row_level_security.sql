-- The application runs its queries as app_user: no superuser, no BYPASSRLS, not a table owner.
-- Superusers always skip RLS, so querying as the default "postgres" role would make
-- every policy below useless.
create role app_user nologin nosuperuser nobypassrls;

grant select, insert, update, delete on customers, bikes, work_orders to app_user;
-- No grants on tenants or users.

alter table customers   enable row level security;
alter table bikes       enable row level security;
alter table work_orders enable row level security;

alter table customers   force row level security;
alter table bikes       force row level security;
alter table work_orders force row level security;

-- app.tenant_id is set per transaction. When it is missing, the comparison is
-- never true, so no row is visible (fail closed).
create policy tenant_isolation on customers for all to app_user
  using (tenant_id = current_setting('app.tenant_id', true))
  with check (tenant_id = current_setting('app.tenant_id', true));

create policy tenant_isolation on bikes for all to app_user
  using (tenant_id = current_setting('app.tenant_id', true))
  with check (tenant_id = current_setting('app.tenant_id', true));

create policy tenant_isolation on work_orders for all to app_user
  using (tenant_id = current_setting('app.tenant_id', true))
  with check (tenant_id = current_setting('app.tenant_id', true));
