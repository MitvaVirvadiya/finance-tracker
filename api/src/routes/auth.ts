import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { UserRepo } from '../types';
import { signToken } from '../middleware/auth';
import { HttpError } from '../middleware/errors';

const LoginBody = z.object({
  email: z.email().transform((e) => e.toLowerCase()),
  password: z.string().min(1),
});

// A real hash of a random string. Comparing against it when the user doesn't exist keeps the response time
// the same, so attackers can't discover which emails are registered by timing the response.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

export function authRouter(users: UserRepo, jwtSecret: string) {
  const router = Router();
  router.post('/login', async (req, res) => {
    const { email, password } = LoginBody.parse(req.body);
    const user = await users.findByEmail(email);
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, 'Invalid email or password');
    res.json({ token: signToken({ id: user.id, email: user.email }, jwtSecret), expiresIn: 3600 });
  });
  return router;
}
