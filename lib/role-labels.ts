export function getRoleLabel(role: string): string {
  const labels: Record<string, string> = {
    'authorized_vet': 'Veterinario Autorizado',
    'official_vet': 'Veterinario Oficial',
    'director': 'Director',
    'euthanasia': 'Personal de Eutanasia',
    'death_registrar': 'Registro de Muertes',
    'technician': 'Técnico',
    'vaccinator': 'Vacunador',
    'admin': 'Administrador',
  }
  return labels[role] || role
}
