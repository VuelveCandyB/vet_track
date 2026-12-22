'use client'
import { useRef, useState, useTransition } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { registerNaturalDeath } from '@/lib/actions/natural-death'
import { PALETTE } from '@/lib/palette'

interface Props {
  open: boolean
  onClose: () => void
  horseId: string
  horseName: string
  today: string
}

export default function NaturalDeathModal({ open, onClose, horseId, horseName, today }: Props) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const formRef = useRef<HTMLFormElement>(null)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!confirm('¿Confirmas el registro de muerte natural? Esta acción marcará al caballo como Fallecido.')) return
    setError('')
    const formData = new FormData(formRef.current!)
    startTransition(async () => {
      const result = await registerNaturalDeath(horseId, formData)
      if (result.error) {
        setError(result.error)
        return
      }
      onClose()
    })
  }

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto"
        style={{ background: PALETTE.background.white, border: `1px solid ${PALETTE.ui.border}` }}>
        <DialogHeader>
          <DialogTitle style={{ color: PALETTE.text.dark }}>Registro de Muerte Natural</DialogTitle>
          <p className="text-xs" style={{ color: PALETTE.text.secondary }}>{horseName}</p>
        </DialogHeader>

        <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider" style={{ color: PALETTE.text.secondary }}>
              Fecha de muerte *
            </Label>
            <Input type="date" name="fecha" required defaultValue={today} />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider" style={{ color: PALETTE.text.secondary }}>
              Referencia del aviso *
            </Label>
            <Input name="referencia" required maxLength={200}
              placeholder="Asunto o fecha del correo de seguridad" />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider" style={{ color: PALETTE.text.secondary }}>
              Notas *
            </Label>
            <Textarea name="notas" required rows={3} maxLength={1000}
              placeholder="Circunstancias del hallazgo, si corresponde..." />
          </div>

          {error && (
            <div role="alert" className="rounded-lg px-3 py-2.5 text-sm"
              style={{ background: PALETTE.form.errorBg, border: `1px solid ${PALETTE.status.error}`, color: '#fca5a5' }}>
              {error}
            </div>
          )}

          <div className="flex gap-3">
            <Button type="submit" disabled={pending} className="flex-1"
              style={{ background: PALETTE.primary.green, color: '#FFFFFF' }}>
              {pending ? 'Guardando...' : 'Registrar Muerte Natural'}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Cancelar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
