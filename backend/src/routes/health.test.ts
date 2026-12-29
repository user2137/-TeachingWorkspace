import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';

describe('API health and routing', () => {
  const app = createApp();

  it('returns service status from GET /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.services).toBeDefined();
  });

  it('returns 404 for unknown API routes', async () => {
    const res = await request(app).get('/api/nonexistent-route');
    expect(res.status).toBe(404);
  });
});
