'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import VetlistModal from './vetlist-modal'
import VetlistReleaseModal from './vetlist-release-modal'
import EuthanasiaModal from './euthanasia-modal'
import NaturalDeathModal from './natural-death-modal'
import VaccinationModal from './vaccination-modal'
import RedFlagModal from './red-flag-modal'
import ConfirmDeleteButton from '@/components/admin/confirm-delete-button'
import { clearRedFlag } from '@/lib/actions/horses'
import { PALETTE } from '@/lib/palette'
import type { Horse, VetlistEntry, HorseReferido, Drug, VaccineType } from '@/lib/types'

type ModalType = 'vetlist' | 'release' | 'euthanasia' | 'natural_death' | 'vaccination' | 'redflag' | null

interface Props {
  horse: Horse
  vetlistActiva: VetlistEntry | null
  activeReferido: HorseReferido | null
  canEuth: boolean
  canNaturalDeath: boolean
  restrictedProfile?: boolean
  isAdmin: boolean
  isOfficialVet: boolean
  isTechnician: boolean
  vetName: string
  today: string
  drugs: Drug[]
  vaccineTypes: VaccineType[]
  diasRestantes: number | null
}

export default function HorseActions({
  horse, vetlistActiva, activeReferido, canEuth, canNaturalDeath, restrictedProfile = false, isAdmin, isOfficialVet, isTechnician, vetName, today,
  drugs, vaccineTypes, diasRestantes,
}: Props) {
  const [open, setOpen] = useState<ModalType>(null)
  const [, startTransition] = useTransition()
  const router = useRouter()

  function closeAndRefresh() {
    setOpen(null)
    router.refresh()
  }

  const isDead = horse.status === 'deceased'

  // Perfil restringido (registro de muertes / vacunador): solo Registrar Vacuna y Registrar Muerte Natural.
  if (restrictedProfile) {
    return (
      <>
        {!isDead && (
          <div className="grid grid-cols-2 gap-2 mb-6 sm:flex sm:flex-wrap sm:justify-end">
            {canNaturalDeath && (
              <Button onClick={() => setOpen('natural_death')} size="sm"
                className="text-sm font-semibold min-w-fit w-full sm:w-auto"
                style={{ background: PALETTE.primary.green, color: '#FFFFFF' }}>
                Registrar Muerte Natural
              </Button>
            )}
            <Button onClick={() => setOpen('vaccination')} size="sm"
              className="text-sm font-semibold min-w-fit w-full sm:w-auto"
              style={{ background: PALETTE.primary.green, color: '#FFFFFF' }}>
              Registrar Vacuna
            </Button>
          </div>
        )}
        <NaturalDeathModal
          open={open === 'natural_death'} onClose={closeAndRefresh}
          horseId={horse.id} horseName={horse.name} today={today}
        />
        <VaccinationModal
          open={open === 'vaccination'} onClose={closeAndRefresh}
          horseId={horse.id} horseName={horse.name}
          vetName={vetName} today={today} vaccineTypes={vaccineTypes}
        />
      </>
    )
  }

  return (
    <>
      {/* Vetlist banner */}
      {vetlistActiva && (
        <div className="rounded-xl px-4 py-3 mb-5 flex items-center gap-4"
          style={{ background: '#2e0d0d', border: '1px solid #f8717160' }}>
          <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{ background: '#3a1010' }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold" style={{ color: '#f87171' }}>CABALLO EN VETLIST</div>
            <div className="text-xs mt-0.5" style={{ color: '#9ca3af' }}>
              Ingresó el {vetlistActiva.fecha_ingreso} · Motivo: {vetlistActiva.motivo}
              {vetlistActiva.descripcion && ` · ${vetlistActiva.descripcion}`}
            </div>
            {diasRestantes !== null && (
              <div className="mt-1.5">
                {diasRestantes > 0 && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full"
                    style={{ color: '#fb923c', background: '#2e1a0d' }}>
                    {diasRestantes} día{diasRestantes !== 1 ? 's' : ''} para poder correr
                  </span>
                )}
                {diasRestantes === 0 && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full"
                    style={{ color: '#facc15', background: '#2e2a0d' }}>
                    Hoy vence el período de descanso
                  </span>
                )}
                {diasRestantes < 0 && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full"
                    style={{ color: '#4ade80', background: '#0d2e1a' }}>
                    Período de descanso completado
                  </span>
                )}
              </div>
            )}
          </div>
          <Button
            onClick={() => setOpen('release')}
            disabled={!isOfficialVet}
            className="flex-shrink-0 text-sm font-semibold"
            style={{
              background: isOfficialVet ? PALETTE.primary.green : '#ccc',
              color: '#FFFFFF',
              cursor: isOfficialVet ? 'pointer' : 'not-allowed',
              opacity: isOfficialVet ? 1 : 0.6,
            }}
            title={!isOfficialVet ? 'Solo veterinarios oficiales pueden liberar de vetlist' : undefined}
          >
            Liberar de Vetlist
          </Button>
        </div>
      )}

      {/* Action buttons row */}
      {!isDead && (
        <div className="grid grid-cols-2 gap-2 mb-6 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
          {/* Vetlist button — only if referido exists */}
          {!vetlistActiva && activeReferido && (
            <Button
              onClick={() => setOpen('vetlist')}
              size="sm"
              disabled={!isOfficialVet}
              className="text-sm font-semibold min-w-fit w-full sm:w-auto"
              style={{
                background: isOfficialVet ? PALETTE.primary.green : '#ccc',
                color: '#FFFFFF',
                cursor: isOfficialVet ? 'pointer' : 'not-allowed',
                opacity: isOfficialVet ? 1 : 0.6,
              }}
              title={!isOfficialVet ? 'Solo veterinarios oficiales pueden usar vetlist' : undefined}
            >
              <svg className="mr-1.5" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>
              </svg>
              Approve to Vetlist
            </Button>
          )}

          {/* Euthanasia button */}
          {canEuth && (
            <Button onClick={() => setOpen('euthanasia')} size="sm"
              className="text-sm font-semibold min-w-fit w-full sm:w-auto"
              style={{ background: PALETTE.primary.green, color: '#FFFFFF' }}>
              Registrar Eutanasia
            </Button>
          )}

          {/* Natural death button */}
          {canNaturalDeath && (
            <Button onClick={() => setOpen('natural_death')} size="sm"
              className="text-sm font-semibold min-w-fit w-full sm:w-auto"
              style={{ background: PALETTE.primary.green, color: '#FFFFFF' }}>
              Registrar Muerte Natural
            </Button>
          )}

          {/* Medication button — now uses treatment reports form */}
          {isOfficialVet && !isAdmin ? (
            <Button size="sm" disabled
              className="text-sm font-semibold min-w-fit w-full sm:w-auto"
              style={{ background: '#ccc', color: '#FFFFFF', cursor: 'not-allowed', opacity: 0.6 }}
              title="Los veterinarios oficiales no pueden registrar medicamentos">
              Registrar Medicamento
            </Button>
          ) : (
            <Link href={`/treatment-reports/new?horse_id=${horse.id}`}>
              <Button size="sm"
                className="text-sm font-semibold min-w-fit w-full sm:w-auto"
                style={{ background: PALETTE.primary.green, color: '#FFFFFF' }}>
                Registrar Medicamento
              </Button>
            </Link>
          )}

          {/* Vaccination button */}
          <Button onClick={() => setOpen('vaccination')} size="sm" disabled={isOfficialVet && !isAdmin}
            className="text-sm font-semibold min-w-fit w-full sm:w-auto"
            style={{
              background: isOfficialVet && !isAdmin ? '#ccc' : PALETTE.primary.green,
              color: '#FFFFFF',
              cursor: isOfficialVet && !isAdmin ? 'not-allowed' : 'pointer',
              opacity: isOfficialVet && !isAdmin ? 0.6 : 1,
            }}
            title={isOfficialVet && !isAdmin ? 'Los veterinarios oficiales no pueden registrar vacunas' : undefined}>
            Registrar Vacuna
          </Button>

          {/* Referido buttons */}
          {horse.red_flag || vetlistActiva ? (
            <ConfirmDeleteButton
              action={async () => {
                await clearRedFlag(horse.id)
                router.refresh()
              }}
              message="¿Quitar el Referido? El caballo volverá a ser recomendado para correr."
              className="text-sm font-semibold min-w-fit w-full sm:w-auto px-3 py-1.5 rounded-md transition-colors"
              style={{ background: '#666', color: '#FFFFFF' }}
            >
              Quitar Referido
            </ConfirmDeleteButton>
          ) : (
            <Button onClick={() => setOpen('redflag')} size="sm" disabled={isTechnician}
              className="text-sm font-semibold min-w-fit w-full sm:w-auto"
              style={{
                background: isTechnician ? '#ccc' : '#dc2626',
                color: '#FFFFFF',
                cursor: isTechnician ? 'not-allowed' : 'pointer',
                opacity: isTechnician ? 0.6 : 1,
              }}
              title={isTechnician ? 'Los técnicos no pueden referir caballos' : undefined}>
              Marcar Referido
            </Button>
          )}
        </div>
      )}

      {/* Modals */}
      <VetlistModal
        open={open === 'vetlist'} onClose={closeAndRefresh}
        horseId={horse.id} horseName={horse.name}
        vetName={vetName} today={today}
        activeReferido={activeReferido}
      />
      {vetlistActiva && (
        <VetlistReleaseModal
          open={open === 'release'} onClose={closeAndRefresh}
          horseId={horse.id} horseName={horse.name}
          entry={vetlistActiva} vetName={vetName} today={today}
        />
      )}
      <EuthanasiaModal
        open={open === 'euthanasia'} onClose={closeAndRefresh}
        horseId={horse.id} horseName={horse.name}
        vetName={vetName} today={today}
      />
      <NaturalDeathModal
        open={open === 'natural_death'} onClose={closeAndRefresh}
        horseId={horse.id} horseName={horse.name} today={today}
      />
      <VaccinationModal
        open={open === 'vaccination'} onClose={closeAndRefresh}
        horseId={horse.id} horseName={horse.name}
        vetName={vetName} today={today} vaccineTypes={vaccineTypes}
      />
      <RedFlagModal
        open={open === 'redflag'} onClose={closeAndRefresh}
        horseId={horse.id} horseName={horse.name}
        horseTrainer={horse.trainer}
      />
    </>
  )
}
