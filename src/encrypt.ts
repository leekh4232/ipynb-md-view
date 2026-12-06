// Password protection for the printed PDF, as NotePDF does it: AES-256, the
// user password also unlocks owner rights, and only annotations and form
// filling are allowed (no printing, copying or editing).
import { PDFDocument } from '@cantoo/pdf-lib';

export async function encryptPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(bytes);
  pdf.encrypt({
    userPassword: password,
    ownerPassword: password,
    permissions: { printing: false, modifying: false, copying: false, annotating: true, fillingForms: true },
    algorithm: 'AES-256',
  } as Parameters<PDFDocument['encrypt']>[0]);
  return pdf.save();
}
