import { Pipe, PipeTransform } from '@angular/core';

import { displayPhone } from '../core/format/phone';

/**
 * Renders a phone number in the +20 form everywhere the dashboard shows one, so a number typed locally
 * (01012345678) and one stored internationally (+201012345678) read the same. Pair it with `class="ltr-text"`
 * so the number keeps its own direction in Arabic.
 */
@Pipe({ name: 'phone' })
export class PhonePipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return displayPhone(value);
  }
}
