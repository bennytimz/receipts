// TanStack Query loads with the first page that needs data, not with the
// landing page. One client is shared by every page.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ComponentType } from 'react';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

export function withQuery<P extends object>(Page: ComponentType<P>): ComponentType<P> {
  return function WithQuery(props: P) {
    return (
      <QueryClientProvider client={queryClient}>
        <Page {...props} />
      </QueryClientProvider>
    );
  };
}
