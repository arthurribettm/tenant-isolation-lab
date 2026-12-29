-- A small bike workshop SaaS. Every business row belongs to one tenant (shop).

create table tenants (
  id   text primary key,
  name text not null
);

create table users (
  id        text primary key,
  tenant_id text not null references tenants (id),
  role      text not null check (role in ('owner', 'mechanic', 'reception')),
  -- Fake demo token, stored in plain text on purpose. This is NOT real auth.
  api_token text not null unique
);

create table customers (
  tenant_id text not null references tenants (id),
  id        text not null default gen_random_uuid()::text,
  name      text not null,
  phone     text not null,
  primary key (id),
  unique (tenant_id, id)
);

-- Foreign keys include tenant_id. Postgres checks foreign keys without applying
-- Row-Level Security, so a key on customer_id alone would accept another shop's customer.
create table bikes (
  tenant_id   text not null references tenants (id),
  id          text not null default gen_random_uuid()::text,
  customer_id text not null,
  model       text not null,
  color       text not null,
  primary key (id),
  unique (tenant_id, id),
  foreign key (tenant_id, customer_id) references customers (tenant_id, id)
);

create table work_orders (
  tenant_id           text not null references tenants (id),
  id                  text not null default gen_random_uuid()::text,
  bike_id             text not null,
  description         text not null,
  status              text not null default 'open' check (status in ('open', 'in_progress', 'done')),
  price_cents         integer not null check (price_cents >= 0),
  internal_cost_cents integer not null default 0 check (internal_cost_cents >= 0),
  primary key (id),
  unique (tenant_id, id),
  foreign key (tenant_id, bike_id) references bikes (tenant_id, id)
);
