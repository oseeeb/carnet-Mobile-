import { registerPlugin } from '@capacitor/core';
export const CarnetNatif = registerPlugin('CarnetNatif', { web: () => import('./web.js').then((m) => new m.CarnetNatifWeb()) });
