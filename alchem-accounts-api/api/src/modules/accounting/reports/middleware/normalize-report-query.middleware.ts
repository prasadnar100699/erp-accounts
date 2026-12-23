// src/modules/accounting/reports/middleware/normalize-report-query.middleware.ts
import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';

@Injectable()
export class NormalizeReportQueryMiddleware implements NestMiddleware {
  // use(req: Request, _res: Response, next: NextFunction) {
  //   const query = req.query as Record<string, unknown>;

  //   if (query) {
  //     for (const [snakeKey, camelKey] of Object.entries(ALIASES)) {
  //       if (query[snakeKey] !== undefined && query[camelKey] === undefined) {
  //         query[camelKey] = query[snakeKey];
  //       }
  //     }
  //   }

  //   next();
  // }

  // normalize-report-query.middleware.ts

  use(req: Request, _res: Response, next: NextFunction) {
    console.log('Before:', req.query);

    const query = req.query as Record<string, unknown>;

    console.log('After:', req.query);

    next();
  }
}