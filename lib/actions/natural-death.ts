'use server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireUser, can } from '@/lib/auth'
import { logActivity } from './activity-log'

export type RegisterNaturalDeathResult = { error?: string }

export async function registerNaturalDeath(horseId: string, formData: FormData): Promise<RegisterNaturalDeathResult> {
  const user = await requireUser()
  const allowed = await can(user, 'horses.natural_death_modal', 'full')
  if (!allowed) throw new Error('Acceso denegado')

  const fecha = formData.get('fecha')
  if (typeof fecha !== 'string' || !fecha) return { error: 'La fecha de muerte es obligatoria.' }

  const referencia = ((formData.get('referencia') as string) || '').trim()
  if (!referencia) return { error: 'La referencia del aviso es obligatoria.' }
  const notas = ((formData.get('notas') as string) || '').trim()
  if (!notas) return { error: 'Las notas son obligatorias.' }

  const supabase = await createClient()
  const { data: muerteId, error } = await supabase.rpc('register_death', {
    p_horse_id:               horseId,
    p_tipo:                   'natural',
    p_fecha:                  fecha,
    p_motivo:                 null,
    p_notas:                  notas,
    p_referencia:             referencia,
    p_vet_name:               null,
    p_fecha_ultima_carrera:   null,
    p_propietario_notificado: null,
    p_attachment_url:         null,
  })

  if (error || !muerteId) {
    return { error: 'No se pudo registrar la muerte. Verifica que el caballo no tenga ya una muerte registrada.' }
  }

  await logActivity({
    user,
    action: 'muerte.natural.create',
    entityType: 'muerte',
    entityId: muerteId as string,
    horseId,
    description: `Registró muerte natural${referencia ? ` (ref: ${referencia})` : ''}`,
  })

  revalidatePath(`/horses/${horseId}`)
  return {}
}
