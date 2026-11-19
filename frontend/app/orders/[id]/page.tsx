import Workspace from "../../../components/workspace";
export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Workspace orderId={id} />;
}
