import { buildOpenApiDocument } from "@/modules/api-docs/openapi";

export function GET(): Response {
  return Response.json(buildOpenApiDocument());
}
