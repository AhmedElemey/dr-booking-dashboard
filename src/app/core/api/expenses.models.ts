// Expenses and the money-out view (backend: Features/Finance). Money is decimal EGP and days are clinic-local.

/** One kind of spending the clinic keeps. The five starters are created the first time the list is read. */
export interface ExpenseCategory {
  id: string;
  name: string;
  isSystem: boolean;
}

/**
 * One expense. `isAutomatic` is the salaries row payroll writes when a payslip is marked paid, and `payslipId` says
 * which payslip it records; the money-out view leaves that row out of its expenses total.
 */
export interface Expense {
  id: string;
  categoryId: string;
  categoryName: string;
  amountEgp: number;
  spentOn: string;
  note: string | null;
  isAutomatic: boolean;
  payslipId: string | null;
  status: string;
  voidedAt: string | null;
  voidedReason: string | null;
  createdByUserId: string;
  createdAt: string;
  hasReceipt: boolean;
  receiptFileName: string | null;
  receiptBytes: number | null;
  receiptUploadedAt: string | null;
}

/** A new expense. The category must be one of this clinic's and not the salaries one. */
export interface CreateExpense {
  categoryId: string | null;
  amountEgp: number | null;
  spentOn: string | null;
  note: string | null;
}

export interface ExpensesQuery {
  from?: string;
  to?: string;
  categoryId?: string | null;
  status?: string | null;
}

/** What the clinic spent in one category over the range. */
export interface MoneyOutCategory {
  categoryId: string;
  name: string;
  totalEgp: number;
  count: number;
}

/** One month of money out, split by what it was. */
export interface MoneyOutMonth {
  month: string;
  advancesEgp: number;
  advanceCount: number;
  payslipsEgp: number;
  payslipCount: number;
  expensesEgp: number;
  expenseCount: number;
  totalEgp: number;
}

/**
 * Money out over a range: advances on the day they were handed over, the net of payslips on the day they were marked
 * paid, and expenses on the day they were spent without the automatic salaries rows.
 */
export interface MoneyOut {
  from: string;
  to: string;
  advancesEgp: number;
  advanceCount: number;
  payslipsEgp: number;
  payslipCount: number;
  expensesEgp: number;
  expenseCount: number;
  totalEgp: number;
  expensesByCategory: MoneyOutCategory[];
  months: MoneyOutMonth[];
}

/** The receipt of an expense as the upload answers it: where to read it back, what it was called, its size. */
export interface ExpenseReceipt {
  url: string;
  fileName: string;
  bytes: number;
}
