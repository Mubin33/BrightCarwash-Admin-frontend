"use client";

import { Icon } from '@/components/ui/Icon';
import { ImageWithFallback } from '@/components/ui/ImageWithFallback';
import { usePermission } from '@/hooks/usePermission';
import { PERMISSIONS } from '@/lib/permissions';
import type { GalleryItem } from '@/types/gallery';

interface GalleryGridViewProps {
    items: GalleryItem[];
    onEdit: (item: GalleryItem) => void;
    onDelete: (id: string) => void;
}

export function GalleryGridView({ items, onEdit, onDelete }: GalleryGridViewProps) {
    const canUpdate = usePermission(PERMISSIONS.gallery.update);
    const canDelete = usePermission(PERMISSIONS.gallery.delete);

    if (items.length === 0) {
        return (
            <div className="flex items-center justify-center py-12 text-muted font-inter text-sm">
                No gallery items found. Add your first image!
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((item) => (
                <div
                    key={item.id}
                    className={`relative group rounded-xl overflow-hidden bg-gradient-to-b from-black/10 to-black/70 h-64 ${canUpdate ? 'cursor-pointer' : ''}`}
                    onClick={canUpdate ? () => onEdit(item) : undefined}
                >
                    <ImageWithFallback
                        src={item.image}
                        alt={item.name}
                        className="absolute inset-0 w-full h-full object-cover"
                        fallback={<div className="absolute inset-0 bg-[#F1F1F1]" />}
                    />
                    {/* Overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />

                    {/* Content */}
                    <div className="absolute bottom-0 left-0 right-0 p-5">
                        <span className="text-white text-xl font-normal font-inter leading-6">
                            {item.name}
                        </span>
                    </div>

                    {/* Status Badge */}
                    <div className="absolute top-3 right-3">
                        <span
                            className={`px-3 py-1.5 rounded bg-white text-sm font-inter leading-5 ${item.is_published
                                    ? 'text-[#006F1F]'
                                    : 'text-muted'
                                }`}
                        >
                            {item.is_published ? 'Published' : 'Draft'}
                        </span>
                    </div>

                    {/* Actions - visible on hover */}
                    {(canUpdate || canDelete) && (
                        <div className="absolute top-3 left-3 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                            {canUpdate && (
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onEdit(item);
                                    }}
                                    className="p-2 bg-white/90 rounded-lg hover:bg-white transition-colors"
                                    aria-label="Edit"
                                >
                                    <Icon name="edit" width={16} height={16} color="#1B1B1B" />
                                </button>
                            )}
                            {canDelete && (
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onDelete(item.id);
                                    }}
                                    className="p-2 bg-white/90 rounded-lg hover:bg-[#FFE6E6] transition-colors"
                                    aria-label="Delete"
                                >
                                    <Icon name="delete" width={16} height={16} color="#FF4345" />
                                </button>
                            )}
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}