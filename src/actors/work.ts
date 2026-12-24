/** what people can be busy with, apart from leaning and painting; `sit`: can be done on a seat, `stand`: on one's feet */
export const WORK = {
  read: { sit: true, stand: true }, knit: { sit: true, stand: false }, eat: { sit: true, stand: false },
  write: { sit: true, stand: false },
  ears: { sit: true, stand: true }, sweep: { sit: false, stand: true }, phone: { sit: true, stand: true },
  pocket: { sit: false, stand: true },
} as const;
export type Work = keyof typeof WORK;
