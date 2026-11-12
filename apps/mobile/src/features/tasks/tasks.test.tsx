import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, screen, waitFor } from '@testing-library/react-native';
import { WriteQueueProvider } from '@/lib/offline';
import { TaskCard } from './components/TaskCard';
import { isOverdue, type TaskModel } from './models';

const task = (over: Partial<TaskModel> = {}): TaskModel => ({
  id: 't1',
  title: 'Set up food stalls',
  description: '',
  teamId: 'food',
  locationText: 'North lawn',
  priority: 'high',
  status: 'in_progress',
  requiresAcknowledgement: false,
  requiresReview: true,
  startAt: null,
  dueAt: '2026-12-18T04:30:00.000Z',
  responsibleFacultyId: 'f1',
  responsibleFacultyName: 'Faculty',
  assigneeIds: ['v1'],
  blockedReason: null,
  reviewNote: null,
  submissionNote: null,
  evidencePaths: [],
  version: 1,
  updatedAt: null,
  ...over,
});

describe('overdue', () => {
  const after = Date.parse('2026-12-18T05:00:00Z');
  it('flags open tasks past their due time', () => {
    expect(isOverdue(task(), after)).toBe(true);
    expect(isOverdue(task({ status: 'completed' }), after)).toBe(false);
    expect(isOverdue(task({ status: 'submitted' }), after)).toBe(false);
    expect(isOverdue(task({ dueAt: null }), after)).toBe(false);
  });
});

describe('TaskCard', () => {
  it('shows a queued offline action as pending, never as done (§12.3)', async () => {
    await AsyncStorage.setItem(
      'isf.queue.v1.v1',
      JSON.stringify([
        {
          operationId: 'op-queued-1',
          name: 'transitionTask',
          payload: { operationId: 'op-queued-1', taskId: 't1', action: 'submit' },
          label: 'submit: Set up food stalls',
          createdAt: Date.now(),
          status: 'pending',
          attempts: 1,
          error: null,
        },
      ]),
    );
    const send = jest.fn(async () => {
      throw Object.assign(new Error('offline'), { code: 'functions/unavailable' });
    });
    await render(
      <WriteQueueProvider uid="v1" send={send}>
        <TaskCard task={task()} onPress={() => {}} />
      </WriteQueueProvider>,
    );
    await waitFor(() => expect(screen.getByText('Pending sync')).toBeTruthy());
    expect(screen.getByText('In progress')).toBeTruthy();
    expect(screen.getByText(/North lawn · Due Fri, 18 Dec · 10:00 IST/)).toBeTruthy();
  });
});
