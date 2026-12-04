"use client";

export default function PanelError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card">
      <h1>Impossible d'afficher cette page</h1>
      <p className="lead">{error.message || "Une erreur est survenue."}</p>
      <button className="btn-blue" type="button" onClick={reset}>Réessayer</button>
    </div>
  );
}
