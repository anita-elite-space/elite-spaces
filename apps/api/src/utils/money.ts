/** All money is stored as integer paise. */
export const rupeesToPaise = (rupees: number) => Math.round(rupees * 100);
export const paiseToRupees = (paise: number) => paise / 100;
export const commissionPaise = (amountPaise: number, percent: number) => Math.round((amountPaise * percent) / 100);
