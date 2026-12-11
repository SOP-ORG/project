import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-home-search',
  imports: [FormsModule, TranslatePipe],
  templateUrl: './home-search.component.html',
  styleUrl: './home-search.component.scss',
})
export class HomeSearchComponent {
  private readonly router = inject(Router);
  protected readonly query = signal('');

  protected search(): void {
    const q = this.query().trim();
    void this.router.navigate(['/search'], q ? { queryParams: { q } } : {});
  }
}
