import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { ServiceError } from './errors.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(here, '../shared/contracts/protocol/v1.client.json');
const clientSchema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
const ajv = new Ajv2020({ allErrors: true, strict: true });
const validateClientMessage = ajv.compile(clientSchema);

export const PROTOCOL_VERSION = 1;

export function parseClientMessage(raw, maxBytes = 16 * 1024 * 1024) {
    const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw);
    if (Buffer.byteLength(text, 'utf8') > maxBytes)
        throw new ServiceError('PAYLOAD_TOO_LARGE', 'A mensagem excede o limite permitido.', 413);
    let message;
    try {
        message = JSON.parse(text);
    }
    catch {
        throw new ServiceError('MESSAGE_JSON', 'A mensagem não contém JSON válido.');
    }
    if (!validateClientMessage(message))
        throw new ServiceError('MESSAGE_SCHEMA', 'A mensagem não segue o protocolo da sala.', 400, validateClientMessage.errors);
    return message;
}

export function errorMessage(error) {
    return {
        type: 'error',
        protocolVersion: PROTOCOL_VERSION,
        code: error.code || 'INTERNAL_ERROR',
        message: error.code ? error.message : 'Não foi possível concluir esta ação.',
        ...(error.details ? { details: error.details } : {}),
    };
}

