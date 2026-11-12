import { AppError } from '../errors';
import { WriteQueue, assertQueueable } from './queue';

const offline = () => new AppError('You appear to be offline.', 'app/offline', true);
const denied = () => new AppError('You do not have permission to do this.', 'functions/permission-denied', false);

describe('offline write queue (§12.3)', () => {
  it('refuses to queue privileged operations', () => {
    for (const name of [
      'checkIn',
      'assignVolunteer',
      'reassignVolunteer',
      'changeRegistrationStatus',
      'setUserRole',
      'approveTask',
      'publishSession',
      'exportReport',
    ]) {
      expect(() => assertQueueable(name, { operationId: 'op-12345678' })).toThrow(/needs a connection/);
    }
  });

  it('only queues assignee task actions, never reviews or cancellations', () => {
    expect(() => assertQueueable('transitionTask', { operationId: 'op-12345678', action: 'start' })).not.toThrow();
    expect(() => assertQueueable('transitionTask', { operationId: 'op-12345678', action: 'cancel' })).toThrow();
    expect(() => assertQueueable('transitionTask', { operationId: 'op-12345678', action: 'publish' })).toThrow();
  });

  it('requires an operation id', () => {
    expect(() => assertQueueable('createAssistanceRequest', {})).toThrow(/operation ID/);
  });

  it('keeps items pending until the server confirms, in order', async () => {
    let online = false;
    const sent: string[] = [];
    const queue = new WriteQueue('u-order', async (_name, payload) => {
      if (!online) throw offline();
      sent.push(String(payload.operationId));
    });
    await queue.enqueue('createAssistanceRequest', { operationId: 'op-first-1', description: 'a' }, 'first');
    await queue.enqueue('addTaskNote', { operationId: 'op-second-2', note: 'b', taskId: 't' }, 'second');
    await queue.flush();
    expect((await queue.load()).map((i) => i.status)).toEqual(['pending', 'pending']);
    expect(sent).toEqual([]);
    online = true;
    await queue.flush();
    expect(sent).toEqual(['op-first-1', 'op-second-2']);
    expect(await queue.load()).toEqual([]);
  });

  it('marks server rejections as failed with the message (permissions re-checked on sync)', async () => {
    const queue = new WriteQueue('u-failed', async () => {
      throw denied();
    });
    await queue.enqueue('transitionTask', { operationId: 'op-task-123', action: 'start', taskId: 't1' }, 'Start task');
    await queue.flush();
    const [item] = await queue.load();
    expect(item).toMatchObject({ status: 'failed', error: 'You do not have permission to do this.' });
    await queue.discard('op-task-123');
    expect(await queue.load()).toEqual([]);
  });

  it('does not enqueue the same operation twice and survives an app restart', async () => {
    const send = jest.fn(async () => {
      throw offline();
    });
    const queue = new WriteQueue('u-persist', send);
    await queue.enqueue(
      'recordAttendance',
      { operationId: 'op-att-1234', shiftId: 's1', action: 'check_in' },
      'Clock in',
    );
    await queue.enqueue(
      'recordAttendance',
      { operationId: 'op-att-1234', shiftId: 's1', action: 'check_in' },
      'Clock in',
    );
    const restarted = new WriteQueue('u-persist', send);
    const items = await restarted.load();
    expect(items).toHaveLength(1);
    expect(items[0]?.operationId).toBe('op-att-1234');
  });
});
