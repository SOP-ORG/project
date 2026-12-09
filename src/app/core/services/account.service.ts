import { inject, Injectable } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { Address, User, WishlistItem } from '../models';
import { removeAddress, toggleWishlistItem, upsertAddress } from '../utils/account.utils';
import { UsersApiService } from './api';
import { AuthService } from './auth.service';

/**
 * تعديلات حساب المستخدم الحالي (الملف، العناوين، المفضلة، الملف التجاري).
 * كل كتابة عبر patch («اقرأ، ثم ادمج، ثم اكتب»)، والقوائم تُحسب من السجل الحالي على الخادم
 * داخل check، حتى لا تضيع إضافة من تبويب آخر. بعد الحفظ يُحدَّث currentUser.
 */
@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly usersApi = inject(UsersApiService);
  private readonly auth = inject(AuthService);

  updateProfile(
    user: User,
    changes: Pick<User, 'fullName' | 'phone'> & { avatarUrl?: string },
  ): Observable<User> {
    return this.save(user.id, changes);
  }

  updateBusiness(user: User, business: NonNullable<User['business']>): Observable<User> {
    return this.save(user.id, { business });
  }

  saveAddress(user: User, address: Address): Observable<User> {
    return this.saveFromCurrent(user.id, (current) => ({
      addresses: upsertAddress(current.addresses, address),
    }));
  }

  deleteAddress(user: User, id: string): Observable<User> {
    return this.saveFromCurrent(user.id, (current) => ({
      addresses: removeAddress(current.addresses, id),
    }));
  }

  toggleWishlist(user: User, item: WishlistItem): Observable<User> {
    return this.saveFromCurrent(user.id, (current) => ({
      wishlist: toggleWishlistItem(current.wishlist, item),
    }));
  }

  private save(id: string, changes: Partial<Omit<User, 'id'>>): Observable<User> {
    return this.usersApi.patch(id, changes).pipe(tap((u) => this.auth.setCurrentUser(u)));
  }

  /**
   * التغيير يُحسب من السجل الحالي على الخادم: check يملأ الكائن changes نفسه
   * قبل أن يدمجه patch (patch يقرأ ثم يستدعي check ثم يكتب).
   */
  private saveFromCurrent(
    id: string,
    compute: (current: User) => Partial<Omit<User, 'id'>>,
  ): Observable<User> {
    const changes: Partial<Omit<User, 'id'>> = {};
    return this.usersApi
      .patch(id, changes, (current) => Object.assign(changes, compute(current)))
      .pipe(tap((u) => this.auth.setCurrentUser(u)));
  }
}
