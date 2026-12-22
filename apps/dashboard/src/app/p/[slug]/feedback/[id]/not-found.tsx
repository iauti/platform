import { ButtonLink, Card, EmptyState } from '@/components/ui';

export default function ReportNotFound() {
  return (
    <Card className="mx-auto max-w-md">
      <EmptyState title={<h1>Report not found</h1>} action={<ButtonLink href="../feedback">All feedback</ButtonLink>}>
        It was deleted, or the link is wrong.
      </EmptyState>
    </Card>
  );
}
