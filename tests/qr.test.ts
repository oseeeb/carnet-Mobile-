import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import { expect, it } from 'vitest';

it('un lecteur standard relit la carte, accents compris, à la taille maximale', () => {
  const texte = 'URGENCE / EMERGENCY\nAïcha Mbarga\nALLERGIES: Pénicilline\n' + 'é'.repeat(700);
  qrcode.stringToBytes = (s: string) => [...new TextEncoder().encode(s)];
  const q = qrcode(0, 'M');
  q.addData(texte, 'Byte'); q.make();
  const n = q.getModuleCount(), m = 4, l = (n + 8) * m, px = new Uint8ClampedArray(l * l * 4).fill(255);
  for (let y = 0; y < l; y++) for (let x = 0; x < l; x++) {
    const i = Math.floor(y / m) - 4, j = Math.floor(x / m) - 4;
    if (i >= 0 && j >= 0 && i < n && j < n && q.isDark(i, j)) px.fill(0, (y * l + x) * 4, (y * l + x) * 4 + 3);
  }
  const r = jsQR(px, l, l);
  expect(new TextDecoder().decode(new Uint8Array(r!.binaryData))).toBe(texte);
});
