import { parentPort } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

parentPort.on('message', message => {
    if (message.type === 'close') {
        parentPort.postMessage({ type: 'closed' });
        return;
    }
    try {
        const stateJson = `gzip:${gzipSync(message.stateJson, { level: 6 }).toString('base64')}`;
        const stateHash = createHash('sha256').update(stateJson).digest('hex');
        parentPort.postMessage({ type: 'prepared', id: message.id, snapshot: { ...message, stateJson, stateHash, id: undefined, type: undefined } });
    }
    catch (error) {
        parentPort.postMessage({ type: 'failed', id: message.id, error: error?.message || String(error) });
    }
});
