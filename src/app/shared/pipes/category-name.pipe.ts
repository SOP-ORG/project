import { inject, Pipe, PipeTransform } from '@angular/core';
import { Category } from '../../core/models';
import { LanguageService } from '../../core/services/language.service';

/** يعرض nameAr أو nameEn حسب اللغة. */
@Pipe({ name: 'categoryName', pure: false })
export class CategoryNamePipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  transform(category: Pick<Category, 'nameAr' | 'nameEn'> | null | undefined): string {
    if (!category) return '';
    return this.language.lang() === 'ar' ? category.nameAr : category.nameEn;
  }
}
