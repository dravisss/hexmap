import { createServer } from '../../server/app.js';

const database = process.argv[2];
const port = Number(process.argv[3]);
const origin = `http://127.0.0.1:${port}`;
const app = await createServer({ database, allowedOrigins: [origin], secureCookies: false, logger: false });
const grant = app.hexmap.rooms.issueCreatorGrant();
await app.listen({ host: '127.0.0.1', port });
process.stdout.write(`${JSON.stringify({ origin, grant })}\n`);

const stop = async () => {
    await app.close();
    process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
