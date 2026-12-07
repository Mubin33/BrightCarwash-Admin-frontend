'use client';

import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { getDefaultStageIcon } from '@/lib/stage-utils';

const LOCAL_ICON_NAME = /^[A-Za-z0-9_-]+$/;

interface StageIconProps {
    icon: string | null | undefined;
    stageName: string;
    size?: number;
    className?: string;
    color?: string;
}

export function StageIcon({
    icon,
    stageName,
    size = 18,
    className = '',
    color = '#0098E8'
}: StageIconProps) {
    const [hasError, setHasError] = useState(false);
    const [isLoading, setIsLoading] = useState(true);

    const isUrl = icon && (icon.startsWith('http://') || icon.startsWith('https://'));
    const defaultIcon = getDefaultStageIcon(stageName);

    // If no icon or error, show default icon
    if (!icon || hasError) {
        return (
            <Icon
                name={defaultIcon}
                width={size}
                height={size}
                color={color}
                className={className}
            />
        );
    }

    // If it's a URL, load it directly
    if (isUrl) {
        return (
            <div className={`relative ${className}`} style={{ width: size, height: size }}>
                {isLoading && (
                    <div
                        className="absolute inset-0 rounded animate-pulse bg-gray-200"
                        style={{ width: size, height: size }}
                    />
                )}
                <img
                    src={icon}
                    alt={`${stageName} icon`}
                    width={size}
                    height={size}
                    className="object-contain"
                    ref={(img) => {
                        // An image that failed before hydration never fires onError on the client
                        if (img && img.complete && img.naturalWidth === 0) {
                            setIsLoading(false);
                            setHasError(true);
                        }
                    }}
                    onError={() => {
                        setIsLoading(false);
                        setHasError(true);
                    }}
                    onLoad={() => setIsLoading(false)}
                />
            </div>
        );
    }

    // Otherwise treat it as a local icon name (/icons/svgs/<name>.svg). Only plain names are used,
    // so a stored value cannot inject into the icon URL; anything else gets the stage default.
    return (
        <Icon
            name={LOCAL_ICON_NAME.test(icon) ? icon : defaultIcon}
            width={size}
            height={size}
            color={color}
            className={className}
        />
    );
}