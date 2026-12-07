// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";

const h = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  apiFetch: vi.fn(),
  validateImage: vi.fn(),
  validateAvatar: vi.fn(),
  updateBusiness: vi.fn(),
  updateProfile: vi.fn(),
  refetchProfile: vi.fn(),
  getProfile: vi.fn(),
  updateRole: vi.fn(),
  hero: { data: undefined as any, isLoading: false, refetch: vi.fn() },
  updateHero: vi.fn(),
  uploadHeroImage: vi.fn(),
  isUpdating: false,
}));

vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/lib/api-fetch", () => ({ apiFetch: (...a: unknown[]) => h.apiFetch(...a) }));
vi.mock("@/lib/file-validation", () => ({
  validateImageFile: (f: File) => h.validateImage(f),
  validateAvatarFile: (f: File) => h.validateAvatar(f),
}));
vi.mock("@/services/settings.api", () => ({
  useUpdateBusinessProfileMutation: () => [h.updateBusiness, { isLoading: false }],
  useUpdateProfileMutation: () => [h.updateProfile, { isLoading: false }],
  useGetProfileQuery: () => ({ refetch: h.refetchProfile }),
}));
vi.mock("@/services/auth.service", () => ({ getProfile: () => h.getProfile() }));
vi.mock("@/services/team.api", () => ({
  useUpdateRolePermissionsMutation: () => [h.updateRole],
}));
vi.mock("@/services/hero.api", () => ({
  uploadHeroImage: (f: File) => h.uploadHeroImage(f),
  useGetHeroSectionQuery: () => h.hero,
  useUpdateHeroSectionMutation: () => [h.updateHero, { isLoading: h.isUpdating }],
}));
vi.mock("@/lib/store", async () => {
  const rr = await import("react-redux");
  return { useAppDispatch: rr.useDispatch, useAppSelector: rr.useSelector };
});

import authReducer, { setUser } from "@/store/slices/authSlice";
import { useBusinessSettings, getEditedBusinessProfileFields } from "./useBusinessSettings";
import { useProfileSettings } from "./useProfileSettings";
import { useTeamPermissions } from "./useTeamPermissions";
import { useHeroData } from "./useHeroData";

const unwrapOk = (v: unknown = {}) => ({ unwrap: () => Promise.resolve(v) });
const unwrapFail = (e: unknown = new Error("x")) => ({ unwrap: () => Promise.reject(e) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.hero = { data: undefined, isLoading: false, refetch: vi.fn() };
  h.isUpdating = false;
});
afterEach(() => vi.restoreAllMocks());

describe("getEditedBusinessProfileFields", () => {
  const initial = { logo: "/a.png", business_name: "Bright", tagline: "Shine" };

  it("blocks saving (null) when the profile never loaded", () => {
    expect(getEditedBusinessProfileFields(initial, initial, false)).toBeNull();
  });

  it("returns only the changed fields, trimmed", () => {
    expect(getEditedBusinessProfileFields({ ...initial }, initial, true)).toEqual({});
    expect(
      getEditedBusinessProfileFields({ logo: null, business_name: "  New  ", tagline: " Shine " }, initial, true),
    ).toEqual({ logo: null, business_name: "New" });
    expect(getEditedBusinessProfileFields({ ...initial, tagline: "Other" }, initial, true)).toEqual({ tagline: "Other" });
  });

  it("treats a missing stored business name as empty", () => {
    const sparse = { logo: null, business_name: undefined as unknown as string, tagline: "" };
    expect(getEditedBusinessProfileFields({ logo: null, business_name: "  ", tagline: "" }, sparse, true)).toEqual({});
  });
});

describe("useBusinessSettings", () => {
  const initial = { logo: "/a.png", business_name: "Bright", tagline: "Shine" };
  const img = new File(["x"], "logo.png", { type: "image/png" });

  it("starts from the initial data and resyncs when it changes while loaded", () => {
    const { result, rerender } = renderHook(({ d, l }) => useBusinessSettings(d, l), {
      initialProps: { d: initial, l: true },
    });
    expect(result.current.form).toEqual(initial);
    expect(result.current.logo).toBe("/a.png");
    // The API can send logo: null although the hook's input type says string.
    const next = { logo: null as unknown as string, business_name: "B2", tagline: "T2" };
    rerender({ d: next, l: true });
    expect(result.current.form).toEqual(next);
    expect(result.current.logo).toBeNull();
  });

  it("does not overwrite the form with new data until the profile is loaded", () => {
    const { result, rerender } = renderHook(({ d, l }) => useBusinessSettings(d, l), {
      initialProps: { d: initial, l: false },
    });
    rerender({ d: { ...initial, business_name: "Changed" }, l: false });
    expect(result.current.form.business_name).toBe("Bright");
    expect(result.current.isLoaded).toBe(false);
  });

  it("defaults isLoaded to true", () => {
    const { result } = renderHook(() => useBusinessSettings(initial));
    expect(result.current.isLoaded).toBe(true);
  });

  it("updates a field", () => {
    const { result } = renderHook(() => useBusinessSettings(initial));
    act(() => result.current.updateField("tagline", "New"));
    expect(result.current.form.tagline).toBe("New");
  });

  it("rejects an invalid logo before uploading", async () => {
    h.validateImage.mockReturnValue({ isValid: false, error: "Too large" });
    const { result } = renderHook(() => useBusinessSettings(initial));
    await act(async () => {
      await result.current.handleLogoUpload(img);
    });
    expect(h.toast.error).toHaveBeenCalledWith("Too large");
    expect(h.apiFetch).not.toHaveBeenCalled();
    expect(result.current.isUploading).toBe(false);
  });

  it("uploads a logo (array response) and uses the returned path", async () => {
    h.validateImage.mockReturnValue({ isValid: true });
    h.apiFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ data: [{ path: "/new.png" }] }) });
    const { result } = renderHook(() => useBusinessSettings(initial));
    await act(async () => {
      await result.current.handleLogoUpload(img);
    });
    const [url, init] = h.apiFetch.mock.calls[0];
    expect(url).toBe("/admin/files/upload");
    expect(init.method).toBe("POST");
    expect((init.body as FormData).get("files")).toBe(img);
    expect(result.current.logo).toBe("/new.png");
    expect(result.current.form.logo).toBe("/new.png");
    expect(h.toast.success).toHaveBeenCalledWith("Logo uploaded");
    expect(result.current.isUploading).toBe(false);
  });

  it("accepts an object response too", async () => {
    h.validateImage.mockReturnValue({ isValid: true });
    h.apiFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ data: { path: "/obj.png" } }) });
    const { result } = renderHook(() => useBusinessSettings(initial));
    await act(async () => {
      await result.current.handleLogoUpload(img);
    });
    expect(result.current.logo).toBe("/obj.png");
  });

  it("keeps the old logo and reports failure on a bad HTTP status or exception", async () => {
    h.validateImage.mockReturnValue({ isValid: true });
    const { result } = renderHook(() => useBusinessSettings(initial));
    h.apiFetch.mockResolvedValue({ ok: false });
    await act(async () => {
      await result.current.handleLogoUpload(img);
    });
    expect(h.toast.error).toHaveBeenLastCalledWith("Failed to upload logo");
    h.apiFetch.mockRejectedValue(new Error("net"));
    await act(async () => {
      await result.current.handleLogoUpload(img);
    });
    expect(h.toast.error).toHaveBeenCalledTimes(2);
    expect(result.current.logo).toBe("/a.png");
    expect(result.current.isUploading).toBe(false);
  });

  it("removes the logo", () => {
    const { result } = renderHook(() => useBusinessSettings(initial));
    act(() => result.current.handleDeleteLogo());
    expect(result.current.logo).toBeNull();
    expect(result.current.form.logo).toBeNull();
    expect(h.toast.success).toHaveBeenCalledWith("Logo removed");
  });

  it("refuses to save when the profile has not loaded, making zero update calls", async () => {
    const { result } = renderHook(() => useBusinessSettings(initial, false));
    await act(async () => {
      await result.current.handleSave();
    });
    expect(h.toast.error).toHaveBeenCalledWith("Cannot save: business profile has not loaded successfully");
    expect(h.updateBusiness).not.toHaveBeenCalled();
  });

  it("makes no update call when nothing changed", async () => {
    const { result } = renderHook(() => useBusinessSettings(initial));
    await act(async () => {
      await result.current.handleSave();
    });
    expect(h.toast.info).toHaveBeenCalledWith("No changes to save");
    expect(h.updateBusiness).not.toHaveBeenCalled();
  });

  it("saves the full trimmed profile when something changed", async () => {
    h.updateBusiness.mockReturnValue(unwrapOk());
    const { result } = renderHook(() => useBusinessSettings(initial));
    act(() => result.current.updateField("business_name", "  New Name "));
    await act(async () => {
      await result.current.handleSave();
    });
    expect(h.updateBusiness).toHaveBeenCalledWith({ logo: "/a.png", business_name: "New Name", tagline: "Shine" });
    expect(h.toast.success).toHaveBeenCalledWith("Business profile updated");
  });

  it("reports a failed save", async () => {
    h.updateBusiness.mockReturnValue(unwrapFail());
    const { result } = renderHook(() => useBusinessSettings(initial));
    act(() => result.current.updateField("tagline", "X"));
    await act(async () => {
      await result.current.handleSave();
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to update business profile");
  });
});

describe("useProfileSettings", () => {
  function setup(initial = base) {
    const store = configureStore({ reducer: { auth: authReducer } });
    const wrapper = ({ children }: { children: React.ReactNode }) => <Provider store={store}>{children}</Provider>;
    return { store, ...renderHook(({ d }) => useProfileSettings(d), { wrapper, initialProps: { d: initial } }) };
  }
  const base = { first_name: "Ann", last_name: "Lee", email: "ann@example.com", phone: "+15551234567", avatar: "/av.png" } as any;

  it("formats the backend phone number and exposes the avatar", () => {
    const { result } = setup();
    expect(result.current.form.phone).toBe("(555) 123-4567");
    expect(result.current.avatar).toBe("/av.png");
    expect(result.current.isUploading).toBe(false);
  });

  it("initialises once the data arrives and does not reinitialise afterwards", () => {
    const empty = { ...base, first_name: "", phone: "", avatar: null };
    const { result, rerender } = setup(empty);
    expect(result.current.form.first_name).toBe("");
    rerender({ d: base });
    expect(result.current.form.first_name).toBe("Ann");
    expect(result.current.avatar).toBe("/av.png");
    rerender({ d: { ...base, first_name: "Other" } });
    expect(result.current.form.first_name).toBe("Ann");
  });

  it("sanitises names and formats phone input", () => {
    const { result } = setup();
    act(() => result.current.updateNameField("first_name", "An<n>1 O'Brien-Lee"));
    expect(result.current.form.first_name).toBe("Ann O'Brien-Lee");
    act(() => result.current.updateNameField("last_name", "L3e"));
    expect(result.current.form.last_name).toBe("Le");
    act(() => result.current.updatePhoneField("5559998888x"));
    expect(result.current.form.phone).toBe("(555) 999-8888");
    act(() => result.current.updateField("email", "new@example.com"));
    expect(result.current.form.email).toBe("new@example.com");
  });

  it("rejects an invalid avatar and does not set a preview", () => {
    h.validateAvatar.mockReturnValue({ isValid: false, error: "Bad type" });
    const { result } = setup();
    act(() => result.current.handleAvatarUpload(new File(["x"], "a.exe")));
    expect(h.toast.error).toHaveBeenCalledWith("Bad type");
    expect(result.current.avatar).toBe("/av.png");
  });

  it("accepts a valid avatar, previews it and can delete it", () => {
    h.validateAvatar.mockReturnValue({ isValid: true });
    (URL as any).createObjectURL = vi.fn(() => "blob:preview");
    const { result } = setup();
    act(() => result.current.handleAvatarUpload(new File(["x"], "a.png")));
    expect(result.current.avatar).toBe("blob:preview");
    act(() => result.current.handleDeleteAvatar());
    expect(result.current.avatar).toBeNull();
    expect(result.current.form.avatar).toBeNull();
  });

  it("saves the trimmed profile with the avatar file, refetches and syncs Redux", async () => {
    h.validateAvatar.mockReturnValue({ isValid: true });
    (URL as any).createObjectURL = vi.fn(() => "blob:preview");
    h.updateProfile.mockReturnValue(unwrapOk());
    h.getProfile.mockResolvedValue({ id: "u1", email: "ann@example.com", role: "Admin", permissions: [] });
    const { result, store } = setup();
    const file = new File(["x"], "a.png");
    act(() => result.current.handleAvatarUpload(file));
    act(() => result.current.updateNameField("first_name", "  Anna "));
    await act(async () => {
      await result.current.handleSave();
    });
    expect(h.updateProfile).toHaveBeenCalledWith({
      firstName: "Anna",
      lastName: "Lee",
      phoneNumber: "+15551234567",
      image: file,
    });
    expect(h.toast.success).toHaveBeenCalledWith("Profile updated");
    expect(h.refetchProfile).toHaveBeenCalled();
    expect(store.getState().auth.user).toMatchObject({ id: "u1" });
  });

  it("reports a failed save and leaves Redux untouched", async () => {
    h.updateProfile.mockReturnValue(unwrapFail());
    const { result, store } = setup();
    await act(async () => {
      await result.current.handleSave();
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to update profile");
    expect(store.getState().auth.user).toBeNull();
    expect(h.getProfile).not.toHaveBeenCalled();
  });
});

describe("useTeamPermissions", () => {
  const me = { id: "me", email: "me@example.com", role: "Manager", roleId: "r1", roleIds: ["r1", "r9"], roles: ["Manager"], permissions: ["lead:read"] } as any;

  function setup(user: any = me) {
    const store = configureStore({ reducer: { auth: authReducer } });
    store.dispatch(setUser(user));
    const dispatchSpy = vi.spyOn(store, "dispatch");
    const wrapper = ({ children }: { children: React.ReactNode }) => <Provider store={store}>{children}</Provider>;
    return { store, dispatchSpy, ...renderHook(() => useTeamPermissions(), { wrapper }) };
  }

  class FakeChannel {
    static instances: FakeChannel[] = [];
    posted: unknown[] = [];
    closed = false;
    constructor(public name: string) {
      FakeChannel.instances.push(this);
    }
    postMessage(m: unknown) {
      this.posted.push(m);
    }
    close() {
      this.closed = true;
    }
  }

  beforeEach(() => {
    FakeChannel.instances = [];
    vi.stubGlobal("BroadcastChannel", FakeChannel);
    h.getProfile.mockResolvedValue({ ...me, permissions: ["server:truth"] });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("optimistically updates, saves, refreshes from the server and broadcasts after success", async () => {
    h.updateRole.mockReturnValue(unwrapOk({ success: true, message: "Saved!" }));
    const { result, store } = setup();
    let out: boolean | undefined;
    await act(async () => {
      out = await result.current.handleSavePermissions("r1", ["p1"], "Manager", ["lead:read", "lead:update"]);
    });
    expect(out).toBe(true);
    expect(h.updateRole).toHaveBeenCalledWith({ id: "r1", permissions: ["p1"], roleName: "Manager" });
    expect(h.toast.success).toHaveBeenCalledWith("Saved!");
    expect(store.getState().auth.user?.permissions).toEqual(["server:truth"]);
    expect(FakeChannel.instances[0].name).toBe("auth_permissions_sync");
    expect(FakeChannel.instances[0].posted).toEqual([{ type: "ROLE_PERMISSIONS_UPDATED", roleId: "r1", roleName: "Manager" }]);
    expect(FakeChannel.instances[0].closed).toBe(true);
  });

  it("uses the default success message and survives a failing profile refresh and broadcast", async () => {
    h.updateRole.mockReturnValue(unwrapOk({}));
    h.getProfile.mockRejectedValue(new Error("down"));
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        constructor() {
          throw new Error("no bc");
        }
      },
    );
    const { result } = setup();
    let out: boolean | undefined;
    await act(async () => {
      out = await result.current.handleSavePermissions("other", ["p"], "Other");
    });
    expect(out).toBe(true);
    expect(h.toast.success).toHaveBeenCalledWith("Permissions updated successfully");
    expect(console.error).toHaveBeenCalledWith("Failed to refresh user profile from server:", expect.any(Error));
    expect(console.warn).toHaveBeenCalledWith("Failed to broadcast permission sync:", expect.any(Error));
  });

  it("skips broadcasting when BroadcastChannel is unavailable", async () => {
    h.updateRole.mockReturnValue(unwrapOk({ success: true }));
    vi.unstubAllGlobals();
    const saved = (globalThis as any).BroadcastChannel;
    delete (globalThis as any).BroadcastChannel;
    try {
      const { result } = setup();
      await act(async () => {
        await result.current.handleSavePermissions("x", ["p"]);
      });
      expect(FakeChannel.instances).toHaveLength(0);
    } finally {
      (globalThis as any).BroadcastChannel = saved;
    }
  });

  it("when the API reports success:false, rolls the current user back and re-syncs from the server", async () => {
    h.updateRole.mockReturnValue(unwrapOk({ success: false, message: "Denied" }));
    const { result, store, dispatchSpy } = setup();
    await act(async () => {
      await result.current.handleSavePermissions("r1", ["p1"], "Manager", ["hacked:all"]);
    });
    expect(h.toast.error).toHaveBeenCalledWith("Denied");
    expect(FakeChannel.instances).toHaveLength(0);
    // optimistic update, rollback to snapshot, then server truth
    const permsSeen = dispatchSpy.mock.calls
      .map((c) => (c[0] as any).payload?.permissions)
      .filter(Boolean);
    expect(permsSeen).toEqual([["hacked:all"], ["lead:read"], ["server:truth"]]);
    expect(store.getState().auth.user?.permissions).toEqual(["server:truth"]);
  });

  it("falls back to a default message on success:false without message, and tolerates a failing re-sync", async () => {
    h.updateRole.mockReturnValue(unwrapOk({ success: false }));
    h.getProfile.mockRejectedValue(new Error("down"));
    const { result, store } = setup();
    await act(async () => {
      await result.current.handleSavePermissions("r1", ["p1"], "Manager", ["hacked:all"]);
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to update permissions");
    expect(store.getState().auth.user?.permissions).toEqual(["lead:read"]);
    expect(console.error).toHaveBeenCalledWith(
      "Failed to re-sync user profile after rejected permission update:",
      expect.any(Error),
    );
  });

  it("on a request failure returns false, rolls back and shows the server data string or default", async () => {
    h.updateRole.mockReturnValue(unwrapFail({ data: "Server said no" }));
    const { result, store } = setup();
    let out: boolean | undefined;
    await act(async () => {
      out = await result.current.handleSavePermissions("r1", ["p1"], "Manager", ["hacked:all"]);
    });
    expect(out).toBe(false);
    expect(h.toast.error).toHaveBeenCalledWith("Server said no");
    expect(store.getState().auth.user?.permissions).toEqual(["server:truth"]);

    h.updateRole.mockReturnValue(unwrapFail({}));
    h.getProfile.mockRejectedValue(new Error("offline"));
    await act(async () => {
      out = await result.current.handleSavePermissions("r1", ["p1"], "Manager", ["hacked:all"]);
    });
    expect(out).toBe(false);
    expect(h.toast.error).toHaveBeenLastCalledWith("Failed to save permissions");
    // offline: local snapshot restored, never stuck on the optimistic value
    expect(store.getState().auth.user?.permissions).toEqual(["server:truth"]);
    expect(console.error).toHaveBeenCalledWith(
      "Failed to re-sync user profile after permission update failure:",
      expect.any(Error),
    );
  });

  it.each([
    ["by roleId", "r1", undefined],
    ["by one of roleIds", "r9", undefined],
    ["by role name (case/space insensitive)", "zzz", "  manager "],
  ])("recognises that the current user's role was edited %s", async (_n, roleId, roleName) => {
    h.updateRole.mockReturnValue(unwrapFail({}));
    h.getProfile.mockRejectedValue(new Error("off"));
    const { result, store, dispatchSpy } = setup();
    await act(async () => {
      await result.current.handleSavePermissions(roleId, ["p"], roleName, ["new:perm"]);
    });
    const seen = dispatchSpy.mock.calls.map((c) => (c[0] as any).payload?.permissions).filter(Boolean);
    expect(seen).toEqual([["new:perm"], ["lead:read"]]);
    expect(store.getState().auth.user?.permissions).toEqual(["lead:read"]);
  });

  it("matches the user's secondary roles by name", async () => {
    h.updateRole.mockReturnValue(unwrapFail({}));
    h.getProfile.mockRejectedValue(new Error("off"));
    const multi = { ...me, role: "Other", roleId: "x", roleIds: undefined, roles: ["Other", "Support"] };
    const { result, dispatchSpy } = setup(multi);
    await act(async () => {
      await result.current.handleSavePermissions("unmatched", ["p"], "support", ["new:perm"]);
    });
    const seen = dispatchSpy.mock.calls.map((c) => (c[0] as any).payload?.permissions).filter(Boolean);
    expect(seen[0]).toEqual(["new:perm"]);
  });

  it("does not touch the current user's permissions when another role is edited", async () => {
    h.updateRole.mockReturnValue(unwrapOk({ success: true }));
    h.getProfile.mockRejectedValue(new Error("x"));
    const { result, store } = setup({ ...me, roles: undefined });
    await act(async () => {
      await result.current.handleSavePermissions("other", ["p"], "Other", ["x:y"]);
    });
    expect(store.getState().auth.user?.permissions).toEqual(["lead:read"]);
  });

  it("does not apply an optimistic update without permNames, and handles a signed-out user", async () => {
    h.updateRole.mockReturnValue(unwrapOk({ success: true }));
    const { result, store } = setup(null);
    expect(store.getState().auth.user).toBeNull();
    await act(async () => {
      await result.current.handleSavePermissions("r1", ["p"], "Manager");
    });
    expect(store.getState().auth.user?.permissions).toEqual(["server:truth"]);
  });

  it("with an empty roleId and no name, never treats the update as the user's own role", async () => {
    h.updateRole.mockReturnValue(unwrapOk({ success: true }));
    h.getProfile.mockRejectedValue(new Error("x"));
    const { result, store } = setup();
    await act(async () => {
      await result.current.handleSavePermissions("", ["p"], undefined, ["x:y"]);
    });
    expect(store.getState().auth.user?.permissions).toEqual(["lead:read"]);
  });
});

describe("useHeroData", () => {
  it("returns form defaults while there is no hero content", () => {
    const { result } = renderHook(() => useHeroData());
    expect(result.current.initialData).toEqual({
      eyebrowText: "",
      mainHeadline: "",
      subtext: "",
      starRating: "",
      carsWashed: "",
      avgTime: "",
      backgroundImageUrl: [],
      bannerImageUrl: undefined,
      status: "form",
      textAlignment: "left",
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.refetch).toBe(h.hero.refetch);
  });

  it("maps snake_case content, defaulting missing display stats", () => {
    h.hero.data = {
      content: {
        eyebrow_text: "E",
        main_headline: "H",
        subtext: "S",
        background_image_url: "/bg.png",
        banner_image_url: "/banner.png",
        status: "banner",
        text_alignment: "center",
      },
    };
    const { result } = renderHook(() => useHeroData());
    expect(result.current.initialData).toEqual({
      eyebrowText: "E",
      mainHeadline: "H",
      subtext: "S",
      starRating: "4.9",
      carsWashed: "12K+",
      avgTime: "15-Min Average",
      backgroundImageUrl: ["/bg.png"],
      bannerImageUrl: "/banner.png",
      status: "banner",
      textAlignment: "center",
    });
  });

  it("maps camelCase content, array backgrounds and normalises odd alignment to left", () => {
    h.hero.data = {
      content: {
        star_rating: "5.0",
        cars_washed: "1K",
        avg_time: "10m",
        backgroundImageUrl: ["/a.png", "/b.png"],
        bannerImageUrl: "/b.png",
        textAlignment: "right",
      },
    };
    const a = renderHook(() => useHeroData());
    expect(a.result.current.initialData).toMatchObject({
      starRating: "5.0",
      carsWashed: "1K",
      avgTime: "10m",
      backgroundImageUrl: ["/a.png", "/b.png"],
      bannerImageUrl: "/b.png",
      status: "form",
      textAlignment: "right",
    });
    h.hero.data = { content: { text_alignment: "justify" } };
    const b = renderHook(() => useHeroData());
    expect(b.result.current.initialData.textAlignment).toBe("left");
    expect(b.result.current.initialData.backgroundImageUrl).toEqual([]);
  });

  it("uploads an image, toasts and returns the stored path", async () => {
    h.uploadHeroImage.mockResolvedValue("/storage/x.png");
    const { result } = renderHook(() => useHeroData());
    let out: string | undefined;
    await act(async () => {
      out = await result.current.handleImageUpload(new File(["x"], "x.png"));
    });
    expect(out).toBe("/storage/x.png");
    expect(h.toast.success).toHaveBeenCalledWith("Image uploaded successfully");
  });

  it("reports isUpdating from the mutation", () => {
    h.isUpdating = true;
    const { result } = renderHook(() => useHeroData());
    expect(result.current.isUpdating).toBe(true);
  });

  const form = {
    eyebrowText: "E",
    mainHeadline: "H",
    subtext: "S",
    starRating: "4.9",
    carsWashed: "1K",
    avgTime: "15",
    backgroundImageUrl: ["https://api.example.com/storage/a.png", "/storage/b.png"],
    bannerImageUrl: "https://api.example.com/storage/banner.png",
    status: "form" as const,
    textAlignment: "left" as const,
  };

  it("saves content with the API base url stripped from stored image paths", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", " https://api.example.com ");
    h.updateHero.mockReturnValue(unwrapOk());
    const { result } = renderHook(() => useHeroData());
    await act(async () => {
      await result.current.handleSave({ ...form, text_alignment: "right" });
    });
    expect(h.updateHero).toHaveBeenCalledWith({
      key: "home_hero",
      data: {
        content: {
          eyebrow_text: "E",
          main_headline: "H",
          subtext: "S",
          star_rating: "4.9",
          cars_washed: "1K",
          avg_time: "15",
          status: "form",
          text_alignment: "right",
          backgroundImageUrl: ["/storage/a.png", "/storage/b.png"],
          bannerImageUrl: "/storage/banner.png",
        },
      },
    });
    // A-24: the editor has no on/off switch, so Save must not send is_active and re-enable the section.
    expect("is_active" in h.updateHero.mock.calls[0][0].data).toBe(false);
    expect(h.toast.success).toHaveBeenCalledWith("Hero section updated successfully");
    expect(h.hero.refetch).toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("keeps urls untouched without a base url, omits an empty banner and uses textAlignment", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    h.updateHero.mockReturnValue(unwrapOk());
    const { result } = renderHook(() => useHeroData());
    await act(async () => {
      await result.current.handleSave({ ...form, bannerImageUrl: undefined, textAlignment: "center" });
    });
    const content = h.updateHero.mock.calls[0][0].data.content;
    expect(content.backgroundImageUrl).toEqual(form.backgroundImageUrl);
    expect("bannerImageUrl" in content).toBe(false);
    expect(content.text_alignment).toBe("center");
    vi.unstubAllEnvs();
  });

  it("strips the base from a non-array banner only when it matches, and tolerates a missing background list", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example.com");
    h.updateHero.mockReturnValue(unwrapOk());
    const { result } = renderHook(() => useHeroData());
    await act(async () => {
      await result.current.handleSave({
        ...form,
        backgroundImageUrl: undefined as unknown as string[],
        bannerImageUrl: "https://cdn.other.com/b.png",
      });
    });
    const content = h.updateHero.mock.calls[0][0].data.content;
    expect(content.backgroundImageUrl).toEqual([]);
    expect(content.bannerImageUrl).toBe("https://cdn.other.com/b.png");
    vi.unstubAllEnvs();
  });

  it("toasts and rethrows when the save fails", async () => {
    const err = new Error("nope");
    h.updateHero.mockReturnValue(unwrapFail(err));
    const { result } = renderHook(() => useHeroData());
    await act(async () => {
      await expect(result.current.handleSave(form)).rejects.toBe(err);
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to update hero section");
    expect(h.hero.refetch).not.toHaveBeenCalled();
  });

  // A-24 (#215): a failed read must not let Save publish a blank hero.
  it("reports a failed read and refuses to save, sending no update", async () => {
    h.hero = { data: undefined, isLoading: false, isError: true, error: { status: 500, data: "Request failed: 500" }, refetch: vi.fn() } as typeof h.hero;
    const { result } = renderHook(() => useHeroData());
    expect(result.current.loadError).toEqual({ message: "Request failed: 500" });
    await act(async () => {
      await expect(result.current.handleSave(form)).rejects.toThrow("Hero section was not loaded");
    });
    expect(h.updateHero).not.toHaveBeenCalled();
    expect(h.toast.error).toHaveBeenCalledWith("The hero section could not be loaded, so nothing was saved. Retry the load first.");
  });

  it("uses a generic load error message when the error carries no text", () => {
    h.hero = { data: undefined, isLoading: false, isError: true, error: { status: 500 }, refetch: vi.fn() } as typeof h.hero;
    const { result } = renderHook(() => useHeroData());
    expect(result.current.loadError).toEqual({ message: "The hero section could not be loaded." });
  });

  it("has no load error after a good read", () => {
    h.hero = { data: { content: {} }, isLoading: false, isError: false, refetch: vi.fn() } as typeof h.hero;
    const { result } = renderHook(() => useHeroData());
    expect(result.current.loadError).toBeNull();
  });
});
