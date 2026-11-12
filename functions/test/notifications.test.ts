import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/core/db';
import { NOTIFICATION_COPY, enqueueNotification } from '../src/core/notify';
import { deliverPending, type PushMessage, type PushTicket } from '../src/notifications/push';
import { createAssistanceRequest } from '../src/assignments';
import { call, count, createUser, opId, outbox, row, rows, uid } from './helpers';

const u1 = uid('u1');
const u2 = uid('u2');

async function device(userId: string, deviceId: string, token: string, platform: 'android' | 'ios') {
  await db().query(`insert into public.devices (user_id, device_id, token, platform) values ($1::uuid, $2, $3, $4)`, [
    userId,
    deviceId,
    token,
    platform,
  ]);
}

const queue = (recipientUids: string[], type: 'task_assigned' | 'announcement' = 'task_assigned') =>
  db().transaction((tx) => enqueueNotification(tx, { recipientUids, type, entityType: 'task', entityId: 't1' }));

/** Expo sender stub: the "dead" token is reported as no longer registered. */
const sender = () =>
  vi.fn(async (messages: PushMessage[]): Promise<PushTicket[]> =>
    messages.map((m) =>
      m.to.includes('dead')
        ? { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } }
        : { status: 'ok' },
    ),
  );

beforeEach(async () => {
  await createUser({ uid: u1, role: 'volunteer' });
  await createUser({ uid: u2, role: 'visitor' });
  await device(u1, 'd1', 'ExponentPushToken[good]', 'android');
  await device(u1, 'd2', 'ExponentPushToken[dead]', 'ios');
});

describe('notification outbox (§11)', () => {
  it('writes an inbox item per recipient in the same transaction as the change', async () => {
    await queue([u1, u2]);
    const [item] = await outbox('task_assigned');
    expect(item).toMatchObject({ status: 'pending', ...NOTIFICATION_COPY.task_assigned });
    expect(await row('inbox', { userId: u1 })).toMatchObject({ outboxId: item!.id, entityId: 't1', readAt: null });
    expect(await count('inbox', { userId: u2 })).toBe(1);
  });

  it('rolls the inbox back with a failed change', async () => {
    await expect(
      db().transaction(async (tx) => {
        await enqueueNotification(tx, { recipientUids: [u1], type: 'task_assigned' });
        throw new Error('change failed');
      }),
    ).rejects.toThrow('change failed');
    expect(await count('inbox')).toBe(0);
  });

  it('a real operation queues its notification (assistance → team leads)', async () => {
    await db().query(
      `insert into public.teams (id, name, lead_user_ids) values ('registration', 'Registration', array[$1::uuid])`,
      [u1],
    );
    await call(createAssistanceRequest, { uid: u2 }, { operationId: opId('h'), description: 'Lost my badge' });
    expect((await outbox('assistance_update'))[0]?.recipientUids).toEqual([u1]);
  });
});

describe('push delivery (Expo)', () => {
  it('pushes generic copy with IDs only and drops tokens Expo rejects', async () => {
    await queue([u1, u2]);
    const send = sender();
    expect(await deliverPending({ send })).toEqual({ processed: 1 });

    const messages = send.mock.calls[0]![0];
    expect(messages).toHaveLength(2); // u2 has no device
    expect(messages[0]).toMatchObject(NOTIFICATION_COPY.task_assigned);
    expect(Object.keys(messages[0]!.data).sort()).toEqual(['entityId', 'entityType', 'outboxId', 'type']);
    expect((await outbox('task_assigned'))[0]).toMatchObject({ status: 'sent', sent: 1, failed: 1 });
    expect((await rows('devices', { userId: u1 })).map((d) => d.deviceId)).toEqual(['d1']);
  });

  it('delivers each item once', async () => {
    await queue([u1]);
    const send = sender();
    await deliverPending({ send });
    await deliverPending({ send });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('respects the notification preference (the inbox is still written)', async () => {
    await db().query(`update public.profiles set pref_notifications = false where id = $1::uuid`, [u1]);
    await queue([u1], 'announcement');
    const send = sender();
    await deliverPending({ send });
    expect(send).not.toHaveBeenCalled();
    expect(await count('inbox', { userId: u1 })).toBe(1);
  });

  it('marks the item failed when Expo is unreachable', async () => {
    await queue([u1]);
    await deliverPending({ send: vi.fn().mockRejectedValue(new Error('network down')) });
    expect((await outbox('task_assigned'))[0]?.status).toBe('failed');
  });

  it('push copy never contains personal data', () => {
    for (const copy of Object.values(NOTIFICATION_COPY)) {
      expect(`${copy.title} ${copy.body}`).not.toMatch(/@|\+91|\d{6,}/);
    }
  });
});
