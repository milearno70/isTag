import { CancellationPolicyManager } from "@/components/CancellationPolicyManager";
import { TableReservationPolicyManager } from "@/components/TableReservationPolicyManager";

export default function PartnerPoliciesPage() {
  return (
    <>
      <CancellationPolicyManager />
      <TableReservationPolicyManager />
    </>
  );
}
