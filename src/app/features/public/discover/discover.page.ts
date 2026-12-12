import { filterJordanEntries } from '../../../core/data/jordan-catalog.utils';
import { MatIconModule } from '@angular/material/icon';
import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { JORDAN_ENTRIES, LocalText } from '../../../core/data/jordan-catalog';
import { LanguageService } from '../../../core/services/language.service';
import { JordanCatalogComponent } from './jordan-catalog.component';

@Component({
  selector: 'app-discover-page',
  imports: [FormsModule, RouterLink, JordanCatalogComponent, MatIconModule],
  template: `
    <section class="directory-page">
      @if (id()) {
        @if (entry(); as item) {
          <a class="back-link" routerLink="/discover">{{
            text('رجوع للدليل', 'Back to directory')
          }}</a>
          <article class="detail-layout">
            <div class="detail-image">
              <img [src]="item.image" [alt]="local(item.name)" width="1200" height="900" />
              <small>{{
                item.illustrative
                  ? text('صورة توضيحية للأجواء', 'Illustrative mood image')
                  : text(
                      'الصورة من موقع الجهة — المصدر بالأسفل',
                      'Image from the company website — source below'
                    )
              }}</small>
            </div>
            <div class="detail-copy">
              <h1>{{ local(item.name) }}</h1>
              <p class="location">{{ local(item.city) }} · {{ text('الأردن', 'Jordan') }}</p>
              <p>{{ local(item.description) }}</p>
              @if (company(); as owner) {
                <p>
                  {{ text('الجهة المقدّمة: ', 'Offered by: ')
                  }}<a [routerLink]="['/discover', owner.id]">{{ local(owner.name) }}</a>
                </p>
              }
              @if (item.address) {
                <p dir="auto">{{ item.address }}</p>
              }
              @if (item.publishedPriceJod) {
                <strong class="detail-price"
                  >{{ item.publishedPriceJod }} {{ text('د.أ', 'JOD') }}</strong
                >
                <p class="fine-print">
                  {{
                    text(
                      'سعر منشور وقت المراجعة؛ أكّد السعر النهائي وخيارات التوصيل مع البائع.',
                      'Price published at review time; confirm the final price and delivery with the seller.'
                    )
                  }}
                </p>
              } @else if (item.kind !== 'business') {
                <strong class="detail-price">{{
                  text('السعر حسب الطلب', 'Price on enquiry')
                }}</strong>
              }
              <div class="detail-actions">
                <a
                  class="primary-link"
                  [href]="item.source"
                  target="_blank"
                  rel="noopener noreferrer"
                  >{{ text('زيارة المصدر الرسمي', 'Visit official source') }}
                  <mat-icon aria-hidden="true">north_east</mat-icon></a
                >
                @if (contactPhone(); as phone) {
                  <a class="phone-link" [href]="'tel:' + phone" dir="ltr">{{ phone }}</a>
                }
              </div>
              <p class="source-note">
                {{
                  text(
                    'معلومات دليل من مصدر عام؛ الجهة ليست بالضرورة مسجّلة أو شريكة في رتيڤا. التوفر والحجز والتسعير يؤكّد مباشرة معها.',
                    'Public-source directory information. The company is not necessarily registered with or partnered with Rattiva. Confirm availability, booking and prices directly.'
                  )
                }}
              </p>
              <p class="fine-print">
                {{
                  text(
                    'تاريخ مراجعة المعلومات: 12 كانون الأول 2026',
                    'Information reviewed: 12 December 2026'
                  )
                }}
              </p>
            </div>
          </article>
          @if (item.kind === 'business') {
            <section class="related">
              <h2>{{ text('ما تقدّمه هذه الجهة', 'From this company') }}</h2>
              <app-jordan-catalog [company]="item.id" [columns]="3" />
            </section>
          } @else {
            <section class="related">
              <h2>{{ text('استكشف خيارات مشابهة', 'Explore more options') }}</h2>
              <app-jordan-catalog [kind]="item.kind" [limit]="3" />
            </section>
          }
        } @else {
          <h1>{{ text('هذا المدخل غير موجود', 'Entry not found') }}</h1>
          <a routerLink="/discover">{{ text('تصفّح الدليل', 'Browse the directory') }}</a>
        }
      } @else {
        <header class="directory-heading">
          <h1>{{ text('مناسبتك تبدأ من عمّان.', 'Your occasion starts in Amman.') }}</h1>
          <p>
            {{
              text(
                'جهات محلية، زهور، تجهيزات، قاعات وضيافة. اختيارات من المواقع الرسمية، بكل التفاصيل اللي بتساعدك تبدأ.',
                'Local companies, flowers, equipment, venues and catering. Explore official-source listings and find your starting point.'
              )
            }}
          </p>
        </header>
        <div class="directory-controls">
          <label
            ><span>{{ text('ابحث في الدليل', 'Search the directory') }}</span
            ><input
              type="search"
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              [placeholder]="text('جهة، منتج، صوت، زهور…', 'Company, product, audio, flowers…')"
          /></label>
          <nav [attr.aria-label]="text('أقسام الدليل', 'Directory categories')">
            @for (tab of tabs; track tab.key) {
              <button
                type="button"
                [attr.aria-pressed]="selected() === tab.key"
                (click)="selected.set(tab.key)"
              >
                {{ local(tab.name) }}
              </button>
            }
          </nav>
        </div>
        <p class="results-note">
          {{ count() }} {{ text('نتيجة · عمّان والأردن', 'results · Amman & Jordan') }}
        </p>
        <app-jordan-catalog [kind]="selected()" [query]="search()" />
        <p class="source-note page-note">
          {{
            text(
              'كل مدخل مرتبط بمصدره الرسمي. الأسعار المنشورة تؤكّد مع البائع، ووجود جهة في الدليل لا يعني أنها شريك أو حساب معتمد على المنصة.',
              'Every entry links to its official source. Confirm published prices with the seller. Directory inclusion does not imply a partnership or an approved marketplace account.'
            )
          }}
        </p>
      }
    </section>
  `,
  styleUrl: './discover.scss',
})
export class DiscoverPage {
  readonly id = input('');
  readonly kind = input('all');
  readonly q = input('');
  protected readonly search = linkedSignal(() => this.q() ?? '');
  protected readonly selected = linkedSignal(() => this.kind() || 'all');
  private readonly language = inject(LanguageService);
  protected readonly tabs = [
    { key: 'all', name: { ar: 'الكل', en: 'All' } },
    { key: 'business', name: { ar: 'الشركات', en: 'Companies' } },
    { key: 'product', name: { ar: 'المنتجات والتجهيزات', en: 'Products & equipment' } },
    { key: 'service', name: { ar: 'الخدمات', en: 'Services' } },
    { key: 'venue', name: { ar: 'القاعات', en: 'Venues' } },
    { key: 'catering', name: { ar: 'الضيافة', en: 'Catering' } },
  ];
  protected readonly count = computed(
    () => filterJordanEntries(this.selected(), this.search()).length,
  );
  protected readonly entry = computed(() => JORDAN_ENTRIES.find((e) => e.id === this.id()));
  protected readonly company = computed(() =>
    JORDAN_ENTRIES.find((e) => e.id === this.entry()?.companyId),
  );
  protected readonly contactPhone = computed(() => this.entry()?.phone ?? this.company()?.phone);
  protected text(ar: string, en: string): string {
    return this.language.lang() === 'ar' ? ar : en;
  }
  protected local(value: LocalText): string {
    return value[this.language.lang() === 'ar' ? 'ar' : 'en'];
  }
}
