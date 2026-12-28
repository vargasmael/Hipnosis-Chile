/**
 * Administradores maestros. Mantener igual que isMasterAdmin() en firestore.rules.
 * El correo del dueño ya está registrado; el otro solo cuenta si está verificado,
 * para que nadie obtenga acceso con solo crear una cuenta con ese correo.
 */
export function isMasterAdmin(email?: string | null, emailVerified?: boolean): boolean {
  const clean = (email || '').toLowerCase().trim();
  return (
    clean === 'vargasmael@gmail.com' ||
    (clean === 'admin@re-programa.cl' && emailVerified === true)
  );
}
