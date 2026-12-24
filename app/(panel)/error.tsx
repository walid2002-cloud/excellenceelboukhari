"use client";

export default function PanelError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card">
      <h1>ما قدرناش نحلو هاد الصفحة</h1>
      <p className="lead">{error.message || "وقع مشكل."}</p>
      <button className="btn-blue" type="button" onClick={reset}>عاود</button>
    </div>
  );
}
