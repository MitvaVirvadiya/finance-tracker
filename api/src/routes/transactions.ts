import { Router } from 'express';
import { z } from 'zod';
import type { TransactionRepo } from '../types';
import { CATEGORIES, categorize } from '../categorize';
import { HttpError } from '../middleware/errors';

const Body = z.object({
  date: z.iso.date(), // "YYYY-MM-DD"
  description: z.string().trim().min(1).max(200),
  amount: z
    .number()
    .refine((n) => n !== 0, 'amount cannot be 0')
    .refine((n) => Math.abs(n) < 1e9, 'amount too large')
    .transform((n) => Math.round(n * 100) / 100), // DECIMAL(12,2) in the DB
  category: z.enum(CATEGORIES).optional(), // omit → auto-categorize
});

const IdParam = z.object({ id: z.coerce.number().int().positive() });

// Every handler runs after requireAuth, so req.user is set. All queries are scoped to that user.
export function transactionsRouter(repo: TransactionRepo) {
  const router = Router();
  const userId = (req: { user?: { id: number } }) => req.user!.id;

  const parseBody = (raw: unknown) => {
    const body = Body.parse(raw);
    return {
      ...body,
      category: body.category ?? categorize(body.description, body.amount),
      categoryManual: body.category !== undefined,
    };
  };

  router.get('/', async (req, res) => {
    res.json(await repo.list(userId(req)));
  });

  // Registered before '/:id' so "summary" isn't parsed as an id.
  router.get('/summary', async (req, res) => {
    res.json(await repo.summary(userId(req)));
  });

  router.get('/:id', async (req, res) => {
    const { id } = IdParam.parse(req.params);
    const txn = await repo.get(userId(req), id);
    if (!txn) throw new HttpError(404, 'Transaction not found');
    res.json(txn);
  });

  router.post('/', async (req, res) => {
    const created = await repo.create(userId(req), parseBody(req.body));
    res.status(201).location(`/transactions/${created.id}`).json(created);
  });

  router.put('/:id', async (req, res) => {
    const { id } = IdParam.parse(req.params);
    const updated = await repo.update(userId(req), id, parseBody(req.body));
    if (!updated) throw new HttpError(404, 'Transaction not found');
    res.json(updated);
  });

  router.delete('/:id', async (req, res) => {
    const { id } = IdParam.parse(req.params);
    if (!(await repo.remove(userId(req), id))) throw new HttpError(404, 'Transaction not found');
    res.status(204).end();
  });

  return router;
}
