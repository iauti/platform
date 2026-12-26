import { ButtonLink, Card, EmptyState, Logo } from '@/components/ui';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-4">
      <Logo />
      <Card className="w-full max-w-md">
        <EmptyState title={<h1>Project not found</h1>} action={<ButtonLink href="/dashboard">Your projects</ButtonLink>}>
          It does not exist, or you are not a member.
        </EmptyState>
      </Card>
    </main>
  );
}
