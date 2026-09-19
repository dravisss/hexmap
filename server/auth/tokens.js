import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function secret(bytes = 32) {
    return randomBytes(bytes).toString('base64url');
}

export function opaqueId(prefix) {
    return `${prefix}_${randomBytes(16).toString('base64url')}`;
}

export function secretHash(value) {
    return createHash('sha256').update(String(value), 'utf8').digest('hex');
}

export function stableHash(value) {
    return createHash('sha256').update(String(value), 'utf8').digest('hex');
}

export function hashesEqual(left, right) {
    const a = Buffer.from(String(left), 'hex');
    const b = Buffer.from(String(right), 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
}

