import { useState, useRef, useEffect } from "react";
import companionService from "../services/companion.service";
import { getAccessToken } from "../lib/axios";
import toast from "react-hot-toast";
import type { Companion } from "../types/companion";
import { getFullAssetUrl } from "../lib/config";
import { useDropdownPosition } from "../hooks/useDropdownPosition";
import Icon from "./ui/Icon";

interface CompanionAvatarProps {
  companion: Companion;
  size?: "sm" | "md" | "lg";
  editable?: boolean;
  onUpdate?: (companion: Companion) => void;
  showImmichOption?: boolean;
  onOpenImmichBrowser?: () => void;
}

const sizeClasses = {
  sm: "w-8 h-8 text-sm",
  md: "w-12 h-12 text-lg",
  lg: "w-20 h-20 text-2xl",
};

export default function CompanionAvatar({
  companion,
  size = "md",
  editable = false,
  onUpdate,
  showImmichOption = false,
  onOpenImmichBrowser,
}: CompanionAvatarProps) {
  const [showMenu, setShowMenu] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [avatarBlobUrl, setAvatarBlobUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Use dropdown position hook for optimal menu placement
  const { triggerRef, position } = useDropdownPosition<HTMLButtonElement>({
    isOpen: showMenu,
    dropdownHeight: 150, // Approximate height of menu
    dropdownWidth: 160,
    viewportPadding: 16,
  });

  // Load avatar with auth token if it's an Immich URL
  useEffect(() => {
    const loadAvatar = async () => {
      if (!companion.avatarUrl) {
        setAvatarBlobUrl(null);
        return;
      }

      // If it's an Immich URL, fetch with auth
      if (companion.avatarUrl.includes("/api/immich/")) {
        try {
          const fullUrl = getFullAssetUrl(companion.avatarUrl);
          if (!fullUrl) return;

          const accessToken = getAccessToken();
          const response = await fetch(fullUrl, {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          });
          if (response.ok) {
            const blob = await response.blob();
            const blobUrl = URL.createObjectURL(blob);
            setAvatarBlobUrl(blobUrl);
          }
        } catch {
          setAvatarBlobUrl(null);
        }
      } else {
        // Local upload - use direct URL
        setAvatarBlobUrl(getFullAssetUrl(companion.avatarUrl));
      }
    };

    loadAvatar();
    // Cleanup is handled in a separate effect to avoid stale closure
  }, [companion.avatarUrl]);

  // Cleanup blob URL when component unmounts or avatar changes
  useEffect(() => {
    const currentBlobUrl = avatarBlobUrl;
    return () => {
      if (currentBlobUrl && currentBlobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(currentBlobUrl);
      }
    };
  }, [avatarBlobUrl]);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target;
      const clickedInside =
        target instanceof Node && menuRef.current?.contains(target);
      if (menuRef.current && !clickedInside) {
        setShowMenu(false);
      }
    };

    if (showMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showMenu]);

  const handleFileSelect = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file size (5MB max)
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be less than 5MB");
      return;
    }

    setUploading(true);
    try {
      const updated = await companionService.uploadAvatar(companion.id, file);
      toast.success("Avatar updated");
      onUpdate?.(updated);
    } catch {
      toast.error("Couldn't upload avatar. Try again.");
    } finally {
      setUploading(false);
      setShowMenu(false);
    }

    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDeleteAvatar = async () => {
    try {
      const updated = await companionService.deleteAvatar(companion.id);
      toast.success("Avatar removed");
      onUpdate?.(updated);
    } catch {
      toast.error("Couldn't remove avatar. Try again.");
    }
    setShowMenu(false);
  };

  const handleImmichSelect = () => {
    setShowMenu(false);
    onOpenImmichBrowser?.();
  };

  const getInitials = () => {
    // The "Myself" companion is stored as `Myself (username)`, which would
    // otherwise initialise to "M(".
    if (companion.isMyself) {
      return "Me";
    }
    const parts = companion.name.split(" ");
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return companion.name.slice(0, 2).toUpperCase();
  };

  const avatarContent = avatarBlobUrl ? (
    <img
      src={avatarBlobUrl}
      alt={companion.name}
      className="w-full h-full object-cover"
    />
  ) : (
    <span
      className={
        companion.isMyself
          ? "text-primary-600 dark:text-teal-300"
          : "text-slate dark:text-dusk-400"
      }
    >
      {getInitials()}
    </span>
  );

  // Build position classes based on calculated position
  const verticalClass = position.openUpward ? "bottom-full mb-1" : "top-full mt-1";
  const horizontalClass = position.alignRight ? "right-0" : "left-0";

  return (
    <div className="relative" ref={menuRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => editable && setShowMenu(!showMenu)}
        disabled={!editable || uploading}
        className={`
          ${sizeClasses[size]}
          focus-ring rounded-full overflow-hidden flex items-center justify-center
          ${
            companion.isMyself && !avatarBlobUrl
              ? "bg-primary-100 dark:bg-gold/15"
              : "bg-warm-gray dark:bg-dusk-700"
          }
          ${
            editable
              ? "cursor-pointer hover:ring-2 hover:ring-primary-500 dark:hover:ring-gold transition-all"
              : "cursor-default"
          }
          ${uploading ? "opacity-50" : ""}
        `}
      >
        {uploading ? (
          <div className="animate-spin rounded-full h-4 w-4 border-2 border-slate border-t-transparent" />
        ) : (
          avatarContent
        )}
      </button>

      {editable && showMenu && (
        <div className={`absolute ${verticalClass} ${horizontalClass} bg-white dark:bg-dusk-800 rounded-lg shadow-lg border border-warm-gray dark:border-dusk-700 py-1 z-20 min-w-[160px]`}>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full px-4 py-2 text-left text-sm text-charcoal dark:text-dusk-300 hover:bg-parchment dark:hover:bg-dusk-700 flex items-center gap-2"
          >
            <Icon name="upload" size={16} />
            Upload photo
          </button>

          {showImmichOption && (
            <button
              type="button"
              onClick={handleImmichSelect}
              className="w-full px-4 py-2 text-left text-sm text-charcoal dark:text-dusk-300 hover:bg-parchment dark:hover:bg-dusk-700 flex items-center gap-2"
            >
              <Icon name="photo" size={16} />
              Choose from Immich
            </button>
          )}

          {companion.avatarUrl && (
            <button
              type="button"
              onClick={handleDeleteAvatar}
              className="w-full px-4 py-2 text-left text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-2"
            >
              <Icon name="delete" size={16} />
              Remove avatar
            </button>
          )}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelect}
        className="hidden"
        aria-label="Upload avatar image"
      />
    </div>
  );
}
