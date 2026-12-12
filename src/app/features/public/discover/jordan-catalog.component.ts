import { filterJordanEntries } from '../../../core/data/jordan-catalog.utils';
import { MatIconModule } from '@angular/material/icon';
import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { JORDAN_ENTRIES, JordanEntry, LocalText } from '../../../core/data/jordan-catalog';
import { LanguageService } from '../../../core/services/language.service';

@Component({
  selector: 'app-jordan-catalog',
  imports: [RouterLink, MatIconModule],
  template: `
    @if (intro()) {
      <header class="directory-intro">
        <div>
          <h2>{{ text('من عمّان، لمناسبتك', 'From Amman, for your occasion') }}</h2>
          <p>
            {{
              text(
                'شركات ومنتجات وخدمات من مصادرها الرسمية. الأسعار والتوفر تؤكّد مع الجهة مباشرة.',
                'Companies, products and services from official sources. Confirm prices and availability directly.'
              )
            }}
          </p>
        </div>
        <a routerLink="/discover" [queryParams]="{ kind: kind(), q: query() || null }"
          >{{ text('استكشف الدليل', 'Explore the directory') }}
          <mat-icon aria-hidden="true">north_east</mat-icon></a
        >
      </header>
    }
    <div class="jordan-grid" [style.--directory-columns]="columns()" aria-live="polite">
      @for (item of entries(); track item.id) {
        <article class="jordan-card" [class.product-card]="item.kind === 'product'">
          <a
            class="entry-picture"
            [routerLink]="['/discover', item.id]"
            [attr.aria-label]="local(item.name)"
          >
            @if (imageFailures().has(item.id)) {
              <span class="image-unavailable">{{
                text('الصورة غير متاحة', 'Image unavailable')
              }}</span>
            } @else {
              <img
                [src]="item.image"
                [alt]="local(item.name)"
                loading="lazy"
                decoding="async"
                width="640"
                height="480"
                (error)="imageFallback(item.id)"
              />
            }
            @if (item.illustrative) {
              <span class="photo-note">{{ text('صورة توضيحية', 'Illustrative image') }}</span>
            }
          </a>
          <div class="entry-body">
            <div class="entry-meta">
              <span>{{ companyName(item) }}</span><span>{{ local(item.city) }}</span>
            </div>
            <h3>
              <a [routerLink]="['/discover', item.id]">{{ local(item.name) }}</a>
            </h3>
            <p>{{ local(item.description) }}</p>
            <div class="entry-bottom">
              <div>
                @if (item.publishedPriceJod) {
                  <strong>{{ item.publishedPriceJod }} {{ text('د.أ', 'JOD') }}</strong>
                  <small>{{
                    text('سعر منشور · يؤكّد لدى البائع', 'Published price · confirm with seller')
                  }}</small>
                } @else {
                  <strong>{{
                    item.kind === 'business'
                      ? text('تعرف على الجهة', 'Meet the company')
                      : text('السعر حسب الطلب', 'Price on enquiry')
                  }}</strong>
                }
              </div>
              <a
                class="entry-arrow"
                [routerLink]="['/discover', item.id]"
                [attr.aria-label]="text('تفاصيل ', 'Details for ') + local(item.name)"
                ><mat-icon aria-hidden="true">north_east</mat-icon></a
              >
            </div>
          </div>
        </article>
      } @empty {
        <p class="directory-empty">
          {{
            text(
              'ما لقينا نتائج. جرّب اسم جهة أو خدمة ثانية.',
              'No matches. Try another company or service.'
            )
          }}
        </p>
      }
    </div>
  `,
  styleUrl: './jordan-catalog.scss',
})
export class JordanCatalogComponent {
  readonly kind = input<string>('all');
  readonly ids = input<string[]>([]);
  readonly query = input('');
  readonly offer = input('');
  readonly company = input('');
  readonly limit = input(100);
  readonly columns = input(3);
  readonly intro = input(false);
  private readonly language = inject(LanguageService);
  protected readonly entries = computed(() =>
    filterJordanEntries(this.kind(), this.query(), this.offer(), this.company())
      .filter((e) => !this.ids().length || this.ids().includes(e.id))
      .slice(0, this.limit()),
  );
  protected text(ar: string, en: string): string {
    return this.language.lang() === 'ar' ? ar : en;
  }
  protected local(value: LocalText): string {
    return value[this.language.lang() === 'ar' ? 'ar' : 'en'];
  }
  protected companyName(entry: JordanEntry): string {
    const company = JORDAN_ENTRIES.find((e) => e.id === entry.companyId);
    return company
      ? this.local(company.name)
      : this.text('دليل الجهات الأردنية', 'Jordan company directory');
  }
  protected readonly imageFailures = signal(new Set<string>());
  protected imageFallback(id: string): void {
    this.imageFailures.update((ids) => new Set([...ids, id]));
  }
}
