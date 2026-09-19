import { createServer } from './app.js';

const host = process.env.HEXMAP_HOST || '127.0.0.1';
const port = Number(process.env.HEXMAP_PORT || 3100);
const database = process.env.HEXMAP_DATABASE || './var/hexmap.sqlite';
const productionOrigin = process.env.HEXMAP_ORIGIN || 'https://hexmap.org-agents.work';

const app = await createServer({
    database,
    allowedOrigins: [productionOrigin],
    secureCookies: productionOrigin.startsWith('https://'),
    logger: true,
});

await app.listen({ host, port });

