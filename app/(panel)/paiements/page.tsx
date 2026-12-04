import Link from "next/link";
import { requireRoles } from "@/lib/auth";
import { getOpenInstallments, getReceipt } from "@/lib/data";
import { formatDh } from "@/lib/format";
import { PaymentForm } from "@/components/payment-form";

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ eleve?: string; recu?: string }>;
}) {
  const { supabase } = await requireRoles(["admin", "secretary"]);
  const params = await searchParams;
  const installments = await getOpenInstallments(supabase, params.eleve);
  const receipt = params.recu ? await getReceipt(supabase, params.recu) : null;
  return (
    <>
      <p className="kicker">Caisse</p>
      <h1>Encaisser un paiement</h1>
      <p className="lead">Un acompte est accepté. Le reçu garde le même numéro si l'enregistrement est relancé.</p>
      {receipt ? (
        <div className="card" style={{ margin: "16px 0" }}>
          <p className="form-ok">Encaissement {receipt.receipt} enregistré.</p>
          <p>{receipt.student} · {formatDh(receipt.amount)} · reste {formatDh(receipt.remaining)}</p>
          <a className="btn-rose" href={`/api/reports/recu?id=${receipt.id}`}>Télécharger le reçu</a>
        </div>
      ) : null}
      <div className="card">
        {installments.length === 0 ? (
          <p className="muted">Aucune échéance ouverte. <Link href="/eleves/nouveau">Inscrire un élève</Link></p>
        ) : (
          <PaymentForm installments={installments} initialStudent={params.eleve} />
        )}
      </div>
    </>
  );
}
