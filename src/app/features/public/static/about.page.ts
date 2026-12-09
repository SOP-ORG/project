import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

interface Group {
  key: 'g1' | 'g2' | 'g3';
  icon: string;
}

interface Seat {
  x: number;
  y: number;
}
interface Table {
  x: number;
  y: number;
  seats: Seat[];
  mine: boolean;
}

function makeTable(x: number, y: number, mine = false): Table {
  const seats = Array.from({ length: 8 }, (_, k) => {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    return { x: +(x + Math.cos(a) * 39).toFixed(1), y: +(y + Math.sin(a) * 39).toFixed(1) };
  });
  return { x, y, seats, mine };
}

/** من نحن (Rattiva): محتوى ثابت ثنائي اللغة بلا طلبات API. */
@Component({
  selector: 'app-about-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, TranslatePipe],
  templateUrl: './about.page.html',
  styleUrl: './about.page.scss',
})
export class AboutPage {
  /** مخطط قاعة توضيحي: ست طاولات، واحدة منها مميّزة بالذهبي. */
  protected readonly tables: Table[] = [
    makeTable(110, 168),
    makeTable(260, 168, true),
    makeTable(410, 168),
    makeTable(110, 282),
    makeTable(260, 282),
    makeTable(410, 282),
  ];

  protected scrollTo(id: string): void {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  }

  protected readonly groups: Group[] = [
    { key: 'g1', icon: 'explore' },
    { key: 'g2', icon: 'event_note' },
    { key: 'g3', icon: 'auto_awesome' },
  ];
  protected readonly steps = ['s1', 's2', 's3', 's4', 's5'];
  protected readonly items = ['i1', 'i2', 'i3'];
  protected readonly clarity = ['c1', 'c2', 'c3', 'c4', 'c5'];
  protected readonly clarityIcons = ['sell', 'event_available', 'reviews', 'forum', 'fact_check'];
}
