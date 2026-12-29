-- Fictional data only.
insert into tenants (id, name) values
  ('north', 'North Wheel Workshop'),
  ('south', 'South Spoke Garage');

insert into users (id, tenant_id, role, api_token) values
  ('u_north_owner',     'north', 'owner',     'demo-north-owner'),
  ('u_north_mechanic',  'north', 'mechanic',  'demo-north-mechanic'),
  ('u_north_reception', 'north', 'reception', 'demo-north-reception'),
  ('u_south_owner',     'south', 'owner',     'demo-south-owner'),
  ('u_south_mechanic',  'south', 'mechanic',  'demo-south-mechanic'),
  ('u_south_reception', 'south', 'reception', 'demo-south-reception');

insert into customers (tenant_id, id, name, phone) values
  ('north', 'cus_north_1', 'Sample Customer A', '000-0001'),
  ('south', 'cus_south_1', 'Sample Customer B', '000-0002');

insert into bikes (tenant_id, id, customer_id, model, color) values
  ('north', 'bike_north_1', 'cus_north_1', 'City 3', 'green'),
  ('south', 'bike_south_1', 'cus_south_1', 'Trail 9', 'black');

insert into work_orders (tenant_id, id, bike_id, description, price_cents, internal_cost_cents) values
  ('north', 'wo_north_1', 'bike_north_1', 'Replace brake pads', 9000, 3500),
  ('south', 'wo_south_1', 'bike_south_1', 'True rear wheel', 6000, 1500);
