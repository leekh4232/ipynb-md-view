// Password protection for the printed PDF, as NotePDF does it: AES-256, an
// owner password that lifts the limits (the user password when not given) and
// NotePDF's permission names (default: annotations and form filling only).
import { PDFDocument } from '@cantoo/pdf-lib';

export async function encryptPdf(
  bytes: Uint8Array,
  password: string,
  options: { ownerPassword?: string; permissions?: string[] } = {}
): Promise<Uint8Array> {
  const allowed = options.permissions ?? ['annot-forms'];
  const pdf = await PDFDocument.load(bytes);
  pdf.encrypt({
    userPassword: password,
    ownerPassword: options.ownerPassword || password,
    permissions: {
      printing: allowed.includes('print') ? 'highResolution' : false,
      modifying: allowed.includes('modify'),
      copying: allowed.includes('copy'),
      annotating: allowed.includes('annot-forms'),
      fillingForms: allowed.includes('annot-forms'),
    },
    algorithm: 'AES-256',
  } as Parameters<PDFDocument['encrypt']>[0]);
  return pdf.save();
}
