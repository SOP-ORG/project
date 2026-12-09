import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import * as L from 'leaflet';

/** وسط عمّان: نقطة البداية عندما لا يوجد موقع محفوظ. */
const DEFAULT_CENTER: L.LatLngTuple = [31.9539, 35.9106];

export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * خريطة لتحديد موقع العنوان بنقرة (أو سحب الدبوس، أو «موقعي الحالي»).
 * الحقلان lat/lng اختياريان في العنوان؛ الخريطة تساعد العامل في الوصول.
 */
@Component({
  selector: 'app-location-picker',
  imports: [MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <div class="map" #map role="application" [attr.aria-label]="'map.label' | translate"></div>
    <div class="bar">
      <button mat-stroked-button type="button" (click)="locate()">
        <mat-icon>my_location</mat-icon>{{ 'map.myLocation' | translate }}
      </button>
      <span class="muted">
        {{ (value() ? 'map.pinned' : 'map.tapToPin') | translate }}
      </span>
    </div>
  `,
  styles: `
    .map {
      height: 260px;
      width: 100%;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      z-index: 0;
    }
    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
      margin-top: var(--space-2);
    }
    .muted {
      color: var(--muted);
      font-size: var(--fs-sm);
    }
  `,
})
export class LocationPickerComponent implements AfterViewInit, OnDestroy {
  readonly value = input<LatLng | null>(null);
  readonly picked = output<LatLng>();

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('map');
  private map?: L.Map;
  private marker?: L.Marker;

  ngAfterViewInit(): void {
    const start = this.value();
    this.map = L.map(this.host().nativeElement).setView(
      start ? [start.lat, start.lng] : DEFAULT_CENTER,
      start ? 16 : 12,
    );
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(this.map);
    if (start) this.place(start, false);
    this.map.on('click', (e: L.LeafletMouseEvent) => this.place(e.latlng, true));
    // الخريطة داخل حوار أو لوحة تُفتح بعد الرسم: نعيد حساب المقاس.
    setTimeout(() => this.map?.invalidateSize());
  }

  ngOnDestroy(): void {
    this.map?.remove();
  }

  protected locate(): void {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      this.place({ lat: pos.coords.latitude, lng: pos.coords.longitude }, true);
      this.map?.setView([pos.coords.latitude, pos.coords.longitude], 16);
    });
  }

  private place(p: LatLng, emit: boolean): void {
    if (!this.map) return;
    if (!this.marker) {
      this.marker = L.marker([p.lat, p.lng], { draggable: true, icon: pinIcon() }).addTo(this.map);
      this.marker.on('dragend', () => {
        const ll = this.marker!.getLatLng();
        this.picked.emit({ lat: round(ll.lat), lng: round(ll.lng) });
      });
    } else {
      this.marker.setLatLng([p.lat, p.lng]);
    }
    if (emit) this.picked.emit({ lat: round(p.lat), lng: round(p.lng) });
  }
}

const round = (n: number): number => Math.round(n * 1e6) / 1e6;

/** دبوس بسيط بدون ملفات صور (يتفادى مسار أيقونات Leaflet الافتراضية). */
function pinIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    html: '<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;background:var(--primary);border:2px solid #fff;transform:rotate(-45deg);box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>',
    iconSize: [22, 22],
    iconAnchor: [11, 22],
  });
}
