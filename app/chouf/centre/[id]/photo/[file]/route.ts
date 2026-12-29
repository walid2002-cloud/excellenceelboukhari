import { centrePhoto } from "@/lib/centres";

export async function GET(_request: Request, context: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await context.params;
  return centrePhoto({ by: "chouf", id }, file);
}
