import { centrePhoto } from "@/lib/centres";

export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  return centrePhoto({ by: "centre" }, (await context.params).file);
}
