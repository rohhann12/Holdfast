import { Page } from '../Page.tsx';

export const metadata = { title: 'Not found | Holdfast', alternates: { canonical: null } };

export default function NotFound() {
  return (
    <Page title="There’s nothing here">
      <p>This page doesn’t exist, or it has moved.</p>
    </Page>
  );
}
