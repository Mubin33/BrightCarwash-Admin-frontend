import { describe, it, expect } from "vitest";
import reducer, {
  resetCampaignCreation,
  setCampaignName,
  setTags,
  addTag,
  removeTag,
  setTagInput,
  setSelectedTemplateName,
  setTemplateId,
  setDesignFilled,
  setSelectedGroup,
  setSubject,
  loadCampaignForEdit,
  restoreCampaignDraft,
} from "./campaignCreationSlice";

const initial = reducer(undefined, { type: "@@init" });

describe("campaignCreationSlice", () => {
  it("has an empty initial state", () => {
    expect(initial).toEqual({
      campaignName: "",
      tags: [],
      tagInput: "",
      selectedTemplateName: "",
      templateId: null,
      designFilled: false,
      selectedGroupId: null,
      selectedGroupName: null,
      subject: "",
      previewText: "",
      filled: { recipients: false, subject: false, design: false },
      isEdit: false,
      campaignId: null,
    });
  });

  it("sets simple fields", () => {
    let s = reducer(initial, setCampaignName("Spring"));
    s = reducer(s, setTagInput("sal"));
    s = reducer(s, setSelectedTemplateName("Welcome"));
    s = reducer(s, setTags(["a", "b"]));
    expect(s).toMatchObject({
      campaignName: "Spring",
      tagInput: "sal",
      selectedTemplateName: "Welcome",
      tags: ["a", "b"],
    });
  });

  it("addTag appends but never duplicates; removeTag removes only that tag", () => {
    let s = reducer(initial, addTag("sale"));
    s = reducer(s, addTag("sale"));
    s = reducer(s, addTag("new"));
    expect(s.tags).toEqual(["sale", "new"]);
    s = reducer(s, removeTag("sale"));
    expect(s.tags).toEqual(["new"]);
    s = reducer(s, removeTag("absent"));
    expect(s.tags).toEqual(["new"]);
  });

  it("setTemplateId marks the design filled, and clearing it unmarks it", () => {
    let s = reducer(initial, setTemplateId("tpl-1"));
    expect(s).toMatchObject({ templateId: "tpl-1", designFilled: true });
    expect(s.filled.design).toBe(true);
    s = reducer(s, setTemplateId(null));
    expect(s).toMatchObject({ templateId: null, designFilled: false });
    expect(s.filled.design).toBe(false);
    s = reducer(s, setTemplateId(""));
    expect(s.designFilled).toBe(false);
  });

  it("setDesignFilled keeps both flags in sync", () => {
    let s = reducer(initial, setDesignFilled(true));
    expect(s.designFilled).toBe(true);
    expect(s.filled.design).toBe(true);
    s = reducer(s, setDesignFilled(false));
    expect(s.designFilled).toBe(false);
    expect(s.filled.design).toBe(false);
  });

  it("setSelectedGroup records the group and the recipients card", () => {
    const s = reducer(initial, setSelectedGroup({ id: "g1", name: "VIPs" }));
    expect(s).toMatchObject({ selectedGroupId: "g1", selectedGroupName: "VIPs" });
    expect(s.filled.recipients).toBe(true);
  });

  it("setSubject records subject and preview and marks the subject card", () => {
    const s = reducer(initial, setSubject({ subject: "Hi", preview: "Preview" }));
    expect(s).toMatchObject({ subject: "Hi", previewText: "Preview" });
    expect(s.filled.subject).toBe(true);
  });

  it("loadCampaignForEdit discards prior state, applies the payload and sets isEdit", () => {
    let s = reducer(initial, setCampaignName("stale"));
    s = reducer(s, addTag("stale-tag"));
    s = reducer(s, setSelectedGroup({ id: "old", name: "Old" }));
    s = reducer(s, loadCampaignForEdit({ campaignId: "c9", campaignName: "Edited", tags: ["t"] }));
    expect(s.isEdit).toBe(true);
    expect(s.campaignId).toBe("c9");
    expect(s.campaignName).toBe("Edited");
    expect(s.tags).toEqual(["t"]);
    expect(s.selectedGroupId).toBeNull();
    expect(s.filled.recipients).toBe(false);
  });

  it("restoreCampaignDraft merges over the current state and clears isEdit", () => {
    let s = reducer(initial, loadCampaignForEdit({ campaignId: "c9" }));
    expect(s.isEdit).toBe(true);
    s = reducer(s, setCampaignName("keep"));
    s = reducer(s, restoreCampaignDraft({ subject: "Draft subject", isEdit: true }));
    expect(s.isEdit).toBe(false);
    expect(s.subject).toBe("Draft subject");
    expect(s.campaignName).toBe("keep");
    expect(s.campaignId).toBe("c9");
  });

  it("resetCampaignCreation returns to the pristine state", () => {
    let s = reducer(initial, setCampaignName("x"));
    s = reducer(s, setSelectedGroup({ id: "g", name: "G" }));
    s = reducer(s, loadCampaignForEdit({ campaignId: "c" }));
    expect(reducer(s, resetCampaignCreation())).toEqual(initial);
  });
});
