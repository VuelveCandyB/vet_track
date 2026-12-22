import { requirePageAccess, requireUser, isAdmin } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { PALETTE } from '@/lib/palette'

export default async function MuertesReportPage({
  searchParams,
}: {
  searchParams: Promise<{ horse?: string; tipo?: string; date_from?: string; date_to?: string }>
}) {
  await requirePageAccess('page.reports')
  const sp = await searchParams
  const filters = {
    horse: sp.horse ?? '',
    tipo: sp.tipo ?? '',
    date_from: sp.date_from ?? '',
    date_to: sp.date_to ?? '',
  }
  const user = await requireUser()
  const admin = await isAdmin(user.id, user.email!)
  const supabase = await createClient()

  let horseIds: string[] | null = null
  if (filters.horse) {
    const { data: matches } = await supabase.from('horses').select('id').ilike('name', `%${filters.horse}%`)
    horseIds = (matches ?? []).map((m: any) => m.id)
  }

  let rows: any[] = []
  let noResults = false

  if (horseIds && horseIds.length === 0) {
    noResults = true
  } else {
    let q = supabase.from('muertes').select('*, horses(name), euthanasia(vet_name, motivo, attachment_url, propietario_notificado, fecha_ultima_carrera)')
    if (horseIds) q = q.in('horse_id', horseIds)
    if (filters.tipo === 'natural' || filters.tipo === 'eutanasia') q = q.eq('tipo', filters.tipo)
    if (filters.date_from) q = q.gte('fecha', filters.date_from)
    if (filters.date_to) q = q.lte('fecha', filters.date_to)
    const { data } = await q.order('fecha', { ascending: false }).limit(500)
    rows = data ?? []
  }

  const hasFilters = Object.values(filters).some(f => f)

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: PALETTE.primary.green, fontFamily: 'var(--font-sans)' }}>
            Reporte — Muertes
          </h1>
          <p className="text-sm mt-1" style={{ color: PALETTE.text.secondary }}>Muertes naturales y eutanasias</p>
        </div>
        {admin && (
          <div className="flex gap-2">
            <Link href="/reports/euthanasia"><Button size="sm" style={{ background: PALETTE.primary.green, color: '#FFFFFF' }}>Eutanasias</Button></Link>
          </div>
        )}
      </div>

      <form method="get" className="rounded-xl p-5 mb-6" style={{ background: PALETTE.background.white, border: `1px solid ${PALETTE.ui.border}` }}>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: PALETTE.text.secondary }}>Caballo</label>
            <Input key={`horse-${filters.horse}`} name="horse" defaultValue={filters.horse} placeholder="Nombre..." suppressHydrationWarning />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: PALETTE.text.secondary }}>Tipo</label>
            <select name="tipo" defaultValue={filters.tipo} className="flex h-9 w-full rounded-md border px-3 py-1 text-sm"
              style={{ background: PALETTE.background.white, borderColor: PALETTE.ui.border, color: PALETTE.text.primary }}
              suppressHydrationWarning>
              <option value="">Todos</option>
              <option value="natural">Natural</option>
              <option value="eutanasia">Eutanasia</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: PALETTE.text.secondary }}>Desde</label>
            <Input key={`date_from-${filters.date_from}`} type="date" name="date_from" defaultValue={filters.date_from} suppressHydrationWarning />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: PALETTE.text.secondary }}>Hasta</label>
            <Input key={`date_to-${filters.date_to}`} type="date" name="date_to" defaultValue={filters.date_to} suppressHydrationWarning />
          </div>
          <div className="flex gap-2">
            <Button type="submit" style={{ background: PALETTE.primary.green, color: '#FFFFFF' }} className="flex-1">Filtrar</Button>
          </div>
        </div>
      </form>

      {hasFilters && (
        <div className="mb-4">
          <Link href="/reports/muertes"><Button size="sm" variant="ghost">Limpiar filtros</Button></Link>
        </div>
      )}

      {noResults ? (
        <div className="rounded-xl p-12 text-center" style={{ background: PALETTE.background.white, border: `1px solid ${PALETTE.ui.border}`, color: PALETTE.text.secondary }}>
          No se encontraron caballos con ese nombre.
        </div>
      ) : !rows.length ? (
        <div className="rounded-xl p-12 text-center" style={{ background: PALETTE.background.white, border: `1px solid ${PALETTE.ui.border}`, color: PALETTE.text.secondary }}>
          Sin registros para los filtros seleccionados.
        </div>
      ) : (
        <div className="rounded-xl overflow-hidden" style={{ background: PALETTE.background.white, border: `1px solid ${PALETTE.ui.border}` }}>
          <div className="px-5 py-3 border-b text-xs" style={{ borderColor: PALETTE.ui.border, color: PALETTE.text.secondary }}>
            {rows.length} registro{rows.length !== 1 ? 's' : ''}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr style={{ borderBottom: `1px solid ${PALETTE.ui.border}` }}>
                  {['Caballo', 'Fecha', 'Tipo', 'Referencia / Veterinario', 'Notas / Motivo', 'Documento'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider"
                      style={{ color: PALETTE.text.secondary }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r: any) => (
                  <tr key={r.id} className="transition-colors hover:bg-gray-50" style={{ borderBottom: `1px solid ${PALETTE.ui.border}` }}>
                    <td className="px-4 py-3">
                      <Link href={`/horses/${r.horse_id}`} className="font-medium" style={{ color: PALETTE.primary.green }}>
                        {r.horses?.name ?? '—'}
                      </Link>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap" style={{ color: PALETTE.text.secondary }}>{r.fecha}</td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full"
                        style={{ background: PALETTE.background.lightAlt, color: PALETTE.text.primary }}>
                        {r.tipo === 'natural' ? 'Natural' : 'Eutanasia'}
                      </span>
                    </td>
                    <td className="px-4 py-3" style={{ color: PALETTE.text.secondary }}>
                      {r.tipo === 'eutanasia' ? (r.euthanasia?.vet_name ?? '—') : (r.referencia ?? '—')}
                    </td>
                    <td className="px-4 py-3 max-w-64 overflow-hidden text-ellipsis whitespace-nowrap" style={{ color: PALETTE.text.secondary }}
                      title={r.tipo === 'eutanasia' ? r.euthanasia?.motivo : r.notas}>
                      {r.tipo === 'eutanasia' ? (r.euthanasia?.motivo ?? '—') : (r.notas ?? '—')}
                    </td>
                    <td className="px-4 py-3">
                      {r.euthanasia?.attachment_url
                        ? <a href={r.euthanasia.attachment_url} target="_blank" className="text-xs px-2.5 py-1 rounded-md"
                            style={{ color: PALETTE.primary.green, background: PALETTE.background.lightAlt, border: `1px solid ${PALETTE.ui.border}` }}>
                            Ver doc.
                          </a>
                        : <span style={{ color: PALETTE.text.secondary }}>—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
