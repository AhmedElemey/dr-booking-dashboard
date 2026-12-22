import { setupPage } from '../../testing/phase2';
import { BarChart, HBarList } from './charts';

/**
 * The chart's numbers are also a table for a screen reader. Each row is one period and each cell is
 * one series, so a row must read that period's values and never the first few of the list (Ahmed,
 * Dec 22, 2026).
 */
describe('bar chart', () => {
  function open() {
    const h = setupPage(BarChart);
    h.fixture.componentRef.setInput('labels', ['10 Nov', '11 Nov', '12 Nov', '13 Nov']);
    h.fixture.componentRef.setInput('label', 'Revenue in each period');
    h.fixture.componentRef.setInput('series', [
      { name: 'Expected', values: [100, 200, 300, 400], color: 'red' },
      { name: 'Collected', values: [10, 20, 30, 40], color: 'green' },
    ]);
    h.fixture.componentRef.setInput('format', (n: number) => `${n} EGP`);
    h.fixture.detectChanges();
    return h;
  }

  const rows = (el: HTMLElement) =>
    [...el.querySelectorAll('table.sr-only tbody tr')].map((tr) => ({
      head: tr.querySelector('th')!.textContent!.trim(),
      cells: [...tr.querySelectorAll('td')].map((td) => td.textContent!.trim()),
    }));

  it('gives each row the values of its own period', () => {
    const h = open();
    expect(rows(h.el)).toEqual([
      { head: '10 Nov', cells: ['100 EGP', '10 EGP'] },
      { head: '11 Nov', cells: ['200 EGP', '20 EGP'] },
      { head: '12 Nov', cells: ['300 EGP', '30 EGP'] },
      { head: '13 Nov', cells: ['400 EGP', '40 EGP'] },
    ]);
  });

  it('names every series in the table header and shows a missing value as zero', () => {
    const h = open();
    const headers = [...h.el.querySelectorAll('table.sr-only thead th')].map((th) =>
      th.textContent!.trim(),
    );
    expect(headers).toEqual(['', 'Expected', 'Collected']);

    h.fixture.componentRef.setInput('series', [
      { name: 'Expected', values: [100, 200], color: 'red' },
    ]);
    h.fixture.detectChanges();
    expect(rows(h.el).map((r) => r.cells)).toEqual([['100 EGP'], ['200 EGP'], ['0 EGP'], ['0 EGP']]);
  });
});

describe('horizontal bar list', () => {
  it('shows the formatted number beside each bar', () => {
    const h = setupPage(HBarList);
    h.fixture.componentRef.setInput('items', [{ name: 'Dr Sara', values: [1200, 900] }]);
    h.fixture.componentRef.setInput('colors', ['red', 'green']);
    h.fixture.componentRef.setInput('format', (n: number) => `${n} EGP`);
    h.fixture.detectChanges();
    const nums = [...h.el.querySelectorAll('.nums span')].map((s) => s.textContent!.trim());
    expect(nums).toEqual(['1200 EGP', '900 EGP']);
  });
});
