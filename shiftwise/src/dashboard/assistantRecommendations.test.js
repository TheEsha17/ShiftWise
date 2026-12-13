import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendSwapAssignments } from './assistantRecommendations.js';

const source = {
  shift: {
    department: 'Kitchen',
    type: 'Early',
    startTime: '07:00',
  },
};

const candidate = (id, assignedDate, shift) => ({
  _id: id,
  assignedDate,
  shift,
});

test('swap recommendations rank eligible assignments by matching department, type and start time', () => {
  const recommended = recommendSwapAssignments(source, [
    candidate('date-first', '2026-12-15', {
      department: 'Front of House',
      type: 'Late',
      startTime: '15:00',
    }),
    candidate('date-later', '2026-12-16', {
      department: 'Kitchen',
      type: 'Early',
      startTime: '08:00',
    }),
    candidate('date-middle', '2026-12-14', {
      department: 'Kitchen',
      type: 'Mid',
      startTime: '10:00',
    }),
  ]);

  assert.deepEqual(recommended.map(({ assignment }) => assignment._id), [
    'date-later',
    'date-middle',
    'date-first',
  ]);
  assert.deepEqual(recommended[0].matches, ['same department', 'same shift type', 'similar start time']);
  assert.deepEqual(recommended[1].matches, ['same department']);
});

test('swap recommendations use earlier dates to break ties and preserve original order for identical dates', () => {
  const assignments = [
    candidate('later', '2026-12-16', { department: 'Kitchen' }),
    candidate('same-day-first', '2026-12-15', { department: 'Kitchen' }),
    candidate('same-day-second', '2026-12-15', { department: 'Kitchen' }),
  ];

  assert.deepEqual(
    recommendSwapAssignments(source, assignments).map(({ assignment }) => assignment._id),
    ['same-day-first', 'same-day-second', 'later']
  );
});

test('swap recommendations safely handle missing or malformed shift times', () => {
  const recommended = recommendSwapAssignments(source, [
    candidate('missing-time', '2026-12-15', { department: 'Kitchen', type: 'Early' }),
    candidate('invalid-time', '2026-12-16', {
      department: 'Kitchen',
      type: 'Early',
      startTime: 'not-a-time',
    }),
  ]);

  assert.equal(recommended[0].matches.includes('similar start time'), false);
  assert.equal(recommended[1].matches.includes('similar start time'), false);
});
