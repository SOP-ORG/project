import { SIDEBAR_ITEMS } from '../../shared/components/sidebar/sidebar.component';
import { aiTools } from './ai-tools.page';

describe('ai tools page', () => {
  it('offers the page only to roles that have AI tools', () => {
    for (const [role, items] of Object.entries(SIDEBAR_ITEMS)) {
      const listed = items!.some((item) => item.path.endsWith('/ai'));
      expect(listed).toBe(aiTools(role).length > 0);
    }
  });
});
