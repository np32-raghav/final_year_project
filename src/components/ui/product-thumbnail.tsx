"use client";

import { useState } from "react";
import Image from "next/image";
import { Package } from "lucide-react";
import { cn } from "@/lib/utils";

interface ProductThumbnailProps {
  src: string | null | undefined;
  alt: string;
  sizes?: string;
  iconClassName?: string;
}

/**
 * Renders a product image with `fill`, falling back to a placeholder icon
 * when no image is set or the image fails to load (e.g. deleted upload).
 */
export function ProductThumbnail({ src, alt, sizes, iconClassName }: ProductThumbnailProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return <Package className={cn("h-5 w-5 text-muted-foreground", iconClassName)} />;
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      className="object-cover"
      onError={() => setFailed(true)}
    />
  );
}
