import { Suspense } from 'react';
import TaskListScreen from '@/components/supervisor/Tasks';

export default function TasksPage() {
  return (
    <Suspense>
      <TaskListScreen />
    </Suspense>
  );
}
