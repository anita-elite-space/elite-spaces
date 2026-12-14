// Razorpay's fee on a payment, split in proportion between the booking price and the refundable deposit.
// (A small helper of its own so payments and damage claims can share it without importing each other.)
export function feeSplit(pay: Record<string, unknown>): { priceFee: number; depositFee: number } {
  const total = Number(pay.amount_paise);
  const deposit = Number(pay.deposit_paise ?? 0);
  const fee = Number(pay.fee_paise ?? 0);
  const depositFee = total > 0 && deposit > 0 ? Math.round((fee * deposit) / total) : 0;
  return { priceFee: fee - depositFee, depositFee };
}
