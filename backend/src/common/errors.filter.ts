import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';

const CODES: Record<number, string> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  429: 'too_many_requests',
};

/** One error shape for every response: { error: { code, message, details? } } */
@Catch()
export class ErrorsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    let status = 500;
    let message = 'Something went wrong';
    let details: string[] | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      const raw = typeof body === 'string' ? body : (body as { message?: string | string[] }).message;
      if (Array.isArray(raw)) {
        message = 'Validation failed';
        details = raw;
      } else {
        message = raw ?? exception.message;
      }
    } else if ((exception as { code?: string }).code === '23505') {
      status = 409;
      message = 'This record already exists';
    } else if ((exception as { code?: string }).code === '23503') {
      status = 409;
      message = 'This is still in use, or refers to something that does not exist';
    } else {
      // Errors from the body parser carry their own 4xx status.
      const thrown = (exception as { status?: number }).status;
      if (thrown && thrown >= 400 && thrown < 500) {
        status = thrown;
        message = 'Invalid request';
      } else {
        this.logger.error(exception instanceof Error ? (exception.stack ?? exception.message) : exception);
      }
    }

    response.status(status).json({
      error: { code: CODES[status] ?? 'error', message, ...(details && { details }) },
    });
  }
}
