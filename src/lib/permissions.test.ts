import { describe, it, expect } from 'vitest';
import { hasPermission, PERMISSIONS, getDefaultLeadView, canAccessChatbot } from './permissions';
import { NAVIGATION_CONFIG } from '@/configs/navigation.config';

describe('hasPermission RBAC evaluation', () => {
  it('returns false for null or undefined user', () => {
    expect(hasPermission(null, PERMISSIONS.dashboard.view)).toBe(false);
    expect(hasPermission(undefined, PERMISSIONS.dashboard.view)).toBe(false);
  });

  it('allows access for superadmin role regardless of permissions array', () => {
    expect(hasPermission({ role: 'Super Admin', permissions: [] }, 'anything')).toBe(true);
    expect(hasPermission({ role: 'superadmin', permissions: [] }, 'lead:delete')).toBe(true);
    expect(hasPermission({ role: 'superuser', permissions: [] }, 'billing:create')).toBe(true);
  });

  it('allows access when user has global wildcard * or all', () => {
    expect(hasPermission({ permissions: ['*'] }, PERMISSIONS.lead.delete)).toBe(true);
    expect(hasPermission({ permissions: ['all'] }, PERMISSIONS.campaign.create)).toBe(true);
  });

  it('supports wildcard namespace permissions (e.g. lead:*)', () => {
    const user = { permissions: ['lead:*'] };
    expect(hasPermission(user, 'lead:read')).toBe(true);
    expect(hasPermission(user, 'lead:delete')).toBe(true);
    expect(hasPermission(user, 'campaign:read')).toBe(false);
  });

  it('supports matching when requested permission contains wildcard prefix', () => {
    const user = { permissions: ['dashboard:view'] };
    expect(hasPermission(user, 'dashboard:*')).toBe(true);
    expect(hasPermission(user, 'lead:*')).toBe(false);
  });

  it('handles array of required permissions (any match allowed)', () => {
    const user = { permissions: ['lead:read'] };
    expect(hasPermission(user, ['campaign:read', 'lead:read'])).toBe(true);
    expect(hasPermission(user, ['campaign:read', 'campaign:create'])).toBe(false);
  });

  it('denies access when user does not have permission', () => {
    const user = { permissions: ['lead:read'] };
    expect(hasPermission(user, PERMISSIONS.lead.delete)).toBe(false);
    expect(hasPermission(user, PERMISSIONS.campaign.create)).toBe(false);
  });
});

describe('AU10 (P1) — RBAC permissions & default views (Proves A-6, A-12)', () => {
  describe('Finding A-12: Lead view defaults by permission', () => {
    it('defines lead:view_all in PERMISSIONS', () => {
      expect(PERMISSIONS.lead.view_all).toBe('lead:view_all');
      expect(PERMISSIONS.lead.read).toBe('lead:read');
    });

    it('defaults to "mine" for a user with lead:read only (without lead:view_all)', () => {
      const readOnlyUser = {
        role: 'Staff',
        permissions: ['lead:read', 'dashboard:view'],
      };
      expect(hasPermission(readOnlyUser, PERMISSIONS.lead.read)).toBe(true);
      expect(hasPermission(readOnlyUser, PERMISSIONS.lead.view_all)).toBe(false);
      expect(getDefaultLeadView(readOnlyUser)).toBe('mine');
    });

    it('defaults to "all" for a user with lead:view_all permission', () => {
      const viewAllUser = {
        role: 'Manager',
        permissions: ['lead:read', 'lead:view_all', 'dashboard:view'],
      };
      expect(hasPermission(viewAllUser, PERMISSIONS.lead.read)).toBe(true);
      expect(hasPermission(viewAllUser, PERMISSIONS.lead.view_all)).toBe(true);
      expect(getDefaultLeadView(viewAllUser)).toBe('all');
    });

    it('defaults to "all" for a user with wildcard lead:* permission', () => {
      const wildcardLeadUser = {
        role: 'LeadAdmin',
        permissions: ['lead:*'],
      };
      expect(hasPermission(wildcardLeadUser, PERMISSIONS.lead.read)).toBe(true);
      expect(hasPermission(wildcardLeadUser, PERMISSIONS.lead.view_all)).toBe(true);
      expect(getDefaultLeadView(wildcardLeadUser)).toBe('all');
    });

    it('defaults to "all" for Super User / Super Admin role bypass', () => {
      const superUser = {
        role: 'Super Admin',
        permissions: [],
      };
      expect(hasPermission(superUser, PERMISSIONS.lead.read)).toBe(true);
      expect(hasPermission(superUser, PERMISSIONS.lead.view_all)).toBe(true);
      expect(getDefaultLeadView(superUser)).toBe('all');
    });

    it('defaults to "mine" when user is null or undefined', () => {
      expect(getDefaultLeadView(null)).toBe('mine');
      expect(getDefaultLeadView(undefined)).toBe('mine');
    });
  });

  // A-31: the chatbot service admits a user when they hold the exact permission of the route
  // (apps/common/permissions.py ROUTE_PERMISSIONS), whatever their role name. The pages follow it.
  describe('A-31: chatbot pages follow the chatbot service permissions, not role names', () => {
    const allChats = () =>
      NAVIGATION_CONFIG.flatMap((s) => s.items)
        .flatMap((item) => item.subItems ?? [])
        .find((sub) => sub.id === 'ai-chatbox-all-chats')!;

    it('lets a Manager holding chatbot-session:read open the chats', () => {
      const manager = { role: 'Manager', permissions: ['dashboard:view', 'chatbot-session:read'] };
      expect(PERMISSIONS.chatbot_session.read).toBe('chatbot-session:read');
      expect(canAccessChatbot(manager)).toBe(true);
      expect(hasPermission(manager, allChats().permission!)).toBe(true);
    });

    it('keeps the chats from an Admin without chatbot-session:read, even with chatbot-dashboard:view', () => {
      const admin = { role: 'Admin', permissions: ['dashboard:view', 'chatbot-dashboard:view'] };
      expect(canAccessChatbot(admin)).toBe(false);
      expect(hasPermission(admin, allChats().permission!)).toBe(false);
    });

    it('gives a secondary Admin role no chatbot page by itself', () => {
      expect(canAccessChatbot({ role: 'Manager', roles: ['Manager', 'Admin'], permissions: ['dashboard:view'] })).toBe(false);
      expect(canAccessChatbot({ role: 'Staff', roles: ['Staff', 'Admin'], permissions: ['knowledge-base:read'] })).toBe(true);
    });

    it('opens the chatbot to any role holding one chatbot page permission', () => {
      expect(canAccessChatbot({ role: 'Staff', permissions: ['knowledge-base:read'] })).toBe(true);
      expect(canAccessChatbot({ role: 'Staff', permissions: ['chatbot_campaign:read'] })).toBe(true);
      expect(canAccessChatbot({ role: 'Staff', permissions: ['chatbot-session:*'] })).toBe(true);
      expect(canAccessChatbot({ role: 'Staff', permissions: ['dashboard:view', 'lead:read'] })).toBe(false);
    });

    it('still opens everything to the Super User role, as the chatbot service does', () => {
      expect(canAccessChatbot({ role: 'Super User', permissions: [] })).toBe(true);
      expect(hasPermission({ role: 'Super User', permissions: [] }, allChats().permission!)).toBe(true);
    });

    it('denies the chatbot when the user is null or undefined', () => {
      expect(canAccessChatbot(null)).toBe(false);
      expect(canAccessChatbot(undefined)).toBe(false);
    });
  });

  describe('Finding A-6 & AU10: Every navigation entry maps to the server permission it needs', () => {
    // Each navigation link and the permission the server checks on the endpoint its page loads
    // (backend @RequirePermission). Settings is the user's own profile and security page and
    // needs no permission. A new link must be added here with its server permission.
    const NAV_SERVER_PERMISSIONS: Record<string, string | string[] | undefined> = {
      dashboard: ['dashboard:view', 'dashboard:*'],
      leads: 'lead:read',
      payments: 'payment-transaction:read',
      'marketing-campaigns': 'campaign:read',
      'marketing-email-list': 'mail-management:view_logs',
      'marketing-lead-groups': 'lead_group:read',
      'marketing-queries': 'quote:read', // GET /admin/quotes (A-30)
      teams: ['member:read', 'role:read'],
      'cms-hero-section': 'website-sections:read',
      'cms-testimonials': 'testimonial:read',
      'cms-news-blog': 'news-and-events:read',
      'cms-gallery': 'gallery:read',
      'cms-faq': 'faq:read',
      'cms-wash-with-purpose': 'website-sections:read',
      'ai-chatbox-all-chats': 'chatbot-session:read', // chatbot service /admin/users/<id>/sessions/ (A-31)
      'ai-chatbox-knowledge': 'knowledge-base:read', // chatbot service /admin/kb/ (A-31)
      'ai-chatbox-campaigns': 'chatbot_campaign:read', // chatbot service /admin/campaigns/ (A-31)
      reports: ['report:stage', 'report:campaign', 'report:member', 'report:*'],
      'activity-log': 'activity-log:read',
      settings: undefined,
    };

    const navLinks = NAVIGATION_CONFIG.flatMap((section) =>
      section.items.flatMap((item) => (item.subItems ? item.subItems : [item])),
    ).filter((item) => item.href);

    it('lists every navigation link in the server permission table', () => {
      expect(navLinks.map((item) => item.id).sort()).toEqual(Object.keys(NAV_SERVER_PERMISSIONS).sort());
    });

    it.each(Object.entries(NAV_SERVER_PERMISSIONS))('%s requires the server permission %j', (id, serverPermission) => {
      const item = navLinks.find((link) => link.id === id);
      expect(item).toBeDefined();
      expect(item!.permission).toEqual(serverPermission);
    });

    it('A-30: gates the Queries link on quote:read', () => {
      const queries = navLinks.find((item) => item.id === 'marketing-queries')!;
      expect(PERMISSIONS.quote.read).toBe('quote:read');
      expect(hasPermission({ role: 'Staff', permissions: ['quote:read'] }, queries.permission!)).toBe(true);
      expect(hasPermission({ role: 'Staff', permissions: ['dashboard:view', 'lead:read'] }, queries.permission!)).toBe(false);
    });

    it('verifies lead:read allows access to the leads navigation item', () => {
      const leadsItem = NAVIGATION_CONFIG
        .flatMap((s) => s.items)
        .find((item) => item.id === 'leads');
      expect(leadsItem).toBeDefined();
      expect(leadsItem?.permission).toBe(PERMISSIONS.lead.read);

      const readOnlyUser = { permissions: ['lead:read'] };
      expect(hasPermission(readOnlyUser, leadsItem!.permission!)).toBe(true);
    });

    it('A-31: shows the AI Chatbox group from its pages permissions alone, for a Manager with chatbot-session:read and not for an Admin without it', () => {
      const aiChatbox = NAVIGATION_CONFIG
        .flatMap((s) => s.items)
        .find((item) => item.id === 'ai-chatbox');
      expect(aiChatbox).toBeDefined();
      // The group has no permission of its own: it shows when one of its pages does.
      expect(aiChatbox?.permission).toBeUndefined();

      const visiblePages = (user: { role: string; permissions: string[] }) =>
        aiChatbox!.subItems!.filter((sub) => hasPermission(user, sub.permission!)).map((sub) => sub.id);

      expect(visiblePages({ role: 'Manager', permissions: ['chatbot-session:read'] })).toEqual(['ai-chatbox-all-chats']);
      expect(visiblePages({ role: 'Admin', permissions: ['chatbot-dashboard:view'] })).toEqual([]);
    });
  });
  describe('Chatbot Campaign granular permissions (read, create, update, delete, change_status)', () => {
    it('defines all 5 granular chatbot_campaign permissions in PERMISSIONS', () => {
      expect(PERMISSIONS.chatbot_campaign.read).toBe('chatbot_campaign:read');
      expect(PERMISSIONS.chatbot_campaign.create).toBe('chatbot_campaign:create');
      expect(PERMISSIONS.chatbot_campaign.update).toBe('chatbot_campaign:update');
      expect(PERMISSIONS.chatbot_campaign.delete).toBe('chatbot_campaign:delete');
      expect(PERMISSIONS.chatbot_campaign.change_status).toBe('chatbot_campaign:change_status');
    });

    it('allows read-only access for users with chatbot_campaign:read only', () => {
      const readOnlyUser = {
        role: 'Staff',
        permissions: ['chatbot_campaign:read'],
      };
      expect(hasPermission(readOnlyUser, PERMISSIONS.chatbot_campaign.read)).toBe(true);
      expect(hasPermission(readOnlyUser, PERMISSIONS.chatbot_campaign.create)).toBe(false);
      expect(hasPermission(readOnlyUser, PERMISSIONS.chatbot_campaign.update)).toBe(false);
      expect(hasPermission(readOnlyUser, PERMISSIONS.chatbot_campaign.delete)).toBe(false);
      expect(hasPermission(readOnlyUser, PERMISSIONS.chatbot_campaign.change_status)).toBe(false);
    });

    it('enforces granular actions (create, update, delete, change_status)', () => {
      const creator = {
        role: 'Staff',
        permissions: ['chatbot_campaign:read', 'chatbot_campaign:create'],
      };
      expect(hasPermission(creator, PERMISSIONS.chatbot_campaign.create)).toBe(true);
      expect(hasPermission(creator, PERMISSIONS.chatbot_campaign.update)).toBe(false);
      expect(hasPermission(creator, PERMISSIONS.chatbot_campaign.delete)).toBe(false);

      const editor = {
        role: 'Staff',
        permissions: ['chatbot_campaign:read', 'chatbot_campaign:update', 'chatbot_campaign:change_status'],
      };
      expect(hasPermission(editor, PERMISSIONS.chatbot_campaign.update)).toBe(true);
      expect(hasPermission(editor, PERMISSIONS.chatbot_campaign.change_status)).toBe(true);
      expect(hasPermission(editor, PERMISSIONS.chatbot_campaign.delete)).toBe(false);

      const deleter = {
        role: 'Staff',
        permissions: ['chatbot_campaign:read', 'chatbot_campaign:delete'],
      };
      expect(hasPermission(deleter, PERMISSIONS.chatbot_campaign.delete)).toBe(true);
      expect(hasPermission(deleter, PERMISSIONS.chatbot_campaign.create)).toBe(false);
    });

    it('grants full campaign access with wildcard chatbot_campaign:*', () => {
      const wildcardUser = {
        role: 'Manager',
        permissions: ['chatbot_campaign:*'],
      };
      expect(hasPermission(wildcardUser, PERMISSIONS.chatbot_campaign.read)).toBe(true);
      expect(hasPermission(wildcardUser, PERMISSIONS.chatbot_campaign.create)).toBe(true);
      expect(hasPermission(wildcardUser, PERMISSIONS.chatbot_campaign.update)).toBe(true);
      expect(hasPermission(wildcardUser, PERMISSIONS.chatbot_campaign.delete)).toBe(true);
      expect(hasPermission(wildcardUser, PERMISSIONS.chatbot_campaign.change_status)).toBe(true);
    });

    it('strictly denies chatbot_campaign access if user lacks chatbot_campaign permissions even with chatbot-dashboard:view', () => {
      const adminWithoutNewPermsYet = {
        role: 'Admin',
        permissions: ['chatbot-dashboard:view'],
      };
      expect(hasPermission(adminWithoutNewPermsYet, PERMISSIONS.chatbot_campaign.read)).toBe(false);
      expect(hasPermission(adminWithoutNewPermsYet, PERMISSIONS.chatbot_campaign.create)).toBe(false);
      expect(hasPermission(adminWithoutNewPermsYet, PERMISSIONS.chatbot_campaign.update)).toBe(false);
      expect(hasPermission(adminWithoutNewPermsYet, PERMISSIONS.chatbot_campaign.delete)).toBe(false);
      expect(hasPermission(adminWithoutNewPermsYet, PERMISSIONS.chatbot_campaign.change_status)).toBe(false);
    });

    it('allows access to AI chatbox campaigns navigation item with chatbot_campaign:read', () => {
      const aiChatbox = NAVIGATION_CONFIG
        .flatMap((s) => s.items)
        .find((item) => item.id === 'ai-chatbox');
      const campaignsSubItem = aiChatbox?.subItems?.find(
        (sub) => sub.id === 'ai-chatbox-campaigns'
      );
      expect(campaignsSubItem).toBeDefined();

      const userWithCampaignRead = {
        role: 'Staff',
        permissions: ['chatbot_campaign:read'],
      };
      expect(hasPermission(userWithCampaignRead, campaignsSubItem!.permission!)).toBe(true);
    });

    it('allows chatbot campaigns to a multi-role user by permission, not by a secondary Admin role', () => {
      const multiRoleUser = {
        role: 'Manager',
        roles: ['Manager', 'Admin'],
        permissions: ['chatbot_campaign:read'],
      };
      expect(canAccessChatbot(multiRoleUser)).toBe(true);
      expect(hasPermission(multiRoleUser, PERMISSIONS.chatbot_campaign.read)).toBe(true);
      expect(hasPermission({ ...multiRoleUser, permissions: [] }, PERMISSIONS.chatbot_campaign.read)).toBe(false);
    });

    it('strictly isolates chatbot_campaign from marketing campaign permissions', () => {
      const marketingUser = {
        role: 'Admin',
        permissions: [
          'campaign:read',
          'campaign:create',
          'campaign:update',
          'campaign:delete',
          'campaign:change_status',
        ],
      };
      // User with marketing campaign permissions must NOT have access to chatbot campaigns
      expect(hasPermission(marketingUser, PERMISSIONS.chatbot_campaign.read)).toBe(false);
      expect(hasPermission(marketingUser, PERMISSIONS.chatbot_campaign.create)).toBe(false);
      expect(hasPermission(marketingUser, PERMISSIONS.chatbot_campaign.update)).toBe(false);
      expect(hasPermission(marketingUser, PERMISSIONS.chatbot_campaign.delete)).toBe(false);
      expect(hasPermission(marketingUser, PERMISSIONS.chatbot_campaign.change_status)).toBe(false);

      // But has full access to marketing campaigns
      expect(hasPermission(marketingUser, PERMISSIONS.campaign.read)).toBe(true);
      expect(hasPermission(marketingUser, PERMISSIONS.campaign.create)).toBe(true);
    });

    it('supports chatbot-campaign kebab-case alias for chatbot_campaign', () => {
      const chatbotKebabUser = {
        role: 'Admin',
        permissions: ['chatbot-campaign:read'],
      };
      expect(hasPermission(chatbotKebabUser, PERMISSIONS.chatbot_campaign.read)).toBe(true);
      expect(hasPermission(chatbotKebabUser, PERMISSIONS.chatbot_campaign.create)).toBe(false);
    });

    it('evaluates member:2fa_reset permission correctly', () => {
      expect(PERMISSIONS.member.two_factor_reset).toBe('member:2fa_reset');
      expect(PERMISSIONS.member.reset_2fa).toBe('member:2fa_reset');

      const adminWith2faReset = {
        role: 'Admin',
        permissions: ['member:2fa_reset', 'member:read'],
      };
      const regularMember = {
        role: 'Staff',
        permissions: ['member:read'],
      };

      expect(hasPermission(adminWith2faReset, PERMISSIONS.member.two_factor_reset)).toBe(true);
      expect(hasPermission(regularMember, PERMISSIONS.member.two_factor_reset)).toBe(false);
    });
  });
});
