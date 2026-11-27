export function GET() {
  return Response.json({
    ok: true,
    service: 'mazdoori-saathi',
    runtime: 'vercel-functions',
    timestamp: new Date().toISOString(),
  });
}
