import { CustomerDetailScreen } from "@/components/ledger/customer-detail-screen";

export default async function CustomerPage({ params }: PageProps<"/[mode]/customers/[id]">) {
  const { id } = await params;
  return <CustomerDetailScreen partyId={id} />;
}
