'use client';
import { Button, Card, EmptyState } from '@/components/ui';

export default function ProjectError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <Card>
      <EmptyState title={<h1 className="text-danger-fg">Could not load this page</h1>} action={<Button variant="secondary" onClick={reset}>Try again</Button>}>
        {error.message}
      </EmptyState>
    </Card>
  );
}
