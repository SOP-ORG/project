import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

interface AiTool {
  path: string;
  key: string;
  icon: string;
}

/** أدوات الذكاء الاصطناعي للعميل. [الدليل: جدول «أدوات الذكاء الاصطناعي»] */
export const AI_TOOLS: AiTool[] = [
  { path: '/ai/designer', key: 'designer', icon: 'auto_awesome' },
  { path: '/ai/room-scanner', key: 'roomScanner', icon: 'photo_camera' },
  { path: '/ai/layout', key: 'layout', icon: 'dashboard' },
  { path: '/ai/budget', key: 'budget', icon: 'savings' },
  { path: '/ai/visual-search', key: 'visualSearch', icon: 'image_search' },
  { path: '/ai/rent-or-buy', key: 'rentOrBuy', icon: 'balance' },
  { path: '/ai/contract', key: 'contract', icon: 'gavel' },
  { path: '/ai/analyzer', key: 'analyzer', icon: 'insights' },
  { path: '/ai/risk', key: 'risk', icon: 'shield' },
  { path: '/ai/sustainability', key: 'sustainability', icon: 'eco' },
  { path: '/ai/availability', key: 'availability', icon: 'event_available' },
];

/** مركز أدوات الذكاء الاصطناعي. [الدليل: AiHubPage، /ai] */
@Component({
  selector: 'app-ai-hub-page',
  imports: [RouterLink, MatIconModule, TranslatePipe],
  templateUrl: './ai-hub.page.html',
  styleUrl: './ai-hub.page.scss',
})
export class AiHubPage {
  private readonly translate = inject(TranslateService);
  protected t(en: string, ar: string): string {
    return this.translate.getCurrentLang()?.startsWith('ar') ? ar : en;
  }
  protected readonly tools = AI_TOOLS;
  protected readonly groups = [
    { number: '02', en: 'Make smarter decisions', ar: 'اتخذ قرارات أذكى', tools: AI_TOOLS.slice(3, 7) },
    { number: '03', en: 'Plan with confidence', ar: 'خطط بثقة', tools: AI_TOOLS.slice(7) }
  ];
}
