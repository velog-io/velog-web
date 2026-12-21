import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/post-stats/$postId')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/stats', search: { postId: params.postId }, replace: true });
  },
});
