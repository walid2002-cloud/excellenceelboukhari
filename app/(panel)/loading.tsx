export default function PanelLoading() {
  return (
    <div className="skeleton-page" aria-busy="true" aria-label="صبر شوية…">
      <div className="skeleton-line skeleton-title" />
      <div className="skeleton-line skeleton-sub" />
      <div className="skeleton-card" />
      <div className="skeleton-card" />
      <div className="skeleton-card" />
    </div>
  );
}
