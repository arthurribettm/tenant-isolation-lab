import Fastify, { type FastifyInstance, type FastifyRequest, type onRouteHookHandler } from 'fastify';
import { createDatabase, withTenant } from './db.js';
import { plantedDefect } from './defects.js';
import { can, canSeeFinance, type Action, type Role } from './permissions.js';
import { resources, type Resource } from './resources.js';

interface User {
  tenantId: string;
  role: Role;
}

type Row = Record<string, unknown>;

class HttpError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message);
  }
}

export async function buildApp(
  env: NodeJS.ProcessEnv = process.env,
  onRoute?: onRouteHookHandler,
): Promise<FastifyInstance> {
  const defect = plantedDefect(env);
  const db = await createDatabase();
  const app = Fastify();
  if (onRoute) app.addHook('onRoute', onRoute);
  app.addHook('onClose', async () => db.close());

  // Runs before the tenant is known, so this lookup uses the privileged connection.
  async function authenticate(request: FastifyRequest): Promise<User> {
    const token = request.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (token) {
      const { rows } = await db.query<User>('select tenant_id as "tenantId", role from users where api_token = $1', [token]);
      if (rows[0]) return rows[0];
    }
    throw new HttpError(401, 'Missing or unknown token');
  }

  async function authorize(request: FastifyRequest, resource: Resource, action: Action): Promise<User> {
    const user = await authenticate(request);
    if (!can(user.role, resource.name, action, defect)) throw new HttpError(403, 'Your role cannot do this');
    return user;
  }

  function present(resource: Resource, user: User, row: Row): Row {
    const showFinance = canSeeFinance(user.role) || defect === 'finance-leak'; // planted defect
    const fields = Object.entries(resource.columns).filter(
      ([field]) => showFinance || !resource.financeFields.includes(field),
    );
    return Object.fromEntries([['id', row.id], ...fields.map(([field, column]) => [field, row[column]])]);
  }

  function parseBody(resource: Resource, user: User, schema: Resource['create'], body: unknown): [string, unknown][] {
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, 'Invalid body');
    const entries = Object.entries(parsed.data).filter(([, value]) => value !== undefined);
    if (!canSeeFinance(user.role) && entries.some(([field]) => resource.financeFields.includes(field))) {
      throw new HttpError(403, 'Your role cannot write financial fields');
    }
    if (entries.length === 0) {
      const status = defect === 'empty-patch-status' ? 422 : 400;
      throw new HttpError(status, 'Nothing to write');
    }
    return entries.map(([field, value]) => [resource.columns[field]!, value]);
  }

  async function run(user: User, sql: string, params: unknown[] = []): Promise<Row[]> {
    const result = await withTenant(db, user.tenantId, defect, (tx) => tx.query<Row>(sql, params));
    return result.rows;
  }

  // A row of another tenant is invisible under RLS, so it gets the same 404 as a row
  // that does not exist. The response does not reveal that the id is taken.
  function single(rows: Row[]): Row {
    if (!rows[0]) throw new HttpError(404, 'Not found');
    return rows[0];
  }

  app.setErrorHandler((error: Error & { code?: string; statusCode?: number }, _request, reply) => {
    // 23503: foreign key violation (unknown parent, or row still referenced).
    const status = error.code === '23503' ? 409 : (error.statusCode ?? 500);
    const message = error.code === '23503' ? 'Related record conflict' : status < 500 ? error.message : 'Internal error';
    if (status >= 500) console.error(error);
    reply.status(status).send({ error: message });
  });

  // The queries below have no "where tenant_id = ..." on purpose: isolation is
  // enforced by the database policies, and the tests check that it holds.
  for (const resource of resources) {
    const base = `/${resource.name}`;

    app.get(base, async (request) => {
      const user = await authorize(request, resource, 'read');
      const rows = await run(user, `select * from ${resource.table} order by id`);
      return rows.map((row) => present(resource, user, row));
    });

    app.get<{ Params: { id: string } }>(`${base}/:id`, async (request) => {
      const user = await authorize(request, resource, 'read');
      const rows = await run(user, `select * from ${resource.table} where id = $1`, [request.params.id]);
      return present(resource, user, single(rows));
    });

    app.post(base, async (request, reply) => {
      const user = await authorize(request, resource, 'create');
      const entries = parseBody(resource, user, resource.create, request.body);
      // tenant_id always comes from the authenticated user, never from the request.
      const columns = ['tenant_id', ...entries.map(([column]) => column)];
      const values = [user.tenantId, ...entries.map(([, value]) => value)];
      const rows = await run(
        user,
        `insert into ${resource.table} (${columns.join(', ')})
         values (${values.map((_, i) => `$${i + 1}`).join(', ')}) returning *`,
        values,
      );
      reply.status(201);
      return present(resource, user, single(rows));
    });

    app.patch<{ Params: { id: string } }>(`${base}/:id`, async (request) => {
      const user = await authorize(request, resource, 'update');
      const entries = parseBody(resource, user, resource.update, request.body);
      const assignments = entries.map(([column], i) => `${column} = $${i + 2}`).join(', ');
      const rows = await run(user, `update ${resource.table} set ${assignments} where id = $1 returning *`, [
        request.params.id,
        ...entries.map(([, value]) => value),
      ]);
      return present(resource, user, single(rows));
    });

    app.delete<{ Params: { id: string } }>(`${base}/:id`, async (request, reply) => {
      const user = await authorize(request, resource, 'delete');
      single(await run(user, `delete from ${resource.table} where id = $1 returning id`, [request.params.id]));
      return reply.status(204).send();
    });
  }

  return app;
}
