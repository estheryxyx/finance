// UK (England) take-home estimate, 2026/27 thresholds (frozen through 2030/31).
// Approximation: pension treated as net-pay (reduces income tax, not NI).
export interface TakeHome {
  gross: number;
  pension: number;
  incomeTax: number;
  ni: number;
  studentLoan: number;
  net: number;
  netMonthly: number;
}

const PA = 12570;
const BASIC_BAND = 37700;
const ADDITIONAL = 125140;
const NI_PT = 12570;
const NI_UEL = 50270;
const SL = { none: Infinity, plan2: 29385, plan5: 25000 } as const;

export function takeHome(gross: number, pensionPct: number, loan: keyof typeof SL = 'none'): TakeHome {
  const pension = (gross * pensionPct) / 100;
  const taxable = Math.max(0, gross - pension);
  const allowance = Math.max(0, PA - Math.max(0, taxable - 100000) / 2);
  const overPA = Math.max(0, taxable - allowance);
  const basic = Math.min(overPA, BASIC_BAND);
  const additional = Math.max(0, taxable - ADDITIONAL);
  const higher = Math.max(0, overPA - basic - additional);
  const incomeTax = basic * 0.2 + higher * 0.4 + additional * 0.45;
  const ni = Math.max(0, Math.min(gross, NI_UEL) - NI_PT) * 0.08 + Math.max(0, gross - NI_UEL) * 0.02;
  const studentLoan = Math.max(0, gross - SL[loan]) * 0.09;
  const net = gross - pension - incomeTax - ni - studentLoan;
  return { gross, pension, incomeTax, ni, studentLoan, net, netMonthly: net / 12 };
}
