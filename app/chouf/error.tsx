"use client";

export default function ChoufError({ reset }: { reset: () => void }) {
  return (
    <main className="ch-page ch-wait" dir="rtl" lang="ar-MA">
      <p>وقع مشكل وما قدرناش نجيبو الحساب.</p>
      <button type="button" className="ch-retry" onClick={reset}>عاود جرّب</button>
    </main>
  );
}
