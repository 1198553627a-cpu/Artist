// 提现手续费：固定 5%，归平台。金额内部按 8 位小数（最小单位 1e-8）整数运算，向下取整。
const SCALE = 100_000_000n;
export const WITHDRAWAL_FEE_PERCENT = 5;
export const WITHDRAWAL_FEE_NUMERATOR = 5n;
export const WITHDRAWAL_FEE_DENOMINATOR = 100n;

function parseAmount(input: string): bigint {
  if (!/^(0|[1-9]\d*)(\.\d{1,8})?$/.test(input)) throw new Error('invalid amount');
  const [whole, fraction = ''] = input.split('.');
  return BigInt(whole) * SCALE + BigInt((fraction + '00000000').slice(0, 8));
}

function formatAmount(units: bigint): string {
  const whole = units / SCALE;
  const fraction = (units % SCALE).toString().padStart(8, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export type WithdrawalFeeBreakdown = {
  grossAmount: string;
  feeAmount: string;
  netAmount: string;
  feePercent: number;
};

export function withdrawalFeeBreakdown(amount: string): WithdrawalFeeBreakdown {
  const gross = parseAmount(amount);
  if (gross <= 0n) throw new Error('amount must be positive');
  const fee = (gross * WITHDRAWAL_FEE_NUMERATOR) / WITHDRAWAL_FEE_DENOMINATOR;
  const net = gross - fee;
  return {
    grossAmount: formatAmount(gross),
    feeAmount: formatAmount(fee),
    netAmount: formatAmount(net),
    feePercent: WITHDRAWAL_FEE_PERCENT,
  };
}
