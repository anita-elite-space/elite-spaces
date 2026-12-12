/** All money is stored as integer paise. */
export const rupeesToPaise = (rupees: number) => Math.round(rupees * 100);
export const paiseToRupees = (paise: number) => paise / 100;
export const commissionPaise = (amountPaise: number, percent: number) => Math.round((amountPaise * percent) / 100);
/** "₹585.84" or "₹600" for messages (integer paise in, no float maths on stored values). */
export const formatPaise = (paise: number) => {
  const rupees = Math.floor(paise / 100).toLocaleString('en-IN');
  const rest = paise % 100;
  return `₹${rupees}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
};
