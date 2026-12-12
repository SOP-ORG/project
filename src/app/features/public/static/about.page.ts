import { AfterViewInit, Component, DestroyRef, ElementRef, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-about-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, TranslatePipe],
  templateUrl: './about.page.html',
  styleUrl: './about.page.scss',
})
export class AboutPage implements AfterViewInit {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly experience = [
    { key: 'discover', image: '/images/occasions/wedding.webp' },
    { key: 'plan', image: '/images/occasions/setting.webp' },
    { key: 'celebrate', image: '/images/occasions/conference.webp' },
  ] as const;
  protected readonly team = [
    { name: 'Haya Ahmad', role: 'Scrum Master' }, { name: 'Wessam Khraisat', role: 'Product Owner' },
    { name: 'Osama Bani Hani', role: 'Quality Assurance' }, { name: 'Amneh Al-Hazaimeh', role: 'Team Member' },
    { name: 'Yasmeen Talafha', role: 'Team Member' }, { name: 'Lujain Okour', role: 'Team Member' },
    { name: 'Mohammad Mustafa', role: 'Team Member' },
  ] as const;
  ngAfterViewInit(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => entry.isIntersecting && entry.target.classList.add('in-view')), { threshold: 0.16 });
    const revealed = this.host.nativeElement.querySelectorAll('.reveal') as NodeListOf<HTMLElement>;
    revealed.forEach((element: HTMLElement) => observer.observe(element));
    this.destroyRef.onDestroy(() => observer.disconnect());
  }
}
