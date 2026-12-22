import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="demo-checkout">
      <div>
        <h1>There’s nothing here</h1>
        <p><Link href="/">Go to Holdfast</Link></p>
      </div>
    </main>
  );
}
