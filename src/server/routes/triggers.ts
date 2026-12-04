import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import type { TaskResponse } from '@devvit/web/server';
import { createDailyPost } from '../core/store';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const post = await createDailyPost();
    return c.json<TriggerResponse>({ status: 'success', message: `daily post ${post.id}` });
  } catch (error) {
    console.error(`install post failed: ${error}`);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to create post' }, 400);
  }
});

export const scheduler = new Hono();

scheduler.post('/daily-post', async (c) => {
  try {
    const post = await createDailyPost();
    console.log(`daily post ${post.id} created=${post.created}`);
  } catch (e) {
    console.error('daily post failed', e);
  }
  return c.json<TaskResponse>({});
});
