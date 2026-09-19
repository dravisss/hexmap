export class ServiceError extends Error {
    constructor(code, message, statusCode = 400, details = undefined) {
        super(message);
        this.name = 'ServiceError';
        this.code = code;
        this.statusCode = statusCode;
        this.details = details;
    }
}

export const fail = (code, message, statusCode = 400, details = undefined) => {
    throw new ServiceError(code, message, statusCode, details);
};

