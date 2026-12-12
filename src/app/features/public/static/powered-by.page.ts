import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { Observable } from 'rxjs';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { TEAM_CONTACTS, TeamContact } from './team.data';
import { LanyardComponent } from '../../../shared/components/lanyard/lanyard.component';

interface TeamText {
  name?: string;
  role?: string;
}

type TeamMap = Record<string, TeamText>;

interface TeamCard {
  id: string;
  name: string;
  role: string;
  front?: string;
  back?: string;
  contact: TeamContact;
}

const TEAM_IDS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'] as const;
const FACE_W = 1024;
const FACE_H = 1440;
const WINE = '#4c2030';
const WINE_DEEP = '#3b1724';
const SILVER = '#c5c9ce';
const FONT = "Manrope, 'Noto Sans Arabic', system-ui, sans-serif";

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0])
    .join('')
    .toUpperCase();

/** Fits `text` on one line by shrinking the font down to `min` px. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  max: number,
  min: number,
  width: number,
): void {
  let size = max;
  do {
    ctx.font = `${weight} ${size}px ${FONT}`;
    size -= 2;
  } while (size >= min && ctx.measureText(text).width > width);
}

function paintFront(
  name: string,
  role: string,
  brand: string,
  rtl: boolean,
  photo: HTMLImageElement | null,
): string {
  const c = document.createElement('canvas');
  c.width = FACE_W;
  c.height = FACE_H;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  const bg = ctx.createLinearGradient(0, 0, FACE_W, FACE_H);
  bg.addColorStop(0, WINE);
  bg.addColorStop(1, WINE_DEEP);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, FACE_W, FACE_H);
  ctx.strokeStyle = 'rgba(197,201,206,0.35)';
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 12]);
  ctx.strokeRect(48, 48, FACE_W - 96, FACE_H - 96);
  ctx.setLineDash([]);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = SILVER;
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText(brand, FACE_W / 2, 360);
  ctx.beginPath();
  ctx.arc(FACE_W / 2, 700, 190, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = SILVER;
  ctx.stroke();
  if (photo) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(FACE_W / 2, 700, 184, 0, Math.PI * 2);
    ctx.clip();
    const side = Math.min(photo.naturalWidth, photo.naturalHeight);
    ctx.drawImage(
      photo,
      (photo.naturalWidth - side) / 2,
      (photo.naturalHeight - side) / 2,
      side,
      side,
      FACE_W / 2 - 184,
      700 - 184,
      368,
      368,
    );
    ctx.restore();
    ctx.beginPath();
    ctx.arc(FACE_W / 2, 700, 190, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = SILVER;
    ctx.stroke();
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 150px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(initials(name), FACE_W / 2, 712);
    ctx.textBaseline = 'alphabetic';
  }
  fitText(ctx, name, 700, 84, 40, FACE_W - 200);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(name, FACE_W / 2, 1060);
  fitText(ctx, role, 500, 46, 28, FACE_W - 200);
  ctx.fillStyle = SILVER;
  ctx.fillText(role, FACE_W / 2, 1130);
  return c.toDataURL('image/png');
}

const loadPhoto = (url?: string): Promise<HTMLImageElement | null> =>
  url
    ? new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
      })
    : Promise.resolve(null);

function paintBack(brand: string, line: string, rtl: boolean): string {
  const c = document.createElement('canvas');
  c.width = FACE_W;
  c.height = FACE_H;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.fillStyle = '#f4f2f0';
  ctx.fillRect(0, 0, FACE_W, FACE_H);
  ctx.fillStyle = WINE;
  ctx.fillRect(0, FACE_H - 220, FACE_W, 220);
  ctx.textAlign = 'center';
  ctx.fillStyle = WINE;
  ctx.font = `800 120px ${FONT}`;
  ctx.direction = 'ltr';
  ctx.fillText(brand, FACE_W / 2, 700);
  ctx.direction = rtl ? 'rtl' : 'ltr';
  fitText(ctx, line, 500, 44, 26, FACE_W - 160);
  ctx.fillStyle = SILVER;
  ctx.fillText(line, FACE_W / 2, FACE_H - 100);
  return c.toDataURL('image/png');
}

/** Powered by: the team badges. Static, no API calls. */
@Component({
  selector: 'app-powered-by-page',
  imports: [MatIconModule, TranslatePipe, LanyardComponent],
  templateUrl: './powered-by.page.html',
  styleUrl: './powered-by.page.scss',
})
export class PoweredByPage {
  private readonly i18n = inject(TranslateService);
  private readonly members = toSignal(
    this.i18n.stream('poweredBy.team.members') as Observable<TeamMap | string>,
    { initialValue: {} as TeamMap },
  );
  private readonly backLine = toSignal(this.i18n.stream('poweredBy.team.back'), {
    initialValue: '',
  });
  private readonly faces = signal<Record<string, { front: string; back: string }>>({});

  protected readonly cards = computed<TeamCard[]>(() => {
    const members = this.members();
    const text: TeamMap = typeof members === 'object' ? members : {};
    const faces = this.faces();
    return TEAM_IDS.map((id) => ({
      id,
      name: text[id]?.name ?? '',
      role: text[id]?.role ?? '',
      front: faces[id]?.front,
      back: faces[id]?.back,
      contact: TEAM_CONTACTS[id] ?? {},
    }));
  });

  constructor() {
    effect((onCleanup) => {
      const members = this.members();
      const line = this.backLine();
      if (typeof members !== 'object' || !line || typeof document === 'undefined') return;
      const rtl = document.documentElement.dir === 'rtl';
      let stale = false;
      onCleanup(() => (stale = true));
      const photos = Promise.all(TEAM_IDS.map((id) => loadPhoto(TEAM_CONTACTS[id]?.photo)));
      void Promise.all([document.fonts?.ready ?? Promise.resolve(), photos]).then(([, loaded]) => {
        if (stale) return;
        const next: Record<string, { front: string; back: string }> = {};
        TEAM_IDS.forEach((id, i) => {
          const m = members[id];
          if (!m?.name) return;
          next[id] = {
            front: paintFront(m.name, m.role ?? '', 'RATTIVA', rtl, loaded[i]),
            back: paintBack('RATTIVA', line, rtl),
          };
        });
        this.faces.set(next);
      });
    });
  }
}
