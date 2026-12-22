import { NextResponse, type NextRequest } from 'next/server';
import { readFilters } from '@/lib/filters';
import { projectBySlug } from '@/lib/projects';
import { toCsv } from '@/lib/csv';
import { OUTDATED_COLUMNS, outdatedInstalls } from '@/lib/outdated';

/** CSV of reachable installs below the latest version (filters from the query string). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, project } = await projectBySlug(slug);
  const filters = readFilters(Object.fromEntries(request.nextUrl.searchParams));
  const { data: live } = await supabase.from('manifests').select('manifest').eq('project_id', project.id).maybeSingle();
  const rows = await outdatedInstalls(supabase, project.id, { days: filters.days, platform: filters.platform, manifest: live?.manifest });
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(toCsv(OUTDATED_COLUMNS, rows), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${slug}-outdated-installs-${filters.platform}-${filters.range}-${stamp}.csv"`,
      'cache-control': 'no-store',
    },
  });
}
