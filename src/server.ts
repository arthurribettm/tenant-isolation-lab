import { buildApp } from './app.js';

const app = await buildApp();
// PORT=0 (the default) lets the operating system pick a free port.
const address = await app.listen({ host: '127.0.0.1', port: Number(process.env.PORT ?? 0) });
console.log(`Listening on ${address}`);
