import { toast } from "react-toastify";
import { apiFetch } from "@/lib/api-fetch";

export interface LeadAttachmentRef {
  url: string;
  fileName?: string;
}

async function serverMessage(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === "string" && body.message) return body.message;
    if (Array.isArray(body.message) && typeof body.message[0] === "string") return body.message[0];
  } catch {
    // not JSON
  }
  return undefined;
}

/**
 * N-65 (backend #137): protected lead files accept the access token only in the Authorization
 * header, so a plain link would get 401/403. Fetch with the API client (it adds the header) and
 * save the blob. There is deliberately no direct-link fallback: it could not send the header.
 */
export async function downloadLeadAttachment(attachment: LeadAttachmentRef): Promise<void> {
  if (!attachment.url) {
    toast.error("Download URL not found");
    return;
  }
  try {
    const response = await apiFetch(attachment.url);
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        toast.error((await serverMessage(response)) || "You do not have access to this file.");
      } else {
        toast.error("Failed to download file");
      }
      return;
    }
    const blob = await response.blob();
    let fileName = attachment.fileName || "download";
    const match = response.headers.get("Content-Disposition")?.match(/filename="?(.+?)"?$/);
    if (match) fileName = match[1];

    const objectUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(objectUrl);
    toast.success(`Downloading ${fileName}`);
  } catch (err) {
    toast.error((err as { message?: string })?.message || "Failed to download file");
  }
}
