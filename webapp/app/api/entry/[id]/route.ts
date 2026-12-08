import { type NextRequest } from 'next/server';
import { getEntry, getTSJEntry, getKtbEntry, getSypEntry } from '@/lib/db';
import { parseSource } from '@/lib/sources';

export async function GET(req: NextRequest, ctx: RouteContext<'/api/entry/[id]'>) {
  const { id } = await ctx.params;
  const source = parseSource(req.nextUrl.searchParams.get('source'));

  const entry =
    source === 'TSJ' ? getTSJEntry(id) :
    source === 'KTB' ? getKtbEntry(id) :
    source === 'SYP' ? getSypEntry(id) :
    getEntry(id);
  if (!entry) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json(entry);
}
