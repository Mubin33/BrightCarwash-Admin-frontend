import { apiErrorText } from "@/lib/api-error";
import { apiFetch } from "@/lib/api-fetch";
import { APP_CONFIG } from "@/configs/app.config";
import axiosInstance from "@/lib/axios-instance";
import type {
  MembersApiResponse,
  Permission,
  PermissionsMap,
  RoleDetailResponse,
  TeamMember,
  TeamRole,
} from "@/types/team";
import { createApi } from "@reduxjs/toolkit/query/react";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mapMember(data: MembersApiResponse["data"][0]): TeamMember {
  const isActive =
    typeof data.isActive === "boolean"
      ? data.isActive
      : typeof data.is_active === "boolean"
        ? data.is_active
        : data.status !== undefined
          ? data.status === 1
          : true;

  const status = data.status !== undefined ? data.status : isActive ? 1 : 0;

  return {
    id: data.id,
    name: `${data.first_name || ""} ${data.last_name || ""}`.trim() || null,
    username: null,
    email: data.email,
    avatar: data.avatar,
    status,
    isActive,
    is_active: isActive,
    first_name: data.first_name,
    last_name: data.last_name,
    role: data.roleUsers?.[0]?.role?.name || "Staff",
    roleId: data.roleUsers?.[0]?.role?.id || "",
    createdAt: data.created_at?.split("T")[0] || "",
  };
}

function mapPermissions(data: PermissionsMap): Permission[] {
  const result: Permission[] = [];
  for (const [module, items] of Object.entries(data)) {
    for (const item of items) {
      result.push({
        id:
          (item as { id?: string; action: string }).id ||
          `${module}:${item.action}`,
        name: `${module}:${item.action}`,
        module,
      });
    }
  }
  return result;
}

/**
 * Message for a failed "Reset authenticator" call (contract: backend
 * docs/api-changes/issue-97-totp-authenticator-mfa.md, admin reset).
 */
export function reset2faErrorMessage(err: unknown): string {
  const e = err as { status?: number; data?: unknown; code?: string; message?: string };
  const serverMessage = typeof e?.data === "string" ? e.data : undefined;
  if (e?.code === "MFA_CODE_REQUIRED") {
    return "Enter your authenticator code or a recovery code.";
  }
  if (e?.code === "MFA_CODE_INVALID") {
    return "Invalid code. Check your authenticator app and try again.";
  }
  if (e?.status === 423 || e?.code === "MFA_ACCOUNT_HARD_LOCKED") {
    return "Your account is locked. Contact an administrator to reset your authenticator.";
  }
  if (e?.status === 403) {
    return serverMessage || "You cannot reset this member's authenticator.";
  }
  if (e?.status === 429) {
    return "Too many attempts. Please wait and try again.";
  }
  return serverMessage || e?.message || "Failed to reset 2FA state";
}

export const teamApi = createApi({
  reducerPath: "teamApi",
  baseQuery: async () => ({ data: null }),
  tagTypes: ["TeamMembers", "TeamRoles"],
  endpoints: (builder) => ({
    getTeamMembers: builder.query<
      { members: TeamMember[]; meta: MembersApiResponse["meta"] },
      { search?: string; page?: number; limit?: number }
    >({
      queryFn: async (params = {}) => {
        try {
          if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
            await delay(APP_CONFIG.MOCK_DELAY_MS);
            const { mockTeamMembers } = await import("@/mocks/team.mock");
            return {
              data: {
                // Copy each member: RTK Query freezes returned data, and the mock-mode
                // mutations below must still be able to edit the module-level array.
                members: mockTeamMembers.map((m) => ({ ...m })),
                meta: {
                  totalItems: 0,
                  itemCount: 0,
                  itemsPerPage: 10,
                  totalPages: 1,
                  currentPage: 1,
                  hasNextPage: false,
                  hasPreviousPage: false,
                },
              },
            };
          }
          const queryParams = new URLSearchParams();
          if (params.search) queryParams.append("search", params.search);
          if (params.page) queryParams.append("page", String(params.page));
          if (params.limit) queryParams.append("limit", String(params.limit));

          const url = `/admin/members${queryParams.toString() ? `?${queryParams}` : ""}`;
          const { data } = await axiosInstance.get<MembersApiResponse>(url);
          return {
            data: { members: data.data.map(mapMember), meta: data.meta },
          };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                error instanceof Error
                  ? error.message
                  : "Failed to fetch members",
            },
          };
        }
      },
      providesTags: ["TeamMembers"],
      keepUnusedDataFor: 60,
    }),
    resendInvite: builder.mutation<{ success: boolean }, string>({
      queryFn: async (email) => {
        try {
          const response = await apiFetch("/auth/resend-invite", {
            method: "POST",
            body: JSON.stringify({ email }),
          });

          const responseData = await response.json();

          if (!response.ok) {
            return {
              error: {
                status: response.status,
                data: responseData.message || "Failed to resend invite",
              },
            };
          }

          return { data: { success: true } };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                error instanceof Error
                  ? error.message
                  : "Failed to resend invite",
            },
          };
        }
      },
      invalidatesTags: ["TeamMembers"],
    }),

    getTeamRoles: builder.query<TeamRole[], void>({
      queryFn: async () => {
        try {
          if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
            await delay(APP_CONFIG.MOCK_DELAY_MS);
            const { mockTeamRoles } = await import("@/mocks/team.mock");
            return { data: [...mockTeamRoles] };
          }
          const res = await axiosInstance.get<{
            success: boolean;
            data: TeamRole[];
          }>("/admin/role");
          return { data: res.data.data };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                error instanceof Error
                  ? error.message
                  : "Failed to fetch roles",
            },
          };
        }
      },
      providesTags: ["TeamRoles"],
      keepUnusedDataFor: 300, // cache 5 minutes (roles are semi‑static)
    }),

    getPermissions: builder.query<Permission[], void>({
      queryFn: async () => {
        try {
          if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
            await delay(APP_CONFIG.MOCK_DELAY_MS);
            const { mockPermissions } = await import("@/mocks/team.mock");
            return { data: [...mockPermissions] };
          }
          const res = await axiosInstance.get<{
            success: boolean;
            data: PermissionsMap;
          }>("/admin/role/permissions");
          return { data: mapPermissions(res.data.data) };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                error instanceof Error
                  ? error.message
                  : "Failed to fetch permissions",
            },
          };
        }
      },
      keepUnusedDataFor: 3600, // 1 hour – permissions rarely change
    }),

    getRoleById: builder.query<string[], string>({
      queryFn: async (name) => {
        try {
          if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
            await delay(APP_CONFIG.MOCK_DELAY_MS);
            const { mockPermissions } = await import("@/mocks/team.mock");
            const mockPermIds = mockPermissions.slice(0, 5).map((p) => p.id);
            return { data: mockPermIds };
          }
          const res = await axiosInstance.get<RoleDetailResponse>(
            `/admin/role/${name}`,
          );
          const permIds = res.data.data.permissions.map((p) => p.permission.id);
          return { data: permIds };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                error instanceof Error ? error.message : "Failed to fetch role",
            },
          };
        }
      },
      providesTags: (_result, _error, name) => [
        { type: "TeamRoles", id: name },
        { type: "TeamRoles", id: "ROLE_PERMISSIONS" },
      ],
      keepUnusedDataFor: 300, // 5 minutes
    }),

    updateRolePermissions: builder.mutation<
      { success: boolean; message: string; data?: unknown },
      { id: string; permissions: string[]; roleName?: string }
    >({
      queryFn: async ({ id, permissions }) => {
        try {
          if (APP_CONFIG.MOCK_MODE) {
            await delay(APP_CONFIG.MOCK_DELAY_MS);
            return {
              data: {
                success: true,
                message: "Role updated successfully (mock)",
                data: { id, permissions },
              },
            };
          }

          const response = await apiFetch(`/admin/role/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ permissionIds: permissions }),
          });

          const responseData = await response.json();

          if (!response.ok) {
            return {
              error: {
                status: response.status,
                data: responseData.message || "Failed to update permissions",
              },
            };
          }

          return { data: responseData };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                error instanceof Error
                  ? error.message
                  : "Failed to update permissions",
            },
          };
        }
      },
      // AU11 / A-14: Invalidate by id, roleName, and shared permissions tag
      invalidatesTags: (_result, _error, { id, roleName }) => [
        { type: "TeamRoles", id },
        { type: "TeamRoles", id: "ROLE_PERMISSIONS" },
        ...(roleName ? [{ type: "TeamRoles" as const, id: roleName }] : []),
      ],
    }),

    updateMemberRole: builder.mutation<
      { success: boolean },
      { id: string; roleNames: string[] }
    >({
      queryFn: async ({ id, roleNames }) => {
        try {
          if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
            await delay(APP_CONFIG.MOCK_DELAY_MS);
            const { mockTeamMembers } = await import("@/mocks/team.mock");
            const member = mockTeamMembers.find((m) => m.id === id);
            if (member) member.role = roleNames[0] || member.role;
            return { data: { success: true } };
          }
          await axiosInstance.put(`/admin/members/${id}/roles`, { roleNames });
          return { data: { success: true } };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                error instanceof Error
                  ? error.message
                  : "Failed to update role",
            },
          };
        }
      },
      invalidatesTags: ["TeamMembers"],
    }),

    blockMember: builder.mutation<{ success: boolean }, string>({
      queryFn: async (id) => {
        try {
          if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
            await delay(APP_CONFIG.MOCK_DELAY_MS);
            const { mockTeamMembers } = await import("@/mocks/team.mock");
            const member = mockTeamMembers.find((m) => m.id === id);
            if (member) {
              member.status = 0;
              member.isActive = false;
              member.is_active = false;
            }
            return { data: { success: true } };
          }
          await axiosInstance.put(`/admin/members/${id}/block`);
          return { data: { success: true } };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                error instanceof Error
                  ? error.message
                  : "Failed to block member",
            },
          };
        }
      },
      invalidatesTags: ["TeamMembers"],
    }),

    unblockMember: builder.mutation<{ success: boolean }, string>({
      queryFn: async (id) => {
        try {
          if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
            await delay(APP_CONFIG.MOCK_DELAY_MS);
            const { mockTeamMembers } = await import("@/mocks/team.mock");
            const member = mockTeamMembers.find((m) => m.id === id);
            if (member) {
              member.status = 1;
              member.isActive = true;
              member.is_active = true;
            }
            return { data: { success: true } };
          }
          await axiosInstance.put(`/admin/members/${id}/unblock`);
          return { data: { success: true } };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                error instanceof Error
                  ? error.message
                  : "Failed to unblock member",
            },
          };
        }
      },
      invalidatesTags: ["TeamMembers"],
    }),
    deleteRole: builder.mutation<{ success: boolean }, string>({
      queryFn: async (id) => {
        try {
          await axiosInstance.delete(`/admin/role/${id}`);
          return { data: { success: true } };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                error instanceof Error
                  ? error.message
                  : "Failed to delete role",
            },
          };
        }
      },
      invalidatesTags: ["TeamRoles"],
    }),

    revokedInvite: builder.mutation<{ success: boolean }, string>({
      queryFn: async (id) => {
        try {
          await axiosInstance.delete(`/auth/${id}/remove-invitation`);

          return {
            data: {
              success: true,
            },
          };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                apiErrorText(error, "Failed to revoke invitation"),
            },
          };
        }
      },
      invalidatesTags: ["TeamMembers"],
    }),

    /**
     * Backend #118: the caller proves presence with their own current authenticator or recovery
     * code (`mfa_code`). Errors keep the backend `code` (MFA_CODE_REQUIRED, MFA_CODE_INVALID,
     * MFA_ACCOUNT_HARD_LOCKED) so the dialog can react without signing the admin out.
     */
    resetMember2fa: builder.mutation<
      { success: boolean; message: string },
      { id: string; mfaCode: string }
    >({
      queryFn: async ({ id, mfaCode }) => {
        try {
          if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
            await delay(APP_CONFIG.MOCK_DELAY_MS);
            return {
              data: {
                success: true,
                message: "Two-factor state has been reset.",
              },
            };
          }
          const res = await axiosInstance.post<{
            success: boolean;
            message: string;
          }>(`/admin/members/${encodeURIComponent(id)}/2fa/reset`, {
            mfa_code: mfaCode.trim(),
          });
          return { data: res.data };
        } catch (error: unknown) {
          const axiosErr = error as {
            response?: {
              status?: number;
              data?: { message?: string | string[]; code?: string };
            };
            message?: string;
          };
          const rawMessage = axiosErr.response?.data?.message;
          return {
            error: {
              status: axiosErr.response?.status || 500,
              data:
                (Array.isArray(rawMessage) ? rawMessage.join(", ") : rawMessage) ||
                (error instanceof Error
                  ? error.message
                  : "Failed to reset 2FA"),
              code: axiosErr.response?.data?.code,
            },
          };
        }
      },
      invalidatesTags: ["TeamMembers"],
    }),
  }),
});

export const {
  useGetTeamMembersQuery,
  useGetTeamRolesQuery,
  useGetPermissionsQuery,
  useGetRoleByIdQuery,
  useLazyGetRoleByIdQuery,
  useUpdateRolePermissionsMutation,
  useUpdateMemberRoleMutation,
  useBlockMemberMutation,
  useUnblockMemberMutation,
  useDeleteRoleMutation,
  useResendInviteMutation,
  useRevokedInviteMutation,
  useResetMember2faMutation,
} = teamApi;