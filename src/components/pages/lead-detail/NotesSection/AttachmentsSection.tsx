"use client";

import { useState, useMemo } from "react";
import { formatFileDateTime } from "@/lib/date-utils";
import { validateLeadAttachmentFile, LEAD_ATTACHMENT_ACCEPT } from "@/lib/file-validation";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import { toast } from "react-toastify";
import { downloadLeadAttachment } from "@/lib/lead-attachment-download";
import {
    Upload,
    Download,
    Trash2,
    File,
    FileText,
    FileImage,
    FileArchive,
    FileSpreadsheet,
    FileCode,
    FileVideo,
    FileAudio,
    FileCheck
} from "lucide-react";

interface Attachment {
    id: string;
    url: string;
    fileName: string;
    fileSize: number;
    mimeType: string;
    uploadedAt?: string;
}

interface AttachmentsSectionProps {
    attachments?: Attachment[];
    onUpload?: (files: File[]) => void;
    onDelete?: (id: string) => void;
    onDownload?: (id: string) => void;
}


function getFileIcon(mimeType: string, fileName: string) {
    const extension = fileName?.split('.').pop()?.toLowerCase() || '';

    // PDF
    if (mimeType?.includes('pdf') || extension === 'pdf') {
        return { icon: FileText, color: 'text-[#FF4345]', bg: 'bg-[#FFE6E6]' };
    }
    // Images
    if (mimeType?.includes('image') || ['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp', 'bmp'].includes(extension)) {
        return { icon: FileImage, color: 'text-[#0098E8]', bg: 'bg-[#EBF5FF]' };
    }
    // Video
    if (mimeType?.includes('video') || ['mp4', 'avi', 'mov', 'wmv', 'flv', 'mkv'].includes(extension)) {
        return { icon: FileVideo, color: 'text-[#FF6B00]', bg: 'bg-[#FFF0E6]' };
    }
    // Audio
    if (mimeType?.includes('audio') || ['mp3', 'wav', 'flac', 'aac', 'ogg'].includes(extension)) {
        return { icon: FileAudio, color: 'text-[#7B61FF]', bg: 'bg-[#F0EBFF]' };
    }
    // Archives
    if (mimeType?.includes('zip') || mimeType?.includes('rar') || ['zip', 'rar', '7z', 'tar', 'gz'].includes(extension)) {
        return { icon: FileArchive, color: 'text-[#FFAF00]', bg: 'bg-[#FFF7E6]' };
    }
    // Spreadsheets
    if (mimeType?.includes('sheet') || ['xls', 'xlsx', 'csv', 'ods'].includes(extension)) {
        return { icon: FileSpreadsheet, color: 'text-[#00A86B]', bg: 'bg-[#E6F7EE]' };
    }
    // Code files
    if (['js', 'ts', 'jsx', 'tsx', 'html', 'css', 'json', 'xml', 'py', 'java', 'c', 'cpp'].includes(extension)) {
        return { icon: FileCode, color: 'text-[#7B61FF]', bg: 'bg-[#F0EBFF]' };
    }
    // Text files
    if (['txt', 'md', 'rtf'].includes(extension)) {
        return { icon: FileCheck, color: 'text-muted', bg: 'bg-[#F1F1F1]' };
    }
    // Default
    return { icon: File, color: 'text-muted', bg: 'bg-[#F1F1F1]' };
}

export function AttachmentsSection({
    attachments = [],
    onUpload,
    onDelete,
    onDownload,
}: AttachmentsSectionProps) {
    const [isDragging, setIsDragging] = useState(false);
    const confirm = useConfirm();

    // The server deletes the file from storage permanently, so ask first (A-35).
    const handleDeleteClick = async (attachment: Attachment) => {
        if (!onDelete) return;
        const confirmed = await confirm({
            title: "Delete attachment",
            message: `Are you sure you want to delete the file "${attachment.fileName}"? It is removed permanently and cannot be undone.`,
            confirmLabel: "Delete",
        });
        if (confirmed) onDelete(attachment.id);
    };

    const handleDownloadClick = (attachment: Attachment) => {
        if (onDownload) {
            onDownload(attachment.id);
            return;
        }

        // No handler given: still download with the authenticated request (N-65).
        void downloadLeadAttachment(attachment);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (files && files.length > 0) {
            const fileArray = Array.from(files);
            const validFiles: File[] = [];
            for (const file of fileArray) {
                const validation = validateLeadAttachmentFile(file);
                if (!validation.isValid) {
                    toast.error(validation.error || `Invalid file: ${file.name}`);
                    e.target.value = "";
                    return;
                }
                validFiles.push(file);
            }
            if (onUpload) {
                onUpload(validFiles);
            } else {
                toast.info(`${validFiles.length} file(s) selected`);
            }
        }
        e.target.value = "";
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const handleDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(false);
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(false);
        const files = e.dataTransfer.files;
        if (files && files.length > 0) {
            const fileArray = Array.from(files);
            const validFiles: File[] = [];
            for (const file of fileArray) {
                const validation = validateLeadAttachmentFile(file);
                if (!validation.isValid) {
                    toast.error(validation.error || `Invalid file: ${file.name}`);
                    return;
                }
                validFiles.push(file);
            }
            if (onUpload) {
                onUpload(validFiles);
            } else {
                toast.info(`${validFiles.length} file(s) dropped`);
            }
        }
    };

    
    const getFileDate = (attachment: Attachment) => {
        return formatFileDateTime(attachment.uploadedAt);
    };

    // Sort attachments in descending order (newest first)
    const sortedAttachments = useMemo(() => {
        return [...attachments].sort((a, b) => {
            const timeA = a.uploadedAt ? new Date(a.uploadedAt).getTime() : 0;
            const timeB = b.uploadedAt ? new Date(b.uploadedAt).getTime() : 0;
            return timeB - timeA;
        });
    }, [attachments]);

    const FileIcon = ({ mimeType, fileName }: { mimeType: string; fileName: string }) => {
        const { icon: IconComponent, color, bg } = getFileIcon(mimeType, fileName);
        return (
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${bg}`}>
                <IconComponent size={20} className={color} />
            </div>
        );
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
                <span className="text-muted font-inter text-sm font-medium">Attachments</span>
                {attachments.length > 0 && (
                    <span className="text-xs text-[#6B6D75]">{attachments.length} files</span>
                )}
            </div>

            {/* Upload Area */}
            <div
                className={`min-h-[100px] rounded-lg border-2 border-dashed transition-all ${isDragging
                    ? "border-[#0098E8] bg-[#EBF5FF]"
                    : "border-[#DFE1E7] bg-[#F8FAFB] hover:border-[#0098E8] hover:bg-[#F0F8FF]"
                    } flex flex-col items-center justify-center gap-2 cursor-pointer relative p-6`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
            >
                <Upload size={24} className="text-muted" />
                <div className="text-center">
                    <p className="text-sm text-[#1B1B1B]">
                        Drag files here or <span className="text-[#0072AD] font-medium">browse</span>
                    </p>
                    <p className="text-xs text-[#6B6D75] mt-0.5">PDF, JPG, PNG up to 25 MB</p>
                </div>
                <input
                    type="file"
                    multiple
                    accept={LEAD_ATTACHMENT_ACCEPT}
                    aria-label="Upload attachments"
                    className="absolute inset-0 opacity-0 cursor-pointer"
                    onChange={handleFileChange}
                />
            </div>

            {/* ✅ Attachments List - Scrollable like Notes */}
            <div className="flex flex-col gap-2 max-h-48 overflow-y-auto adm-notes-scroll pr-1">
                {attachments.length === 0 ? (
                    <p className="text-sm text-muted text-center py-4">No attachments yet</p>
                ) : (
                    sortedAttachments.map((attachment) => (
                        <div
                            key={attachment.id}
                            className="flex items-center gap-3 p-3 rounded-lg border border-[#DFE1E7] bg-white hover:shadow-sm transition-shadow"
                        >
                            {/* File Icon with smart detection */}
                            <FileIcon mimeType={attachment.mimeType} fileName={attachment.fileName} />

                            {/* File Info */}
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-[#1B1B1B] truncate">
                                    {attachment.fileName}
                                </p>
                                <p className="text-xs text-[#6B6D75]">
                                    {getFileDate(attachment)}
                                </p>
                            </div>

                            {/* Actions - Download & Delete buttons */}
                            <div className="flex items-center gap-1 shrink-0">
                                <button
                                    onClick={() => handleDownloadClick(attachment)}
                                    className="p-2 rounded-lg text-muted hover:bg-[#F8FAFB] hover:text-[#1B1B1B] transition-colors"
                                    aria-label="Download file"
                                >
                                    <Download size={18} />
                                </button>

                                <button
                                    onClick={() => handleDeleteClick(attachment)}
                                    className="p-2 rounded-lg text-muted hover:bg-[#FFE6E6] hover:text-[#FF4345] transition-colors"
                                    aria-label="Delete file"
                                >
                                    <Trash2 size={18} />
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
