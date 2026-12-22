import { notFound } from 'next/navigation'
import { requireUser, canRegisterEuthanasia, isAdmin, isOfficialVet, isTechnician, can, getUserRoles } from '@/lib/auth'
import VaccinatorHorseView from '@/components/horses/vaccinator-horse-view'
import ConfirmDeleteButton from '@/components/admin/confirm-delete-button'
import { createClient } from '@/lib/supabase/server'
import { deleteMedication } from '@/lib/actions/medications'
import { getVaccinationPdfUrl } from '@/lib/actions/vaccinations'
import HorseActions from '@/components/horses/horse-actions'
import { Badge } from '@/components/ui/badge'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import AnimatedCapsuleDot from '@/components/timeline/animated-capsule-dot'
import AnimatedDiagnosticoDot from '@/components/timeline/animated-diagnostico-dot'
import AnimatedVaccinationDot from '@/components/timeline/animated-vaccination-dot'
import VaccinationPdfButton from '@/components/horses/vaccination-pdf-button'
import AlternateMicrochips from '@/components/horses/alternate-microchips'
import MarkingsButton from '@/components/horses/markings-button'
import Link from 'next/link'
import type { Horse, Medication, VetlistEntry, HorseReferido, EuthanasiaRecord, Drug, Diagnostico, TreatmentReport, Vaccination, VaccineType } from '@/lib/types'
import { STATUS_LABEL } from '@/lib/constants'
import { PALETTE } from '@/lib/palette'

const STATUS_STYLE: Record<string, string> = {
  active:   'bg-green-100 text-green-800 border-green-300',
  rest:     'bg-yellow-100 text-yellow-800 border-yellow-300',
  injury:   'bg-red-100 text-red-800 border-red-300',
  deceased: 'bg-gray-100 text-gray-700 border-gray-300',
}
const COLOR_STYLE: Record<string, string> = {
  'Bay':      'bg-amber-100 text-amber-800 border-amber-300',
  'Dark Bay': 'bg-slate-100 text-slate-800 border-slate-300',
  'Chestnut': 'bg-orange-100 text-orange-800 border-orange-300',
  'Grey':     'bg-blue-100 text-blue-800 border-blue-300',
  'Roan':     'bg-purple-100 text-purple-800 border-purple-300',
  'Black':    'bg-gray-100 text-gray-800 border-gray-300',
}
const TYPE_COLORS: Record<string, string> = {
  'Vacuna': '#4ade80', 'Vaccine': '#4ade80',
  'Anti-inflamatorio': '#f87171',
  'Antiparasitario': '#34d399', 'Desparasitante': '#34d399',
  'Suplemento': '#facc15',
  'Examen': '#38bdf8',
  'Antibiótico': 'PALETTE.primary.green',
  'Cirugía': '#fb923c',
  'Anestesia': '#a78bfa',
  'Otro': '#9ca3af',
}
const RESTRICTION_STYLE: Record<string, [string, string]> = {
  'WDT':        ['#facc15', '#2e2a0d'],
  'RAT':        ['#60a5fa', '#0d1e2e'],
  'RAT+WDT':    ['#f97316', '#2e1a0d'],
  'Stand Down': ['#f87171', '#2e0d0d'],
}

async function getVetName(supabase: any, user: any): Promise<string> {
  try {
    const { data } = await supabase.from('profiles').select('first_name, last_name').eq('id', user.id).single()
    if (data) {
      const full = `${data.first_name ?? ''} ${data.last_name ?? ''}`.trim()
      if (full) return full
    }
  } catch {}
  return user.email
}

export default async function HorseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ sort?: string }>
}) {
  const user = await requireUser()
  const { id } = await params
  const { sort = 'desc' } = await searchParams
  const supabase = await createClient()

  // Vacunador puro: vista mínima (solo vacunas), las consultas completas se omiten.
  // Usuarios con registro de muertes y roles solo de vacunador/muerte: perfil completo
  // sin medicaciones y con solo las acciones Registrar Vacuna y Registrar Muerte Natural.
  const userRoles = await getUserRoles(user.id, user.email!)
  const minimalRoles = ['vaccinator', 'death_registrar']
  const hasDeathRole = userRoles.includes('death_registrar')
  const restrictedProfile = hasDeathRole && userRoles.every(r => minimalRoles.includes(r))
  const vaccinatorOnly = userRoles.length === 1 && userRoles[0] === 'vaccinator'
  if (vaccinatorOnly) {
    const [horseRes, vaccineTypesRes, vacRes, vetName] = await Promise.all([
      supabase.from('horses').select('*').eq('id', id).single(),
      supabase.from('vaccine_types').select('*').eq('active', true).order('sort_order'),
      supabase.from('vaccinations').select('*, vaccine_types(name, validity_days)').eq('horse_id', id).order('fecha', { ascending: false }),
      getVetName(supabase, user),
    ])
    if (!horseRes.data) notFound()
    return (
      <VaccinatorHorseView
        horse={horseRes.data as Horse}
        vaccineTypes={(vaccineTypesRes.data ?? []) as VaccineType[]}
        vaccinations={(vacRes.data ?? []) as Vaccination[]}
        vetName={vetName}
        today={new Date().toLocaleDateString('en-CA', { timeZone: 'America/Puerto_Rico' })}
        canNaturalDeath={hasDeathRole}
      />
    )
  }

  console.log('🔍 DEBUG - Horse ID:', id)

  const [
    horseRes, medsRes, vetlistRes, euthRes,
    drugsRes, vaccineTypesRes, diagRes, treatmentReportsRes, pmfReportsRes, vacRes,
    itemCodesRes, catalogItemsRes, vetName, canEuth, officialVet, isTech, profilesRes,
    referidosRes, alternatesMicrochipsRes, canManageMicrochip, markingsRes, canNaturalDeath,
  ] = await Promise.all([
    supabase.from('horses').select('*').eq('id', id).single(),
    supabase.from('medications').select('*').eq('horse_id', id).order('administered_at', { ascending: sort === 'asc' }),
    supabase.from('vetlist').select('*').eq('horse_id', id).order('fecha_ingreso', { ascending: false }),
    supabase.from('euthanasia').select('*').eq('horse_id', id).maybeSingle(),
    supabase.from('drugs').select('*').eq('active', true).order('nombre'),
    supabase.from('vaccine_types').select('*').eq('active', true).order('sort_order'),
    supabase.from('diagnosticos').select('*').eq('horse_id', id).order('fecha', { ascending: false }),
    supabase.from('treatment_reports').select('*, medications:treatment_report_medications(*, drug:drugs(nombre, categoria, tipo_restriccion))').eq('horse_id', id).order('fecha_tratamiento', { ascending: false }).limit(10),
    supabase.from('pmf_records').select('*, drug:drugs(nombre, categoria, tipo_restriccion)').eq('horse_id', id).order('fecha_tratamiento', { ascending: false }).limit(5),
    supabase.from('vaccinations').select('*, vaccine_types(name, validity_days)').eq('horse_id', id).order('fecha', { ascending: false }),
    supabase.from('treatment_report_item_codes').select('treatment_report_id, catalog_item_id'),
    supabase.from('catalog_items').select('id, name').eq('category', 'item_code'),
    getVetName(supabase, user),
    canRegisterEuthanasia(user.id, user.email!),
    isOfficialVet(user.id, user.email!),
    isTechnician(user.id, user.email!),
    supabase.from('profiles').select('id, first_name, last_name, license_number'),
    supabase.from('horse_referidos').select('*').eq('horse_id', id).order('fecha_marcado', { ascending: false }),
    supabase.from('horse_alternate_microchips').select('*').eq('horse_id', id).order('created_at'),
    can(user, 'horses.microchip_alternate', 'full'),
    supabase.from('horse_markings').select('mark_part_id, text1, text2').eq('horse_id', id),
    can(user, 'horses.natural_death_modal', 'full'),
  ])

  const horse = horseRes.data as Horse
  // Tipo de muerte (natural o eutanasia), para diferenciarlo en la cabecera.
  const { data: muerteRow } = horse.status === 'deceased'
    ? await supabase.from('muertes').select('tipo, fecha, referencia').eq('horse_id', id).maybeSingle()
    : { data: null }
  // Perfil restringido: no se muestran medicaciones, informes ni diagnósticos.
  const medications = restrictedProfile ? [] : (medsRes.data ?? []) as Medication[]
  // Perfil restringido: no se muestra historial de vetlist.
  const vetlist = restrictedProfile ? [] : (vetlistRes.data ?? []) as VetlistEntry[]

  const euthanasiaRecord = euthRes.data as EuthanasiaRecord | null
  const drugs = (drugsRes.data ?? []) as Drug[]
  const vaccineTypes = (vaccineTypesRes.data ?? []) as VaccineType[]
  const diagnosticos = restrictedProfile ? [] : (diagRes.data ?? []) as Diagnostico[]
  const treatmentReports = restrictedProfile ? [] : (treatmentReportsRes.data ?? []) as (TreatmentReport & { drug?: { nombre: string; categoria?: string; tipo_restriccion?: string } })[]
  const pmfReports = restrictedProfile ? [] : (pmfReportsRes.data ?? []) as (TreatmentReport & { drug?: { nombre: string; categoria?: string; tipo_restriccion?: string } })[]
  const vaccinations = (vacRes.data ?? []) as Vaccination[]
  const referidos = (referidosRes.data ?? []) as HorseReferido[]
  const activeReferido = referidos.find(r => !r.fecha_resuelto && !r.vetlist_id) ?? null
  const alternateMicrochips = (alternatesMicrochipsRes.data ?? []) as any[]
  const markings = (markingsRes.data ?? []) as any[]

  // DEBUG
  console.log('🔍 DEBUG - Horse:', horse.name, 'Markings count:', markings.length)

  // Create a map of vet_name -> license_number
  const licenseMap: Record<string, string> = {}
  if (profilesRes.data) {
    (profilesRes.data as any[]).forEach(p => {
      if (p.license_number) {
        const fullName = `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim()
        if (fullName) {
          licenseMap[fullName] = p.license_number
        }
      }
    })
  }

  // Map EALLC item codes for treatment reports
  const allItemCodes = (itemCodesRes.data ?? []) as { treatment_report_id: string; catalog_item_id: string }[]
  const allCatalogItems = (catalogItemsRes.data ?? []) as { id: string; name: string }[]
  const treatmentReportIds = new Set(treatmentReports.map(t => t.id))
  const itemCodesForThisHorse = allItemCodes.filter(ic => treatmentReportIds.has(ic.treatment_report_id))
  const catalogItemMap = Object.fromEntries(allCatalogItems.map(ci => [ci.id, ci.name]))
  const reportItemCodesMap = Object.fromEntries(
    treatmentReports.map(tr => [
      tr.id,
      itemCodesForThisHorse
        .filter(ic => ic.treatment_report_id === tr.id)
        .map(ic => catalogItemMap[ic.catalog_item_id])
        .filter(Boolean)
    ])
  )

  const vetlistActiva = vetlist.find(e => !e.fecha_egreso) ?? null

  const today = new Date().toISOString().split('T')[0]
  let diasRestantes: number | null = null
  if (vetlistActiva?.fecha_fin_descanso) {
    diasRestantes = Math.floor(
      (new Date(vetlistActiva.fecha_fin_descanso).getTime() - new Date(today).getTime()) / 86400000
    )
  }

  const userIsAdmin = await isAdmin(user.id, user.email!)

  return (
    <div style={{
      '--button-bg': PALETTE.primary.green,
      '--button-text': '#FFFFFF',
    } as React.CSSProperties}>
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-4 text-sm">
        <Link href="/horses" className="transition-colors hover:text-[#059669]" style={{ color: PALETTE.text.secondary }}>
          ← Caballos
        </Link>
        <span style={{ color: PALETTE.text.secondary }}>/</span>
        <span style={{ color: PALETTE.text.secondary }}>{horse.name}</span>
      </div>

      {/* Horse header */}
      <div className="flex items-center gap-4 mb-6">
        <div className="w-12 h-12 rounded-lg flex items-center justify-center text-lg font-bold flex-shrink-0"
          style={{ background: PALETTE.primary.green, color: '#FFFFFF' }}>
          {horse.name.slice(0, 2)}
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold mb-1" style={{ color: PALETTE.text.dark }}>{horse.name}</h1>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge className={`text-xs border ${COLOR_STYLE[horse.color] ?? 'bg-zinc-900 text-zinc-400 border-zinc-800'}`}>
              {horse.color}
            </Badge>
            <Badge className={`text-xs border ${STATUS_STYLE[horse.status] ?? ''}`}>
              {STATUS_LABEL[horse.status] ?? horse.status}
            </Badge>
            {muerteRow && (
              <Badge className="text-xs border bg-zinc-100 text-zinc-800 border-zinc-300"
                title={[muerteRow.fecha, muerteRow.referencia && `Ref: ${muerteRow.referencia}`].filter(Boolean).join(' · ')}>
                {muerteRow.tipo === 'natural' ? 'Muerte natural' : 'Eutanasia'}
              </Badge>
            )}
            {horse.red_flag && (
              <Badge className="text-xs border bg-red-100 text-red-800 border-red-300">
                Referido
              </Badge>
            )}
            {horse.registration && (
              <span className="text-xs" style={{ color: PALETTE.text.secondary }}>Reg. {horse.registration}</span>
            )}
            {horse.microchip && (
              <span className="font-mono text-xs px-1.5 py-0.5 rounded"
                style={{ background: PALETTE.background.lightAlt, color: PALETTE.primary.green }}>
                {horse.microchip}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Euthanasia banner */}
      {euthanasiaRecord && (
        <div className="rounded-lg px-4 py-3 mb-5 flex items-center gap-4"
          style={{ background: PALETTE.status.error + '15', border: `1px solid ${PALETTE.status.error}` }}>
          <div className="text-sm font-bold" style={{ color: PALETTE.status.error }}>
            CABALLO FALLECIDO — EUTANASIA REGISTRADA
          </div>
          <div className="text-xs ml-2" style={{ color: PALETTE.text.secondary }}>
            {euthanasiaRecord.fecha} · {euthanasiaRecord.vet_name}
          </div>
          {euthanasiaRecord.attachment_url && (
            <a href={euthanasiaRecord.attachment_url} target="_blank"
              className="ml-auto text-xs px-3 py-1.5 rounded-lg transition-colors"
              style={{ color: 'PALETTE.primary.green', background: 'PALETTE.primary.green10', border: '1px solid PALETTE.primary.green30' }}>
              Ver documento
            </a>
          )}
        </div>
      )}

      {/* Referido banner */}
      {horse.red_flag && (
        <div className="rounded-lg px-4 py-3 mb-5 flex items-center gap-4"
          style={{ background: '#dc262615', border: '1px solid #dc2626' }}>
          <div className="text-sm font-bold" style={{ color: '#dc2626' }}>
            REFERIDO — NO SE RECOMIENDA PARA CORRER
          </div>
          <div className="text-xs ml-2" style={{ color: PALETTE.text.secondary }}>
            {horse.red_flag_reason} · {horse.red_flag_by} · {horse.red_flag_date?.slice(0, 10)}
          </div>
        </div>
      )}

      {/* Actions (Client Component — manages modals + status update) */}
      <HorseActions
        horse={horse}
        vetlistActiva={vetlistActiva}
        activeReferido={activeReferido}
        canEuth={canEuth}
        canNaturalDeath={canNaturalDeath}
        restrictedProfile={restrictedProfile}
        isAdmin={userIsAdmin}
        isOfficialVet={officialVet}
        isTechnician={isTech}
        vetName={vetName}
        today={today}
        drugs={drugs}
        vaccineTypes={vaccineTypes}
        diasRestantes={diasRestantes}
      />

      {/* Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-5 lg:h-[calc(100vh-250px)]">

        {/* Left panel */}
        <div className="space-y-4">

          {/* Info */}
          <div className="rounded-lg p-5" style={{ background: PALETTE.background.white, border: `1px solid ${PALETTE.ui.border}` }}>
            <h3 className="text-xs font-semibold uppercase tracking-wider mb-4" style={{ color: PALETTE.text.primary }}>
              Información
            </h3>
            {[
              ['Propietario', horse.owner],
              ['Entrenador',  horse.trainer],
              ['Ubicación',   (horse as any).ubicacion],
              ['Nacimiento',  horse.birth_date],
              ['Género',      horse.gender],
              ['Color',       horse.color],
              ['Microchip',   horse.microchip],
              ['Tatuaje',     (horse as any).tattoo],
              ['Última Carrera', (horse as any).last_race_date],
              ['Último Trabajo', (horse as any).last_worked_date],
            ].map(([label, val]) => (
              <div key={label} className="flex justify-between items-center py-2"
                style={{ borderBottom: `1px solid ${PALETTE.ui.border}` }}>
                <span className="text-xs" style={{ color: PALETTE.text.secondary }}>{label}</span>
                <span className="text-xs font-semibold text-right max-w-36 break-all"
                  style={{ color: label === 'Microchip' && val ? PALETTE.primary.green : PALETTE.text.primary }}>
                  {val || '—'}
                </span>
              </div>
            ))}

            {/* Alternate microchips */}
            {(alternateMicrochips.length > 0 || canManageMicrochip) && (
              <div className="py-2" style={{ borderBottom: `1px solid ${PALETTE.ui.border}` }}>
                <span className="text-xs" style={{ color: PALETTE.text.secondary }}>Microchips Alternos</span>
                <AlternateMicrochips
                  horseId={id}
                  alternates={alternateMicrochips}
                  canManage={canManageMicrochip && !restrictedProfile}
                />
              </div>
            )}

            {/* Pedigrí section */}
            {((horse as any).padre || (horse as any).madre || (horse as any).raza || (horse as any).categoria) && (
              <div className="pt-3 mt-3 border-t" style={{ borderColor: PALETTE.ui.border }}>
                <h4 className="text-xs font-semibold mb-2" style={{ color: PALETTE.text.primary }}>Pedigrí</h4>
                <div className="flex flex-wrap gap-2">
                  <TooltipProvider>
                    {(horse as any).padre && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="text-xs px-2 py-1 rounded cursor-help"
                            style={{ background: `${PALETTE.primary.green}20`, color: PALETTE.primary.green, border: `1px solid ${PALETTE.primary.green}40` }}>
                            Padre
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>{(horse as any).padre}</TooltipContent>
                      </Tooltip>
                    )}
                    {(horse as any).madre && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="text-xs px-2 py-1 rounded cursor-help"
                            style={{ background: `#f97316` + '20', color: '#f97316', border: '1px solid #f9731640' }}>
                            Madre
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>{(horse as any).madre}</TooltipContent>
                      </Tooltip>
                    )}
                    {(horse as any).raza && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="text-xs px-2 py-1 rounded cursor-help"
                            style={{ background: '#8b5cf6' + '20', color: '#8b5cf6', border: '1px solid #8b5cf640' }}>
                            Raza
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>{(horse as any).raza}</TooltipContent>
                      </Tooltip>
                    )}
                    {(horse as any).categoria && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="text-xs px-2 py-1 rounded cursor-help"
                            style={{ background: '#06b6d4' + '20', color: '#06b6d4', border: '1px solid #06b6d440' }}>
                            Categoría
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>{(horse as any).categoria}</TooltipContent>
                      </Tooltip>
                    )}
                    {!restrictedProfile && <MarkingsButton markings={markings} />}
                  </TooltipProvider>
                </div>
              </div>
            )}

          </div>

          {/* Vetlist history */}
          {vetlist.length > 0 && (
            <div className="rounded-lg p-5" style={{ background: PALETTE.background.white, border: `1px solid ${PALETTE.ui.border}` }}>
              <h3 className="text-xs font-semibold uppercase tracking-wider mb-4" style={{ color: PALETTE.text.primary }}>
                Historial Vetlist
              </h3>
              {vetlist.map(entry => (
                <div key={entry.id} className="py-2" style={{ borderBottom: '1px solid #1e2235' }}>
                  <div className="flex items-center gap-2 mb-1">
                    <Badge className={`text-xs border ${entry.fecha_egreso ? 'bg-green-950 text-green-400 border-green-900' : 'bg-red-950 text-red-400 border-red-900'}`}>
                      {entry.fecha_egreso ? 'Liberado' : 'Activo'}
                    </Badge>
                    <span className="text-xs" style={{ color: PALETTE.text.primary }}>{entry.motivo}</span>
                  </div>
                  <div className="text-xs" style={{ color: PALETTE.text.primary }}>
                    {entry.fecha_ingreso}{entry.fecha_egreso ? ` → ${entry.fecha_egreso}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Clinical summary */}
          <div className="rounded-lg p-5" style={{ background: PALETTE.background.white, border: `1px solid ${PALETTE.ui.border}` }}>
            <h3 className="text-xs font-semibold uppercase tracking-wider mb-4" style={{ color: PALETTE.text.primary }}>
              Resumen Clínico
            </h3>
            {!restrictedProfile && (
              <>
                <div className="flex justify-between items-center py-2" style={{ borderBottom: `1px solid ${PALETTE.ui.border}` }}>
                  <span className="text-xs" style={{ color: PALETTE.text.secondary }}>Total Registros</span>
                  <span className="text-2xl font-bold tabular-nums" style={{ color: PALETTE.primary.green }}>{medications.length + treatmentReports.length + diagnosticos.length}</span>
                </div>
                <div className="flex justify-between items-center py-2" style={{ borderBottom: `1px solid ${PALETTE.ui.border}` }}>
                  <span className="text-xs" style={{ color: PALETTE.text.secondary }}>Veces en Vetlist</span>
                  <span className="text-lg font-bold tabular-nums" style={{ color: '#d97706' }}>{vetlist.length}</span>
                </div>
              </>
            )}
            <div className="flex justify-between items-center py-2" style={{ borderBottom: `1px solid ${PALETTE.ui.border}` }}>
              <span className="text-xs" style={{ color: PALETTE.text.secondary }}>Veces Referido</span>
              <span className="text-lg font-bold tabular-nums" style={{ color: '#dc2626' }}>{referidos.length}</span>
            </div>
            {medications[0] && (
              <>
                <div className="flex justify-between py-2" style={{ borderBottom: `1px solid ${PALETTE.ui.border}` }}>
                  <span className="text-xs" style={{ color: PALETTE.text.secondary }}>Último</span>
                  <span className="text-xs font-semibold" style={{ color: PALETTE.text.primary }}>{medications[0].administered_at}</span>
                </div>
                <div className="flex justify-between py-2" style={{ borderBottom: `1px solid ${PALETTE.ui.border}` }}>
                  <span className="text-xs" style={{ color: PALETTE.text.secondary }}>Veterinario</span>
                  <span className="text-xs text-right max-w-32 font-semibold" style={{ color: PALETTE.text.primary }}>{medications[0].vet_name}</span>
                </div>
              </>
            )}
            {vaccineTypes.length > 0 && (
              <div className="pt-2">
                <div className="text-xs font-semibold mb-2" style={{ color: PALETTE.text.primary }}>Vacunas</div>
                {vaccineTypes.map(vt => {
                  const lastVac = vaccinations.find(v => v.vaccine_type_id === vt.id)
                  let status = 'No aplicada'
                  let statusColor = PALETTE.text.secondary

                  if (lastVac) {
                    const vencDate = new Date(new Date(lastVac.fecha).getTime() + vt.validity_days * 24 * 60 * 60 * 1000)
                    const today = new Date()
                    const daysUntilExpiry = Math.floor((vencDate.getTime() - today.getTime()) / (24 * 60 * 60 * 1000))

                    if (daysUntilExpiry < 0) {
                      status = 'Vencida'
                      statusColor = '#dc2626'
                    } else if (daysUntilExpiry <= vt.warning_days) {
                      status = 'Por Vencer'
                      statusColor = '#f97316'
                    } else {
                      status = 'Vigente'
                      statusColor = PALETTE.primary.green
                    }
                  }

                  return (
                    <div key={vt.id} className="flex justify-between items-center py-1.5 text-xs"
                      style={{ borderBottom: `1px solid ${PALETTE.ui.border}` }}>
                      <span style={{ color: PALETTE.text.secondary }}>{vt.name}</span>
                      <div className="flex items-center gap-2">
                        {lastVac?.pdf_path && (
                          <VaccinationPdfButton
                            vaccinationId={lastVac.id}
                            pdfPath={lastVac.pdf_path}
                            pdfName={lastVac.pdf_name}
                          />
                        )}
                        <span style={{ color: statusColor, fontWeight: '600' }}>{status}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Timeline */}
        <div className="rounded-lg p-6 flex flex-col overflow-hidden" style={{ background: PALETTE.background.white, border: `1px solid ${PALETTE.ui.border}` }}>
          <div className="flex items-center justify-between mb-6 flex-shrink-0">
            <h2 className="text-base font-semibold" style={{ color: PALETTE.text.dark }}>Historial Médico</h2>
            <div className="flex gap-1">
              {[['desc', 'Más reciente'], ['asc', 'Más antiguo']].map(([val, label]) => (
                <Link key={val} href={`?sort=${val}`}
                  className="px-3 py-1 text-xs rounded-md font-medium transition-colors"
                  style={sort === val
                    ? { background: `${PALETTE.primary.green}20`, color: PALETTE.primary.green, border: `1px solid ${PALETTE.primary.green}60` }
                    : { color: PALETTE.text.secondary, border: `1px solid ${PALETTE.ui.border}` }}>
                  {label}
                </Link>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
          {medications.length === 0 && treatmentReports.length === 0 && pmfReports.length === 0 && diagnosticos.length === 0 && vaccinations.length === 0 ? (
            <div className="text-center py-14">
              <div className="text-base font-semibold mb-1" style={{ color: PALETTE.text.primary }}>Sin registros médicos</div>
              <div className="text-sm" style={{ color: PALETTE.text.primary }}>Este caballo no tiene medicamentos ni informes de tratamiento registrados aún.</div>
            </div>
          ) : (
            <div className="relative pl-9">
              {/* Timeline line */}
              <div className="absolute left-[15px] top-4 bottom-4 w-0.5"
                style={{ background: `linear-gradient(to bottom, ${PALETTE.primary.green} 0%, ${PALETTE.primary.green}30 100%)` }} />

              {(() => {
                // Combine medications, treatment reports, PMF records, diagnosticos, and vaccinations
                const combinedRecords = [
                  ...medications.map((m: any) => ({ ...m, recordType: 'medication' })),
                  ...treatmentReports.map((t: any) => ({ ...t, recordType: 'treatmentReport' })),
                  ...pmfReports.map((p: any) => ({ ...p, recordType: 'pmfReport' })),
                  ...diagnosticos.map((d: any) => ({ ...d, recordType: 'diagnostico' })),
                  ...vaccinations.map((v: any) => ({ ...v, recordType: 'vaccination' }))
                ].sort((a: any, b: any) => {
                  // Primary sort key: extract full date+time when available
                  const getFullDateTime = (item: any): number => {
                    if (item.recordType === 'treatmentReport' || item.recordType === 'pmfReport') {
                      if (item.hora_tratamiento) {
                        return new Date(`${item.fecha_tratamiento}T${item.hora_tratamiento}`).getTime()
                      }
                      return new Date(item.fecha_tratamiento).getTime()
                    }
                    const dateField = item.recordType === 'medication' ? item.administered_at : item.fecha
                    return new Date(dateField).getTime()
                  }

                  // Secondary sort key (tiebreak): created_at timestamp
                  const getCreatedAt = (item: any): number => {
                    return item.created_at ? new Date(item.created_at).getTime() : 0
                  }

                  const primaryA = getFullDateTime(a)
                  const primaryB = getFullDateTime(b)

                  let result: number
                  if (primaryA !== primaryB) {
                    result = primaryA - primaryB
                  } else {
                    result = getCreatedAt(a) - getCreatedAt(b)
                  }

                  // Respect the sort toggle: ascending means oldest first, descending means newest first
                  return sort === 'asc' ? result : -result
                })

                return combinedRecords.map((item: any, i: number) => {
                  if (item.recordType === 'medication') {
                    const m = item
                    const color = TYPE_COLORS[m.type] ?? 'PALETTE.primary.green'
                    const [rfg, rbg] = m.tipo_restriccion ? (RESTRICTION_STYLE[m.tipo_restriccion] ?? ['#9ca3af', '#1e2235']) : ['#9ca3af', '#1e2235']
                    return (
                      <div key={`med-${m.id}`} className={`relative ${i < combinedRecords.length - 1 ? 'mb-5' : ''}`}>
                        {/* Animated Capsule Dot */}
                        <div className="absolute -left-6 top-1/2 -translate-y-1/2 flex-shrink-0">
                          <AnimatedCapsuleDot />
                        </div>

                    <div className="rounded-lg p-4"
                      style={{ background: '#F1F5F9', border: `1px solid ${PALETTE.ui.border}`, borderLeft: `3px solid ${color}` }}>
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="text-sm font-semibold" style={{ color: PALETTE.primary.green }}>{m.drug}</span>
                            {m.type && (
                              <Badge className="text-xs" style={{ background: 'PALETTE.text.secondary22', color: PALETTE.text.primary, border: 'none' }}>
                                {m.type}
                              </Badge>
                            )}
                            {m.proposito && (
                              <Badge className="text-xs" style={{ background: '#34d39922', color: '#34d399', border: 'none' }}>
                                {m.proposito}
                              </Badge>
                            )}
                            {m.tipo_restriccion && (
                              <Badge className="text-xs" style={{ background: rbg, color: rfg, border: 'none' }}>
                                {m.tipo_restriccion}
                              </Badge>
                            )}
                            {m.detection_time_horas && (
                              <span className="text-xs font-semibold" style={{ color: '#f97316' }}>
                                Detección: {m.detection_time_horas}h
                              </span>
                            )}
                            {m.withdrawal_time_horas && (
                              <span className="text-xs font-semibold" style={{ color: '#f97316' }}>
                                Restr.: {m.withdrawal_time_horas}h
                              </span>
                            )}
                          </div>
                          <div className="text-xs" style={{ color: PALETTE.text.primary }}>
                            {m.vet_name}{m.drug_categoria ? ` · ${m.drug_categoria}` : ''}{licenseMap[m.vet_name] ? ` · Lic. ${licenseMap[m.vet_name]}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="text-xs whitespace-nowrap" style={{ color: PALETTE.text.primary }}>
                            {m.administered_at}
                          </span>
                          {userIsAdmin && (
                            <ConfirmDeleteButton
                              action={deleteMedication.bind(null, horse.id, m.id)}
                              message="¿Eliminar este registro?"
                              className="p-1 rounded transition-colors hover:text-red-400"
                              style={{ color: PALETTE.text.primary, background: 'none', border: 'none', cursor: 'pointer' }}>
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <polyline points="3 6 5 6 21 6"/>
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
                              </svg>
                            </ConfirmDeleteButton>
                          )}
                        </div>
                      </div>

                      <div className="flex gap-5 flex-wrap">
                        <div>
                          <div className="text-xs uppercase tracking-wider mb-0.5 font-semibold" style={{ color: PALETTE.text.primary }}>Dosis</div>
                          <div className="text-sm font-mono" style={{ color: PALETTE.text.secondary }}>{m.dose}</div>
                        </div>
                        {m.quantity && (
                          <div>
                            <div className="text-xs uppercase tracking-wider mb-0.5 font-semibold" style={{ color: PALETTE.text.primary }}>Cantidad</div>
                            <div className="text-sm" style={{ color: PALETTE.text.secondary }}>{m.quantity}</div>
                          </div>
                        )}
                        {m.notes && (
                          <div className="flex-1 min-w-0">
                            <div className="text-xs uppercase tracking-wider mb-0.5" style={{ color: PALETTE.text.primary }}>Notas</div>
                            <div className="text-sm" style={{ color: '#9ca3af' }}>{m.notes}</div>
                          </div>
                        )}
                        {m.drug_notas && (
                          <div className="flex-1 min-w-36">
                            <div className="text-xs uppercase tracking-wider mb-0.5" style={{ color: '#f97316' }}>Regulatorio</div>
                            <div className="text-xs leading-relaxed italic" style={{ color: '#9ca3af' }}>{m.drug_notas}</div>
                          </div>
                        )}
                      </div>

                      {m.attachment_url && (
                        <div className="mt-3">
                          <a href={m.attachment_url} target="_blank"
                            className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md transition-colors"
                            style={{ color: 'PALETTE.primary.green', background: 'PALETTE.primary.green10', border: '1px solid PALETTE.primary.green30' }}>
                            📄 {m.attachment_url.endsWith('.pdf') ? 'Ver PDF' : 'Ver imagen'}
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                    )
                  } else if (item.recordType === 'treatmentReport' || item.recordType === 'pmfReport') {
                    // Treatment Report or PMF Record
                    const t = item
                    const estadoColorMap: Record<string, [string, string]> = {
                      borrador: ['#9ca3af', '#f3f4f6'],
                      sometido: ['#f59e0b', '#fffbeb'],
                      radicado: ['#10b981', '#ecfdf5'],
                    }
                    const [textColor, bgColor] = estadoColorMap[t.estado] || ['#9ca3af', '#f3f4f6']
                    const color = item.recordType === 'pmfReport' ? '#ec4899' : '#06b6d4'
                    const isTreatmentReport = item.recordType === 'treatmentReport'
                    const artLabel = item.recordType === 'pmfReport' ? 'Art. 1412' : null
                    const reportCodes = isTreatmentReport ? reportItemCodesMap[t.id] || [] : []
                    const reportHref = isTreatmentReport ? `/treatment-reports/${t.id}` : undefined
                    const esPendienteRevision = isTreatmentReport && t.created_for_vet_id && t.created_for_vet_id !== t.created_by && !t.reviewed_by

                    return (
                      <div key={`report-${t.id}`} className={`relative ${i < combinedRecords.length - 1 ? 'mb-5' : ''}`}>
                        {/* Animated Capsule Dot */}
                        <div className="absolute -left-6 top-1/2 -translate-y-1/2 flex-shrink-0">
                          <AnimatedCapsuleDot />
                        </div>

                        {reportHref ? (
                          <Link href={reportHref} className="block transition-colors hover:opacity-80">
                            <div
                              className="flex items-start gap-4 p-4 rounded-lg border"
                              style={{ background: '#F1F5F9', borderColor: PALETTE.ui.border, borderLeftColor: color, borderLeftWidth: '3px', borderLeftStyle: 'solid' }}>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-2">
                              <span className="text-sm font-semibold" style={{ color: PALETTE.primary.green }}>
                                {t.medications && t.medications.length > 1 ? `${t.medications.length} medicamentos` : 'Medicamento'}
                              </span>
                              {esPendienteRevision && (
                                <Badge className="text-xs" style={{ background: '#fffbeb', color: '#dc2626', border: 'none' }}>
                                  Pendiente Revisión
                                </Badge>
                              )}
                              {artLabel && (
                                <span className="text-xs" style={{ color: PALETTE.text.secondary }}>{artLabel}</span>
                              )}
                            </div>

                            {/* Veterinario */}
                            <div className="text-xs mb-2" style={{ color: PALETTE.text.secondary }}>
                              {t.vet_autorizado_nombre}{licenseMap[t.vet_autorizado_nombre] ? ` · Lic. ${licenseMap[t.vet_autorizado_nombre]}` : ''}{t.profiles?.license_number ? ` · Lic. ${t.profiles.license_number}` : ''}
                            </div>

                            {/* Diagnóstico */}
                            <div className="text-xs mb-2" style={{ color: PALETTE.text.secondary }}>
                              <span className="font-medium" style={{ color: PALETTE.text.primary }}>Dx:</span> {t.diagnostico.substring(0, 80)}
                              {t.diagnostico.length > 80 ? '...' : ''}
                            </div>

                            {/* Códigos */}
                            {reportCodes.length > 0 && (
                              <div className="flex gap-1.5 flex-wrap mb-3">
                                {reportCodes.map((codeName: string) => {
                                  const codePart = codeName.split(' — ')[0]
                                  return (
                                    <Badge key={codeName} className="text-xs" style={{ background: '#e0f2fe', color: '#0c4a6e', border: 'none' }}>
                                      {codePart}
                                    </Badge>
                                  )
                                })}
                              </div>
                            )}

                            {/* Medicamentos */}
                            {t.medications && t.medications.length > 0 ? (
                              <div className="space-y-2">
                                {t.medications.map((med: any, idx: number) => (
                                  <div key={med.id} className="text-xs p-2 rounded" style={{ background: '#f0f9ff', borderLeft: `2px solid ${PALETTE.primary.green}` }}>
                                    <div style={{ color: PALETTE.text.primary }}>
                                      <span className="font-semibold">{med.drug?.nombre || '—'}</span>
                                      {med.drug?.categoria && <span style={{ color: PALETTE.text.secondary }}> · {med.drug.categoria}</span>}
                                    </div>
                                    <div style={{ color: PALETTE.text.secondary }}>
                                      {med.dosis} {med.dosis_unidad || 'mg'}{med.nivel_dosificacion ? ` · ${med.nivel_dosificacion}` : ''}
                                    </div>
                                    {med.drug?.tipo_restriccion && (
                                      <div style={{ color: '#f97316', fontSize: '0.75rem' }}>
                                        Restricción: {med.drug.tipo_restriccion}{med.tiempo_restriccion ? ` · ${med.tiempo_restriccion}h` : ''}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-xs" style={{ color: PALETTE.text.primary }}>
                                <span className="font-semibold">{t.dosis} {t.dosis_unidad}</span>
                              </div>
                            )}
                          </div>
                          <div className="text-xs text-right flex-shrink-0" style={{ color: PALETTE.text.primary }}>
                            <div style={{ fontWeight: '600' }}>{t.fecha_tratamiento}</div>
                          </div>
                            </div>
                          </Link>
                        ) : (
                          <div
                            className="flex items-start gap-4 p-4 rounded-lg border"
                            style={{ background: '#F1F5F9', borderColor: PALETTE.ui.border, borderLeftColor: color, borderLeftWidth: '3px', borderLeftStyle: 'solid' }}>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap mb-2">
                                <span className="text-sm font-semibold" style={{ color: PALETTE.primary.green }}>
                                  {t.medications && t.medications.length > 1 ? `${t.medications.length} medicamentos` : 'Medicamento'}
                                </span>
                                <Badge className="text-xs" style={{ background: bgColor, color: textColor, border: 'none' }}>
                                  {t.estado.charAt(0).toUpperCase() + t.estado.slice(1)}
                                </Badge>
                                {artLabel && (
                                  <span className="text-xs" style={{ color: PALETTE.text.secondary }}>{artLabel}</span>
                                )}
                              </div>

                              {/* Veterinario */}
                              <div className="text-xs mb-2" style={{ color: PALETTE.text.secondary }}>
                                {t.vet_autorizado_nombre}{licenseMap[t.vet_autorizado_nombre] ? ` · Lic. ${licenseMap[t.vet_autorizado_nombre]}` : ''}{t.profiles?.license_number ? ` · Lic. ${t.profiles.license_number}` : ''}
                              </div>

                              {/* Diagnóstico */}
                              <div className="text-xs mb-2" style={{ color: PALETTE.text.secondary }}>
                                <span className="font-medium" style={{ color: PALETTE.text.primary }}>Dx:</span> {t.diagnostico.substring(0, 80)}
                                {t.diagnostico.length > 80 ? '...' : ''}
                              </div>

                              {/* Códigos */}
                              {reportCodes.length > 0 && (
                                <div className="flex gap-1.5 flex-wrap mb-3">
                                  {reportCodes.map((codeName: string) => {
                                    const codePart = codeName.split(' — ')[0]
                                    return (
                                      <Badge key={codeName} className="text-xs" style={{ background: '#e0f2fe', color: '#0c4a6e', border: 'none' }}>
                                        {codePart}
                                      </Badge>
                                    )
                                  })}
                                </div>
                              )}

                              {/* Medicamentos */}
                              {t.medications && t.medications.length > 0 ? (
                                <div className="space-y-2">
                                  {t.medications.map((med: any, idx: number) => (
                                    <div key={med.id} className="text-xs p-2 rounded" style={{ background: '#f0f9ff', borderLeft: `2px solid ${PALETTE.primary.green}` }}>
                                      <div style={{ color: PALETTE.text.primary }}>
                                        <span className="font-semibold">{med.drug?.nombre || '—'}</span>
                                        {med.drug?.categoria && <span style={{ color: PALETTE.text.secondary }}> · {med.drug.categoria}</span>}
                                      </div>
                                      <div style={{ color: PALETTE.text.secondary }}>
                                        {med.dosis} {med.dosis_unidad || 'mg'}{med.nivel_dosificacion ? ` · ${med.nivel_dosificacion}` : ''}
                                      </div>
                                      {med.created_at && (
                                        <div style={{ color: PALETTE.text.secondary, fontSize: '0.7rem' }}>
                                          {new Date(med.created_at).toLocaleString('es-ES')}
                                        </div>
                                      )}
                                      {med.drug?.tipo_restriccion && (
                                        <div style={{ color: '#f97316', fontSize: '0.75rem' }}>
                                          Restricción: {med.drug.tipo_restriccion}{med.tiempo_restriccion ? ` · ${med.tiempo_restriccion}h` : ''}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-xs" style={{ color: PALETTE.text.primary }}>
                                  <span className="font-semibold">{t.dosis} {t.dosis_unidad}</span>
                                </div>
                              )}
                            </div>
                            <div className="flex flex-col items-end gap-2 flex-shrink-0">
                              <div className="text-xs text-right" style={{ color: PALETTE.text.primary, fontWeight: '600' }}>
                                {t.fecha_tratamiento}
                              </div>
                              {(t.created_by === user.id || userIsAdmin) && (
                                <Link href={`/treatment-reports/${t.id}/edit`}>
                                  <button className="text-xs px-2 py-1 rounded transition-colors" style={{ background: PALETTE.primary.green + '20', color: PALETTE.primary.green, border: `1px solid ${PALETTE.primary.green}40` }}>
                                    Editar
                                  </button>
                                </Link>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  } else if (item.recordType === 'vaccination') {
                    // Vaccination
                    const v = item
                    const color = '#1f9d6b'
                    const nextVaccinationDate = new Date(new Date(v.fecha).getTime() + 365 * 24 * 60 * 60 * 1000)
                      .toISOString()
                      .split('T')[0]

                    return (
                      <div key={`vac-${v.id}`} className={`relative ${i < combinedRecords.length - 1 ? 'mb-5' : ''}`}>
                        {/* Animated Vaccination Dot */}
                        <div className="absolute -left-6 top-1/2 -translate-y-1/2 flex-shrink-0">
                          <AnimatedVaccinationDot />
                        </div>

                        <div
                          className="flex items-start gap-4 p-4 rounded-lg border"
                          style={{ background: '#F1F5F9', borderColor: PALETTE.ui.border, borderLeftColor: color, borderLeftWidth: '3px', borderLeftStyle: 'solid' }}>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-2">
                              <span className="text-sm font-semibold" style={{ color }}>{v.vaccine_types?.name ?? 'Vacunación'}</span>
                            </div>
                            <div className="text-xs mb-1" style={{ color: PALETTE.text.primary }}>
                              <span className="font-medium">{v.vet_name}{licenseMap[v.vet_name] ? ` · Lic. ${licenseMap[v.vet_name]}` : ''}</span>{v.profiles?.license_number ? <span> · Lic. {v.profiles.license_number}</span> : ''}
                              {v.notas && <span> · {v.notas}</span>}
                            </div>
                            <div className="text-xs" style={{ color: PALETTE.text.secondary }}>
                              Próxima: {(() => {
                                const validityDays = v.vaccine_types?.validity_days ?? 365
                                return new Date(new Date(v.fecha).getTime() + validityDays * 24 * 60 * 60 * 1000)
                                  .toISOString()
                                  .split('T')[0]
                              })()}
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-2 flex-shrink-0">
                            <div className="text-xs" style={{ color: PALETTE.text.primary }}>
                              {v.fecha}
                            </div>
                            {v.pdf_path && (
                              <VaccinationPdfButton
                                vaccinationId={v.id}
                                pdfPath={v.pdf_path}
                                pdfName={v.pdf_name}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  } else {
                    // Diagnostico
                    const d = item
                    const color = '#8b5cf6'

                    return (
                      <div key={`diag-${d.id}`} className={`relative ${i < combinedRecords.length - 1 ? 'mb-5' : ''}`}>
                        {/* Animated Diagnostico Dot */}
                        <div className="absolute -left-6 top-1/2 -translate-y-1/2 flex-shrink-0">
                          <AnimatedDiagnosticoDot />
                        </div>

                        <div
                          className="flex items-start gap-4 p-4 rounded-lg border"
                          style={{ background: '#F1F5F9', borderColor: PALETTE.ui.border, borderLeftColor: color, borderLeftWidth: '3px', borderLeftStyle: 'solid' }}>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-2">
                              <span className="text-sm font-semibold" style={{ color: color }}>
                                {d.diagnostico}
                              </span>
                              {d.severidad && (
                                <Badge className="text-xs" style={{ background: '#7c3aed22', color: '#c084fc', border: 'none' }}>
                                  {d.severidad}
                                </Badge>
                              )}
                              {d.recomendar_vetlist && (
                                <Badge className="text-xs" style={{ background: '#f8717122', color: '#f87171', border: 'none' }}>
                                  Recomendado
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs" style={{ color: PALETTE.text.primary }}>
                              <span className="font-medium">{d.vet_name}</span>{d.profiles?.license_number ? <span> · Lic. {d.profiles.license_number}</span> : ''}
                            </div>
                          </div>
                          <div className="text-xs text-right flex-shrink-0" style={{ color: PALETTE.text.primary }}>
                            {d.fecha}
                          </div>
                        </div>
                      </div>
                    )
                  }
                })
              })()}
            </div>
          )}
          </div>
        </div>

      </div>
    </div>
  )
}
