import Link from "next/link";

export default function NotFound() {
  return (
    <main className="page">
      <p className="kicker">Excellence Elboukhari</p>
      <h1>Page introuvable</h1>
      <Link className="btn-blue" href="/">Retour au tableau de bord</Link>
    </main>
  );
}
