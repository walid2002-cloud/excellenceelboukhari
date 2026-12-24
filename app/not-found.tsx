import Link from "next/link";

export default function NotFound() {
  return (
    <main className="page">
      <p className="kicker">Excellence Elboukhari</p>
      <h1>هاد الصفحة ما كايناش</h1>
      <Link className="btn-blue" href="/">رجع للبداية</Link>
    </main>
  );
}
