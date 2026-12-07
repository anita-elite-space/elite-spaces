export const IST = 'Asia/Kolkata';
export const SLOT_MINUTES = 30;
export const formatIst = (d: Date) => d.toLocaleString('en-IN', { timeZone: IST });
