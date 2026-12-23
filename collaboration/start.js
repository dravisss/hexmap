import { creationProxies } from "./creation-address.js";
import { createServer } from './app.js';

const host = process.env.HEXMAP_HOST || '127.0.0.1';
const port = Number(process.env.HEXMAP_PORT || 3100);
const database = process.env.HEXMAP_DATABASE || './var/hexmap.sqlite';
const productionOrigin = process.env.HEXMAP_ORIGIN || 'https://hexmap.org-agents.work';
const publicRoomCreation = process.env.HEXMAP_PUBLIC_ROOM_CREATION !== '0';

const app = await createServer({
    database,
    allowedOrigins: [productionOrigin],
    allowedHosts: [new URL(productionOrigin).hostname],
    secureCookies: productionOrigin.startsWith('https://'),
    publicRoomCreation,
    trustProxy: ['127.0.0.1', '::1'],
    creationProxies: await creationProxies(process.env.HEXMAP_CREATION_PROXY),
    rateLimitSecret: process.env.HEXMAP_RATE_LIMIT_SECRET,
    logger: true,
});

await app.listen({ host, port });
