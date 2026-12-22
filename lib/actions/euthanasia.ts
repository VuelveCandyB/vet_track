'use server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireUser, can } from '@/lib/auth'
import { getVetName } from './shared'
import { logActivity } from './activity-log'

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'])
const MAX_SIZE = 10 * 1024 * 1024

export type CreateEuthanasiaResult = { error?: string }

export async function createEuthanasia(horseId: string, formData: FormData): Promise<CreateEuthanasiaResult> {
  const user = await requireUser()
  const allowed = await can(user, 'horses.euthanasia_modal', 'special')
  if (!allowed) throw new Error('Acceso denegado')

  // Autorización del propietario: obligatoria en servidor, no solo en el formulario.
  if (formData.get('propietario_notificado') !== 'on') {
    return { error: 'Debes confirmar que el propietario fue notificado y autorizó la eutanasia.' }
  }

  const fecha = formData.get('fecha')
  const motivo = formData.get('motivo')
  if (typeof fecha !== 'string' || !fecha) return { error: 'La fecha de muerte es obligatoria.' }
  if (typeof motivo !== 'string' || !motivo.trim()) return { error: 'El motivo o diagnóstico es obligatorio.' }

  const supabase = await createClient()
  const vetName = await getVetName(supabase, user)

  let attachmentUrl: string | null = null
  const file = formData.get('attachment') as File | null
  if (file && file.size > 0) {
    if (file.size > MAX_SIZE) return { error: 'El adjunto supera el máximo de 10 MB.' }
    if (!ALLOWED_TYPES.has(file.type)) return { error: 'Tipo de adjunto no permitido. Usa PDF o imagen.' }

    const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'bin'
    const { randomUUID } = await import('crypto')
    const path = `euthanasia/${horseId}/${randomUUID()}.${ext}`
    const buffer = Buffer.from(await file.arrayBuffer())
    const { error: uploadError } = await supabase.storage.from('med-attachments').upload(path, buffer, {
      contentType: file.type, upsert: false,
    })
    if (uploadError) {
      return { error: 'No se pudo subir el adjunto. Intenta de nuevo; el registro no fue guardado.' }
    }
    const { data } = supabase.storage.from('med-attachments').getPublicUrl(path)
    attachmentUrl = data.publicUrl
  }

  // register_death inserta la eutanasia, la muerte y marca al caballo en una sola transacción:
  // si algo falla, no queda ningún cambio a medias.
  const { data: muerteId, error } = await supabase.rpc('register_death', {
    p_horse_id:               horseId,
    p_tipo:                   'eutanasia',
    p_fecha:                  fecha,
    p_motivo:                 motivo,
    p_notas:                  null,
    p_referencia:             null,
    p_vet_name:               vetName,
    p_fecha_ultima_carrera:   (formData.get('fecha_ultima_carrera') as string) || null,
    p_propietario_notificado: true,
    p_attachment_url:         attachmentUrl,
  })

  if (error || !muerteId) {
    return { error: 'No se pudo guardar el registro de eutanasia. Intenta de nuevo.' }
  }

  // Log activity
  await logActivity({
    user,
    action: 'euthanasia.create',
    entityType: 'euthanasia',
    entityId: muerteId as string,
    horseId,
    description: `Registró eutanasia: ${motivo}`,
  })

  revalidatePath(`/horses/${horseId}`)
  return {}
}
