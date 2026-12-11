import { FormControl, FormGroup } from '@angular/forms';
import { availableRangeValidator as rangeCheck } from './product-form.page';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom, of, throwError } from 'rxjs';
import {
  CategoriesApiService,
  ProductsApiService,
  UsersApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { LanguageService } from '../../../core/services/language.service';
import { ListingService } from '../../../core/services/listing.service';
import { ToastService } from '../../../core/services/toast.service';
import { ProductFormPage } from './product-form.page';

describe('product editor save before closing', () => {
  const choose = vi.fn();
  const updateProduct = vi.fn();
  const createProduct = vi.fn();
  const navigateByUrl = vi.fn();
  const toast = { success: vi.fn(), error: vi.fn() };
  let page: ProductFormPage;
  let fixture: ComponentFixture<ProductFormPage>;

  beforeEach(() => {
    vi.resetAllMocks();
    updateProduct.mockReturnValue(of({}));
    createProduct.mockReturnValue(of({}));
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: choose }) } },
        { provide: Router, useValue: { navigateByUrl } },
        { provide: TranslateService, useValue: {} },
        { provide: LanguageService, useValue: {} },
        { provide: CategoriesApiService, useValue: {} },
        { provide: ProductsApiService, useValue: {} },
        { provide: UsersApiService, useValue: {} },
        { provide: AuthService, useValue: { currentUser: () => ({ id: 'company-1' }) } },
        { provide: ListingService, useValue: { updateProduct, createProduct } },
        { provide: ToastService, useValue: toast },
      ],
    }).overrideComponent(ProductFormPage, { set: { template: '', imports: [] } });

    fixture = TestBed.createComponent(ProductFormPage);
    fixture.componentRef.setInput('id', '8');
    page = fixture.componentInstance;
    page['form'].patchValue({
      name: 'PA speakers',
      description: 'Portable speakers for events',
      categoryId: 'audio',
      offerType: 'sale',
      salePrice: 125,
      deliveryCompanyIds: ['delivery-1'],
    });
    page['form'].markAsDirty();
  });

  async function canLeave(): Promise<boolean> {
    const result = page.confirmEditorExit();
    return typeof result === 'boolean' ? result : firstValueFrom(result);
  }

  it('allows both dialogs to close without saving when Cancel is chosen', async () => {
    choose.mockReturnValue(of(false));
    expect(await canLeave()).toBe(true);
    expect(updateProduct).not.toHaveBeenCalled();
  });

  it('keeps the editor open if the confirmation is dismissed without a choice', async () => {
    choose.mockReturnValue(of(undefined));
    expect(await canLeave()).toBe(false);
    expect(updateProduct).not.toHaveBeenCalled();
    expect(page.hasUnsavedChanges()).toBe(true);
  });

  it('persists the update before allowing navigation when Save is chosen', async () => {
    choose.mockReturnValue(of(true));
    expect(await canLeave()).toBe(true);
    expect(updateProduct).toHaveBeenCalledWith(
      '8',
      'company-1',
      expect.objectContaining({
        name: 'PA speakers',
        salePrice: 125,
      }),
    );
    expect(page.hasUnsavedChanges()).toBe(false);
  });

  it('stays open and selects the invalid section instead of saving', async () => {
    choose.mockReturnValue(of(true));
    page['form'].controls.salePrice.setValue(null);
    expect(await canLeave()).toBe(false);
    expect(page['activeStage']()).toBe(1);
    expect(updateProduct).not.toHaveBeenCalled();
  });

  it('stays open with the edits intact if the update fails', async () => {
    choose.mockReturnValue(of(true));
    updateProduct.mockReturnValue(throwError(() => new Error('offline')));
    expect(await canLeave()).toBe(false);
    expect(page.hasUnsavedChanges()).toBe(true);
    expect(page['saving']()).toBe(false);
    expect(toast.error).toHaveBeenCalled();
  });

  it('returns to inventory when the editor was opened from inventory', () => {
    fixture.componentRef.setInput('returnTo', 'inventory');
    page['closeEditor']();
    expect(navigateByUrl).toHaveBeenCalledWith('/company/inventory');
  });

  it('creates a product from the staged add form and returns to products', () => {
    fixture.componentRef.setInput('id', undefined);
    page['submit']();
    expect(createProduct).toHaveBeenCalledWith(
      'company-1',
      expect.objectContaining({
        name: 'PA speakers',
        salePrice: 125,
      }),
    );
    expect(updateProduct).not.toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledWith('/company/products');
  });

  it('ignores the hidden rent rows for sale-only products, and requires them for rent', () => {
    page['addRentRow']('daily');
    expect(page['form'].valid).toBe(true);
    page['form'].controls.offerType.setValue('rent');
    expect(page['form'].valid).toBe(false);
    page['rentRows'].at(0).controls.price.setValue(15);
    page['form'].controls.lateFeePerDay.setValue(0);
    expect(page['form'].valid).toBe(true);
  });
});

describe('availability date years', () => {
  const check = (availableFrom: string, availableTo: string) =>
    rangeCheck(
      new FormGroup({
        availableFrom: new FormControl(availableFrom),
        availableTo: new FormControl(availableTo),
      }),
    );

  it('rejects a five-digit year that a text comparison would accept', () => {
    expect(check('20206-02-22', '2027-02-24')).toEqual({ availableRange: true });
    expect(check('2026-02-22', '2027-02-24')).toBeNull();
  });
});
