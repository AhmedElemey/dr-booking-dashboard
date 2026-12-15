import { Injectable, inject } from '@angular/core';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { TranslateService } from '@ngx-translate/core';

/**
 * In an Arabic (right-to-left) paragraph the browser reorders a bare run of numbers, so "1 - 3 of 3" came out as
 * "of 3 3 - 1". Each number is wrapped in a left-to-right isolate so it keeps its own order while the words around it
 * follow the page direction.
 */
const LRI = '\u2066';
const PDI = '\u2069';
const isolate = (value: number | string): string => `${LRI}${value}${PDI}`;

/**
 * The Material paginator ships English labels and an English range string. Both follow the dashboard's language
 * here, so the paginator stops being the one English island on an Arabic page.
 */
@Injectable()
export class LocalizedPaginatorIntl extends MatPaginatorIntl {
  private readonly translate = inject(TranslateService);

  constructor() {
    super();
    this.translate.onLangChange.subscribe(() => this.applyLabels());
    this.applyLabels();
  }

  override getRangeLabel = (page: number, pageSize: number, length: number): string => {
    if (length === 0 || pageSize === 0) {
      return this.translate.instant('paginator.empty', { total: isolate(length) });
    }
    const start = page * pageSize;
    const end = Math.min(start + pageSize, length);
    return this.translate.instant('paginator.range', {
      start: isolate(start + 1),
      end: isolate(end),
      total: isolate(length),
    });
  };

  /** Material reads these fields when it renders; the change notification redraws an open paginator. */
  private applyLabels(): void {
    this.itemsPerPageLabel = this.translate.instant('paginator.itemsPerPage');
    this.firstPageLabel = this.translate.instant('paginator.firstPage');
    this.lastPageLabel = this.translate.instant('paginator.lastPage');
    this.nextPageLabel = this.translate.instant('paginator.nextPage');
    this.previousPageLabel = this.translate.instant('paginator.previousPage');
    this.changes.next();
  }
}
