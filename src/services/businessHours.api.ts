import { createApi } from "@reduxjs/toolkit/query/react";

import { fetchFromBackend } from "@/lib/api-fetch";

export { fetchFromBackend };

export interface BusinessHoursContent {
  sunday: {
    start_time: string;
    end_time: string;
  };

  mondayThursday: {
    start_time: string;
    end_time: string;
  };

  fridaySaturday: {
    start_time: string;
    end_time: string;
  };
}

export interface BusinessHoursResponse {
  section_key: string;
  section_type: string;
  content: BusinessHoursContent;
  is_active: boolean;
  sort_order: number;
}

export interface ApiResponse<T> {
  data: T;
}

interface EditBusinessHoursRequest {
  section_name: string;

  // An existing section is sent its edited content only; creating one also needs its metadata.
  body: {
    section_key?: string;
    section_type?: string;
    content: BusinessHoursContent;
    is_active?: boolean;
    sort_order?: number;
  };
}

export const businessHoursApi = createApi({
  reducerPath: "businessHoursApi",

  baseQuery: async () => ({
    data: null,
  }),

  tagTypes: ["Business_Hours"],

  endpoints: (builder) => ({
    // GET Business Hours. null means the section was never created (404), which is not a failed
    // read: a failed read stays an error so the editor cannot save defaults over real hours (A-24).
    getBusinessHours: builder.query<
      BusinessHoursResponse | null,
      { section_name: string }
    >({
      queryFn: async ({ section_name }) => {
        try {
          const json = await fetchFromBackend<
            ApiResponse<BusinessHoursResponse>
          >(`/admin/sections/${section_name}`, {
            method: "GET",
          });

          return {
            data: json.data,
          };
        } catch (error) {
          const status = (error as { status?: number } | null)?.status;
          if (status === 404) return { data: null };
          return {
            error: {
              status: status ?? 500,
              data:
                error instanceof Error
                  ? error.message
                  : "Failed to get Business Hours",
            },
          };
        }
      },

      providesTags: ["Business_Hours"],
    }),

    // PATCH Business Hours
    editBusinessHours: builder.mutation<
      ApiResponse<BusinessHoursResponse>,
      EditBusinessHoursRequest
    >({
      queryFn: async ({ section_name, body }) => {
        try {
          const json = await fetchFromBackend<BusinessHoursResponse>(
            `/admin/sections/${section_name}`,
            {
              method: "PATCH",
              body: JSON.stringify(body),
            },
          );

          return {
            data: {
              data: json,
            },
          };
        } catch (error) {
          return {
            error: {
              status: 500,
              data:
                error instanceof Error
                  ? error.message
                  : "Failed to update Business Hours",
            },
          };
        }
      },

      invalidatesTags: ["Business_Hours"],
    }),
  }),
});

export const { useGetBusinessHoursQuery, useEditBusinessHoursMutation } =
  businessHoursApi;
