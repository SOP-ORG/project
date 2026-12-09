import { firstInvalidElement } from './form-focus.utils';

describe('firstInvalidElement', () => {
  const page = (html: string) => {
    const div = document.createElement('div');
    div.innerHTML = html;
    return div;
  };

  it('returns the first invalid field in document order', () => {
    const root = page(
      '<input id="a" class="ng-valid"><input id="b" class="ng-invalid"><textarea id="c" class="ng-invalid"></textarea>',
    );
    expect(firstInvalidElement(root)?.id).toBe('b');
  });

  it('finds a form-level error message below the fields', () => {
    const root = page('<input class="ng-valid"><p class="error wide" id="e">مطلوب</p>');
    expect(firstInvalidElement(root)?.id).toBe('e');
  });

  it('returns null when everything is valid', () => {
    expect(firstInvalidElement(page('<input class="ng-valid">'))).toBeNull();
  });
});
