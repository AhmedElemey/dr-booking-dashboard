import { TestBed } from '@angular/core/testing';

import { Slot } from '../core/api/models';
import { ClinicTime } from '../core/time/clinic-time.service';
import { provideTestTranslations } from '../../testing/test-providers';
import { SlotPicker } from './slot-picker';

const slotAt = (id: string, startsAt: string): Slot => ({
  id,
  doctorId: 'd1',
  startsAt,
  endsAt: startsAt,
  status: 'Open',
});

describe('SlotPicker and the days the doctor is away', () => {
  let clinicTime: ClinicTime;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SlotPicker],
      providers: [provideTestTranslations('en')],
    });
    clinicTime = TestBed.inject(ClinicTime);
  });

  const dayAt = (days: number, hour = 9) => {
    const day = clinicTime.today();
    const shifted = new Date(`${day}T00:00:00Z`);
    shifted.setUTCDate(shifted.getUTCDate() + days);
    return `${shifted.toISOString().slice(0, 10)}T${String(hour).padStart(2, '0')}:00:00.000Z`;
  };

  it('never offers a day the doctor is away, even when the API still lists slots on it', () => {
    const away = clinicTime.dateKey(dayAt(1));
    const fixture = TestBed.createComponent(SlotPicker);
    fixture.componentRef.setInput('slots', [slotAt('a', dayAt(1)), slotAt('b', dayAt(2))]);
    fixture.componentRef.setInput('leaveDates', [away]);
    fixture.detectChanges();

    const days = (fixture.componentInstance as unknown as { days: () => { key: string }[] }).days();
    expect(days.map((d) => d.key)).toEqual([clinicTime.dateKey(dayAt(2))]);
  });

  it('offers every day when the doctor is not away', () => {
    const fixture = TestBed.createComponent(SlotPicker);
    fixture.componentRef.setInput('slots', [slotAt('a', dayAt(1)), slotAt('b', dayAt(2))]);
    fixture.detectChanges();

    const days = (fixture.componentInstance as unknown as { days: () => { key: string }[] }).days();
    expect(days.length).toBe(2);
  });
});
