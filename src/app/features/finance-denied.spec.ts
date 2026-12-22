import { answer, setupPage } from '../../testing/phase2';
import { Advances } from './advances/advances';
import { Expenses } from './expenses/expenses';
import { Payroll } from './payroll/payroll';

/**
 * Item 8 of Ahmed's Dec 22 round: a member of staff who is not allowed on a finance screen used to get
 * an empty table and a toast; the page itself now says «غير مصرح», in Arabic and in English.
 */
describe('a refused finance page', () => {
  const denied = { code: 'FORBIDDEN', title: 'ممنوع', status: 403 };

  const cases = [
    { name: 'payroll', component: Payroll, path: '/dashboard/payslips', title: 'Payroll' },
    { name: 'expenses', component: Expenses, path: '/dashboard/expenses', title: 'Expenses' },
    { name: 'advances', component: Advances, path: '/dashboard/advances', title: 'Advances' },
  ] as const;

  for (const c of cases) {
    it(`says «غير مصرح» on the ${c.name} page`, async () => {
      const h = setupPage(c.component as never, { role: 'ClinicStaff', isClinicAdmin: false, lang: 'ar' });
      h.fixture.detectChanges();
      // Whatever the page reads on the way in (doctors, staff, balances) is allowed to be empty.
      h.backend.match((r) => r.method === 'GET' && !r.url.includes(c.path)).forEach((r) => r.flush([] as never));
      const list = h.backend.match((r) => r.method === 'GET' && r.url.endsWith(c.path));
      expect(list.length).toBe(1);
      list[0].flush(denied as never, { status: 403, statusText: 'Forbidden' });
      await h.settle();

      expect(h.el.querySelector('[role=alert]')?.textContent?.trim()).toBe('غير مصرح');
      // The refusal is on the page, so it is not also thrown at the member as a toast.
      expect(h.snackOpen).not.toHaveBeenCalled();
    });
  }
});
