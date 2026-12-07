"use client";

import { useHeroData, type HeroFormData } from "@/hooks/useHeroData";
import { AlertCircle, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { HeroBackgroundImage } from "./HeroBackgroundImage";
import { HeroHeader } from "./HeroHeader";
import { HeroRightSideContent } from "./HeroRightSideContent";
import { HeroTextContent } from "./HeroTextContent";

export function HeroContent() {
  const {
    initialData,
    isLoading,
    isUpdating,
    handleImageUpload,
    handleSave,
    loadError,
    refetch,
  } = useHeroData();

  const buildFormData = (data: HeroFormData): HeroFormData => ({
    eyebrowText: data.eyebrowText,
    mainHeadline: data.mainHeadline,
    subtext: data.subtext,
    starRating: data.starRating,
    carsWashed: data.carsWashed,
    avgTime: data.avgTime,
    status: data.status,
    backgroundImageUrl: data.backgroundImageUrl || [],
    bannerImageUrl: data.bannerImageUrl,
    textAlignment: data.textAlignment,
  });

  const [formData, setFormData] = useState<HeroFormData>(() =>
    buildFormData(initialData),
  );
  const [isBannerUploading, setIsBannerUploading] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      const next = buildFormData(initialData);
      setFormData((prev) => {
        if (
          prev.eyebrowText === next.eyebrowText &&
          prev.mainHeadline === next.mainHeadline &&
          prev.subtext === next.subtext &&
          prev.starRating === next.starRating &&
          prev.carsWashed === next.carsWashed &&
          prev.avgTime === next.avgTime &&
          prev.status === next.status &&
          JSON.stringify(prev.backgroundImageUrl) ===
            JSON.stringify(next.backgroundImageUrl) &&
          prev.bannerImageUrl === next.bannerImageUrl &&
          prev.textAlignment === next.textAlignment
        ) {
          return prev;
        }
        return next;
      });
    }
  }, [initialData, isLoading]);

  const updateField = <K extends keyof HeroFormData>(
    key: K,
    value: HeroFormData[K],
  ) => {
    setFormData((prev) => {
      const updated = { ...prev, [key]: value };

      // Auto-save when text alignment changes
      if (key === "textAlignment") {
        handleSave({
          eyebrowText: updated.eyebrowText,
          mainHeadline: updated.mainHeadline,
          subtext: updated.subtext,
          starRating: updated.starRating,
          carsWashed: updated.carsWashed,
          avgTime: updated.avgTime,
          backgroundImageUrl: updated.backgroundImageUrl,
          bannerImageUrl: updated.bannerImageUrl,
          status: updated.status,
          textAlignment: value as HeroFormData["textAlignment"],
          text_alignment: value as HeroFormData["textAlignment"],
        } as HeroFormData & { text_alignment?: HeroFormData["textAlignment"] });
      }

      return updated;
    });
  };

  const buildSavePayload = (overrides?: Partial<HeroFormData>) => {
    const data = { ...formData, ...overrides };
    return {
      eyebrowText: data.eyebrowText,
      mainHeadline: data.mainHeadline,
      subtext: data.subtext,
      starRating: data.starRating,
      carsWashed: data.carsWashed,
      avgTime: data.avgTime,
      backgroundImageUrl: data.backgroundImageUrl || [],
      bannerImageUrl: data.bannerImageUrl,
      status: data.status,
      textAlignment: data.textAlignment,
      text_alignment: data.textAlignment,
    } as HeroFormData & { text_alignment?: HeroFormData["textAlignment"] };
  };

  const handleBannerImageUpload = async (file: File): Promise<string> => {
    setIsBannerUploading(true);
    try {
      return await handleImageUpload(file);
    } finally {
      setIsBannerUploading(false);
    }
  };

  const handleBannerImageSave = async (data: { bannerImageUrl: string }) => {
    updateField("bannerImageUrl", data.bannerImageUrl);
    await handleSave(buildSavePayload({ bannerImageUrl: data.bannerImageUrl }));
  };

  const handleBackgroundSave = async (data: {
    backgroundImageUrl: string[];
  }) => {
    updateField("backgroundImageUrl", data.backgroundImageUrl);
    await handleSave(
      buildSavePayload({ backgroundImageUrl: data.backgroundImageUrl }),
    );
  };

  const handleFullSave = async () => {
    await handleSave(buildSavePayload());
  };

  // Choosing a layout only changes the form. Nothing is saved, and no toast
  // shows, until the Update button is clicked (handleFullSave).
  const handleStatusChange = (newStatus: "form" | "banner" | "hidden") => {
    updateField("status", newStatus);
  };

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 w-full">
        <div className="h-10 w-48 bg-gray-200 rounded animate-pulse" />
        <div className="h-64 bg-gray-100 rounded-lg animate-pulse" />
        <div className="h-64 bg-gray-100 rounded-lg animate-pulse" />
      </div>
    );
  }

  // A failed read must not show an empty form that Update would publish (A-24).
  if (loadError) {
    return (
      <div
        role="alert"
        className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 font-inter text-sm flex items-start gap-3"
      >
        <AlertCircle size={20} className="text-red-500 shrink-0 mt-0.5" />
        <div className="flex flex-col gap-1">
          <span className="font-semibold">Failed to load the hero section</span>
          <span className="text-xs text-red-600">{loadError.message}</span>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-2 flex items-center gap-1.5 px-3 py-1.5 bg-red-600 text-white rounded text-xs font-medium hover:bg-red-700 transition-colors w-fit"
          >
            <RefreshCw size={14} />
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 w-full">
      <HeroHeader onSave={handleFullSave} isUpdating={isUpdating} />

      <div className="flex gap-4">
        <div className="flex-1 flex flex-col gap-4">
          <HeroBackgroundImage
            key={JSON.stringify(formData.backgroundImageUrl)}
            initialImageUrls={formData.backgroundImageUrl || []}
            onImageUpload={handleImageUpload}
            onSave={handleBackgroundSave}
            label="Background Images (Carousel)"
          />
          <HeroTextContent
            eyebrowText={formData.eyebrowText}
            setEyebrowText={(value) => updateField("eyebrowText", value)}
            mainHeadline={formData.mainHeadline}
            setMainHeadline={(value) => updateField("mainHeadline", value)}
            subtext={formData.subtext}
            setSubtext={(value) => updateField("subtext", value)}
          />
        </div>

        <div className="flex-1 flex flex-col gap-4">
          <HeroRightSideContent
            status={formData.status}
            onStatusChange={handleStatusChange}
            bannerImageUrl={formData.bannerImageUrl}
            onBannerImageUpload={handleBannerImageUpload}
            onBannerImageSave={handleBannerImageSave}
            isUploading={isBannerUploading}
            textAlignment={formData.textAlignment}
            onTextAlignmentChange={(value) =>
              updateField("textAlignment", value)
            }
          />
          {/* <HeroTrustStatistics
            starRating={formData.starRating}
            setStarRating={(value) => updateField("starRating", value)}
            carsWashed={formData.carsWashed}
            setCarsWashed={(value) => updateField("carsWashed", value)}
            avgTime={formData.avgTime}
            setAvgTime={(value) => updateField("avgTime", value)}
          /> */}
        </div>
      </div>
    </div>
  );
}
