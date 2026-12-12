import { Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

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
  protected readonly groups = [
    {
      key: 'imagine',
      icon: 'auto_awesome',
      tools: AI_TOOLS.filter((t) =>
        ['designer', 'roomScanner', 'layout', 'visualSearch'].includes(t.key),
      ),
    },
    {
      key: 'choose',
      icon: 'tune',
      tools: AI_TOOLS.filter((t) => ['budget', 'rentOrBuy', 'availability'].includes(t.key)),
    },
    {
      key: 'prepare',
      icon: 'verified_user',
      tools: AI_TOOLS.filter((t) =>
        ['contract', 'analyzer', 'risk', 'sustainability'].includes(t.key),
      ),
    },
  ];
}
